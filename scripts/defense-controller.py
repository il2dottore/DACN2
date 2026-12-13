"""Live defence loop: classify each window, run the per-client firewall, scale the backend.

Started by `dashboard-live.cjs --k8s`; reads what the collector of that session writes.

1. Window state (macro): the frozen model classifies every finished 5 s window.
   No finished window for STALE_SECONDS -> "unknown"; fewer than 2 requests -> "idle";
   traffic the model may not judge (missing TLS/HTTP2 evidence) -> "unclassified".
2. Firewall (micro): the window label never selects clients. Each client needs its own
   evidence (EVIDENCE) over a trailing 15 s, in consecutive windows:
     attack state:  LIMIT_AFTER -> rate limit, BLOCK_AFTER -> block
     other states:  BENIGN_LIMIT_AFTER -> rate limit, never a block
   With --crowd-evidence, crowd_evidence.py may also block addresses that share one pattern.
   Rules expire by TTL. The full rule set is re-sent every cycle and cleared on exit.
3. Autoscaling: replicas = clamp(ceil(admitted RPS / capacity), 1, 5), where admitted means
   forwarded to the backend. Up at once; down only to the highest demand of the last
   COOLDOWN_SECONDS. No scale-up during Pure_L7_DDoS, no change while the state is unknown.

Environment: DACN2_POLICY_ADDR/TOKEN (Gateway), DACN2_K8S_API/CA_FILE, DACN2_SCALER_TOKEN,
DACN2_METRICS_ADDR (Prometheus text; aggregates only, never client addresses).
Writes SESSION/decisions.jsonl, one line per cycle, including the affected clients.
"""

import argparse
from collections import Counter, deque
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util
import json
import math
import os
from pathlib import Path
import signal
import ssl
import sys
import threading
import time
import urllib.request

import numpy as np

import crowd_evidence

spec = importlib.util.spec_from_file_location("frozen_model", Path(__file__).with_name("frozen-model.py"))
frozen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(frozen)

CYCLE, WINDOW = 5.0, 5.0
STALE_SECONDS, RATE_SECONDS, COOLDOWN_SECONDS = 15.0, 10.0, 60.0
MIN_REPLICAS, MAX_REPLICAS = 1, 5
ATTACK = ("Pure_L7_DDoS", "Mixed_Traffic")
STATES = (*frozen.LABELS, "idle", "unclassified", "unknown")
LIMIT_AFTER, BLOCK_AFTER, BENIGN_LIMIT_AFTER = 2, 4, 4
LIMIT_TTL, BLOCK_TTL, LIMIT_RATE = 30, 60, 1.0
# Thresholds chosen on training captures only; see docs/ARCHITECTURE.md for the holdout result.
EVIDENCE = ("steady_no_rest", "fresh_queries")
MIN_REQUESTS, MAX_REST, MAX_GAP_CV, MIN_FRESH_QUERIES = 8, .6, .3, 3
DEPLOYMENT = "/apis/apps/v1/namespaces/dacn2-app/deployments/backend"
METRICS_HOSTS = ("127.0.0.1", "10.42.0.1")


def epoch(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


def evidence(client):
    """Reasons this client looks automated: machine-steady pacing that never rests,
    or query strings that are always new (cache busting)."""
    requests = client["rate"] * client["seconds"]
    reasons = []
    if requests >= MIN_REQUESTS and client["rest"] <= MAX_REST and client["gap_cv"] <= MAX_GAP_CV:
        reasons.append(EVIDENCE[0])
    if client["unique_query_per_request"] * requests >= MIN_FRESH_QUERIES - .01 and client["unique_query_per_query"] == 1:
        reasons.append(EVIDENCE[1])
    return reasons


class Firewall:
    def __init__(self):
        self.clients, self.actions = {}, Counter()

    def observe(self, state, clients, now):
        """Feed one finished window."""
        flagged = {c["ip"]: reasons for c in clients if (reasons := evidence(c))}
        for ip, entry in self.clients.items():
            if ip not in flagged:
                entry["strikes"] = 0
        for ip, reasons in flagged.items():
            entry = self.clients.setdefault(ip, {"strikes": 0, "action": None, "until": 0.0})
            entry["strikes"] += 1
            entry["reasons"] = reasons
            if entry["until"] <= now:
                entry["action"] = None
            attack = state in ATTACK
            if attack and entry["strikes"] >= BLOCK_AFTER:
                action = "block"
            elif entry["strikes"] >= (LIMIT_AFTER if attack else BENIGN_LIMIT_AFTER):
                action = "limit"
            else:
                continue
            # A running block is never extended by a benign state; it simply runs out.
            if entry["action"] == "block" and action == "limit":
                continue
            if entry["action"] != action:
                self.actions[action] += 1
            entry.update(action=action, until=now + (BLOCK_TTL if action == "block" else LIMIT_TTL))
        return flagged

    def block(self, flagged, now):
        """Block clients convicted by cross-client evidence, whatever the window label says."""
        for ip, reasons in flagged.items():
            entry = self.clients.setdefault(ip, {"strikes": 0, "action": None, "until": 0.0})
            if entry["action"] != "block" or entry["until"] <= now:
                self.actions["block"] += 1
            entry.update(action="block", until=now + BLOCK_TTL, reasons=reasons)

    def rules(self, now):
        for ip in [ip for ip, e in self.clients.items() if e["until"] <= now and not e["strikes"]]:
            del self.clients[ip]
        active = []
        for ip, entry in self.clients.items():
            if entry["action"] is None or entry["until"] <= now:
                continue
            rule = {"ip": ip, "action": entry["action"], "ttl_seconds": max(1, math.ceil(entry["until"] - now)),
                    "reason": "+".join(entry["reasons"])}
            if entry["action"] == "limit":
                rule["rate_per_second"] = LIMIT_RATE
            active.append(rule)
        return active


class Scaler:
    def __init__(self, capacity):
        self.capacity, self.demand = capacity, deque()

    def wanted(self, admitted_rps):
        return max(MIN_REPLICAS, min(MAX_REPLICAS, math.ceil(admitted_rps / self.capacity)))

    def target(self, state, admitted_rps, current, now):
        want = self.wanted(admitted_rps)
        if state == "unknown":
            self.demand.clear()
            return current, "hold_unknown"
        self.demand.append((now, want))
        while len(self.demand) > 1 and self.demand[1][0] <= now - COOLDOWN_SECONDS:
            self.demand.popleft()
        if want > current:
            return (current, "hold_attack") if state == "Pure_L7_DDoS" else (want, "scale_up")
        highest = max(w for _, w in self.demand)
        if highest >= current:
            return current, "cooldown" if want < current else "steady"
        if now - self.demand[0][0] < COOLDOWN_SECONDS:
            return current, "cooldown"
        return highest, "scale_down"


class Kubernetes:
    def __init__(self, api, ca_file, token):
        self.api, self.token = api.rstrip("/"), token
        self.context = ssl.create_default_context(cafile=ca_file)

    def _call(self, path, body=None):
        request = urllib.request.Request(
            self.api + path, method="PATCH" if body else "GET", data=json.dumps(body).encode() if body else None,
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/merge-patch+json"})
        with urllib.request.urlopen(request, timeout=3, context=self.context) as response:
            return json.loads(response.read())

    def replicas(self):
        found = self._call(DEPLOYMENT)
        return {"desired": found["spec"]["replicas"], "current": found["status"].get("replicas", 0),
                "ready": found["status"].get("readyReplicas", 0)}

    def scale(self, replicas):
        self._call(DEPLOYMENT + "/scale", {"spec": {"replicas": replicas}})


class Gateway:
    def __init__(self, address, token):
        self.url, self.token = f"http://{address}/policy", token

    def apply(self, rules):
        request = urllib.request.Request(self.url, method="PUT", data=json.dumps({"rules": rules}).encode(),
                                         headers={"Authorization": "Bearer " + self.token})
        with urllib.request.urlopen(request, timeout=2) as response:
            return json.loads(response.read())


def jsonl(path):
    """All rows, or none while the collector has not written the file yet."""
    if not path.is_file():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


class Classifier:
    def __init__(self, directory):
        checked, self.model = frozen.check(directory)
        self.order, self.sha256 = checked["feature_order"], checked["model_sha256"]
        self.upstream = None

    def classify(self, row):
        """Returns (state, probabilities, seconds, skip reason)."""
        row = dict(row)
        coverage = row["coverage"]
        if coverage.get("requests", 0) < 2:
            return "idle", None, None, "too_few_requests"
        # t_up is undefined when the firewall refused every request: reuse the last one.
        if row.get("t_up") is None:
            row["t_up"] = self.upstream
        else:
            self.upstream = row["t_up"]
        try:
            vector = frozen.window_vector(row, coverage, self.order)
        except (ValueError, TypeError, KeyError):
            return "unclassified", None, None, "incomplete_capture"
        started = time.perf_counter()
        probabilities = self.model.predict_proba(np.asarray([vector]))[0]
        elapsed = time.perf_counter() - started
        return frozen.LABELS[int(probabilities.argmax())], [float(p) for p in probabilities], elapsed, None


class EventTail:
    """Requests appended to events.jsonl since the last read. Health probes are not traffic."""

    def __init__(self, path):
        self.path, self.offset = path, 0

    def read(self):
        if not self.path.is_file():
            return []
        with self.path.open("rb") as handle:
            handle.seek(self.offset)
            chunk = handle.read()
        end = chunk.rfind(b"\n") + 1
        self.offset += end
        events = [json.loads(line) for line in chunk[:end].splitlines() if line]
        return [e for e in events if e.get("event") == "gateway_request" and e["method"] != "OPTIONS"
                and e["route"] not in ("/health", "/gateway/health")]


OUTCOMES = {"policy_limited": "limited", "fallback_limited": "limited", "policy_blocked": "blocked",
            "gateway_local": "local"}


def outcome(event):
    """One bucket per request: admitted means forwarded to the backend and answered."""
    if event["outcome"] in OUTCOMES:
        return OUTCOMES[event["outcome"]]
    return "admitted" if event["outcome"] == "upstream_response" else "error"


class Histogram:
    BOUNDS = (.0025, .005, .01, .025, .05, .1, .25, .5, 1, 2.5, 5)

    def __init__(self):
        self.counts, self.sum, self.count = [0] * len(self.BOUNDS), 0.0, 0

    def add(self, seconds):
        self.sum += seconds
        self.count += 1
        for i, bound in enumerate(self.BOUNDS):
            self.counts[i] += seconds <= bound


class Metrics:
    """Prometheus text. Every label value comes from a fixed set, never from a client."""

    def __init__(self, capacity, processes):
        self.lock, self.capacity, self.processes = threading.Lock(), capacity, processes
        self.requests = Counter({k: 0 for k in ("admitted", "limited", "blocked", "local", "error")})
        self.routes, self.windows, self.skipped, self.evidence = Counter(), Counter(), Counter(), Counter()
        self.gateway, self.upstream = Histogram(), Histogram()
        self.errors = Counter({"gateway": 0, "kubernetes": 0, "inference": 0})
        self.scale_events, self.ready_seconds = Counter({"up": 0, "down": 0}), None
        self.inference, self.lag, self.probabilities, self.status = None, None, None, None
        self.firewall_actions = Counter({"limit": 0, "block": 0})

    def add_requests(self, events):
        with self.lock:
            for event in events:
                kind = outcome(event)
                self.requests[kind] += 1
                status = event.get("status_code")
                self.routes[event["route"], f"{status // 100}xx" if status else "none"] += 1
                if kind == "admitted":
                    self.gateway.add(event["latency_ms"] / 1000)
                    if event.get("upstream_response_ms") is not None:
                        self.upstream.add(event["upstream_response_ms"] / 1000)

    def render(self):
        with self.lock:
            out = []

            def metric(name, kind, text, samples):
                samples = [(labels, value) for labels, value in samples if value is not None]
                if not samples:
                    return
                out.extend((f"# HELP dacn2_{name} {text}", f"# TYPE dacn2_{name} {kind}"))
                for labels, value in samples:
                    body = ",".join(f'{k}="{v}"' for k, v in labels.items())
                    out.append(f"dacn2_{name}{'{' + body + '}' if body else ''} {value}")

            def one(name, kind, text, value):
                metric(name, kind, text, [({}, value)])

            def histogram(name, text, h):
                out.extend((f"# HELP dacn2_{name} {text}", f"# TYPE dacn2_{name} histogram"))
                for bound, count in (*zip(h.BOUNDS, h.counts), ("+Inf", h.count)):
                    out.append(f'dacn2_{name}_bucket{{le="{bound}"}} {count}')
                out.extend((f"dacn2_{name}_sum {h.sum}", f"dacn2_{name}_count {h.count}"))

            metric("gateway_requests_total", "counter", "Requests by firewall outcome",
                   [({"outcome": k}, v) for k, v in self.requests.items()])
            metric("gateway_route_requests_total", "counter", "Requests by normalized route and status class",
                   [({"route": r, "status": s}, v) for (r, s), v in self.routes.items()])
            histogram("gateway_latency_seconds", "Gateway end-to-end latency of admitted requests", self.gateway)
            histogram("upstream_latency_seconds", "Backend response time seen by the Gateway", self.upstream)
            one("capacity_rps_per_pod", "gauge", "Configured capacity C per backend Pod", self.capacity)
            metric("ai_windows_total", "counter", "Classified windows by label",
                   [({"label": k}, self.windows[k]) for k in frozen.LABELS])
            metric("ai_windows_skipped_total", "counter", "Windows not classified",
                   [({"reason": k}, self.skipped[k]) for k in ("too_few_requests", "incomplete_capture")])
            one("ai_inference_seconds", "gauge", "Duration of the last model call", self.inference)
            one("ai_decision_lag_seconds", "gauge", "From window end to its decision", self.lag)
            metric("ai_probability", "gauge", "Class probability of the last classified window",
                   [({"class": k}, v) for k, v in zip(frozen.LABELS, self.probabilities or ())])
            metric("firewall_actions_total", "counter", "Clients newly limited or blocked",
                   [({"action": k}, v) for k, v in self.firewall_actions.items()])
            metric("firewall_evidence_total", "counter", "Client-windows with automation evidence",
                   [({"reason": k}, self.evidence[k]) for k in EVIDENCE])
            metric("scale_events_total", "counter", "Accepted replica changes",
                   [({"direction": k}, v) for k, v in self.scale_events.items()])
            one("scale_up_ready_seconds", "gauge", "Last scale-up: from command to all Pods Ready", self.ready_seconds)
            metric("controller_errors_total", "counter", "Failed calls by component",
                   [({"component": k}, v) for k, v in self.errors.items()])
            if s := self.status:
                metric("ai_state", "gauge", "Current state (1 = active)", [({"state": k}, int(s["state"] == k)) for k in STATES])
                metric("traffic_rps", "gauge", f"Requests per second over {RATE_SECONDS:g} s",
                       [({"kind": k}, v) for k, v in s["rps"].items()])
                metric("clients", "gauge", "Clients in the last window",
                       [({"kind": k}, s["clients"][k]) for k in ("active", "flagged")])
                metric("firewall_rules", "gauge", "Rules in force",
                       [({"action": a}, sum(r["action"] == a for r in s["rules"])) for a in ("limit", "block")])
                one("firewall_fallback_active", "gauge", "1 while the Gateway ignores a silent controller", s["fallback"])
                one("backend_replicas_wanted", "gauge", "Replicas asked for by admitted traffic", s["wanted"])
                metric("backend_replicas", "gauge", "Backend replicas", [({"kind": k}, v) for k, v in (s["replicas"] or {}).items()])
                if "crowd" in s:
                    one("crowd_alarm", "gauge", "1 while many addresses share one automation pattern", int(s["crowd"]["alarm"]))
                    one("crowd_flagged_clients", "gauge", "Addresses blocked by cross-client evidence", s["crowd"]["flagged"])
                one("controller_last_cycle_timestamp_seconds", "gauge", "Unix time of the last cycle", s["time"])
            usage = {name: process_usage(pid) for name, pid in self.processes.items()}
            metric("process_cpu_seconds_total", "counter", "CPU time", [({"process": n}, u and u[0]) for n, u in usage.items()])
            metric("process_resident_bytes", "gauge", "Resident memory", [({"process": n}, u and u[1]) for n, u in usage.items()])
            return "\n".join(out) + "\n"


def process_usage(pid):
    try:
        fields = Path(f"/proc/{pid}/stat").read_text().rpartition(")")[2].split()
    except OSError:
        return None
    return ((int(fields[11]) + int(fields[12])) / os.sysconf("SC_CLK_TCK"), int(fields[21]) * os.sysconf("SC_PAGE_SIZE"))


def serve_metrics(metrics, address):
    host, _, port = address.rpartition(":")
    if host not in METRICS_HOSTS or not port.isdigit() or not 1024 <= int(port) <= 65535:
        raise ValueError("DACN2_METRICS_ADDR must be 127.0.0.1:PORT or 10.42.0.1:PORT")

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            if self.path != "/metrics":
                self.send_error(404)
                return
            body = metrics.render().encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; version=0.0.4")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_):
            pass

    server = ThreadingHTTPServer((host, int(port)), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()


class Controller:
    def __init__(self, session, classifier, gateway, kube, capacity, metrics, log, crowd=None):
        self.dataset, self.classifier, self.gateway, self.kube = session / "dataset", classifier, gateway, kube
        self.metrics, self.log = metrics, log
        self.firewall, self.scaler, self.tail = Firewall(), Scaler(capacity), EventTail(self.dataset / "events.jsonl")
        self.crowd = crowd
        self.recent = deque()
        self.last_start, self.last_end, self.state = "", 0.0, "unknown"
        self.clients = {"active": 0, "flagged": 0, "detail": {}}

    def failed(self, component, error):
        with self.metrics.lock:
            self.metrics.errors[component] += 1
        return f"{component}: {type(error).__name__}"

    def read_windows(self, now):
        """Process windows that finished since the last call. Returns how many."""
        rows = [r for r in jsonl(self.dataset / "windows.jsonl")
                if r["window_status"] != "partial" and r["window_start"] > self.last_start]
        if not rows:
            return 0
        clients = {r["window_start"]: r["clients"] for r in jsonl(self.dataset / "clients.jsonl")}
        for row in rows:
            self.state, probabilities, seconds, skipped = self.classifier.classify(row)
            seen = clients.get(row["window_start"], [])
            flagged = self.firewall.observe(self.state, seen, now)
            self.clients = {"active": len(seen), "flagged": len(flagged), "detail": flagged}
            self.last_start, self.last_end = row["window_start"], epoch(row["window_end"])
            with self.metrics.lock:
                m = self.metrics
                m.lag = round(time.time() - self.last_end, 3)
                m.probabilities = probabilities
                if skipped:
                    m.skipped[skipped] += 1
                else:
                    m.windows[self.state] += 1
                    m.inference = seconds
                for reasons in flagged.values():
                    m.evidence.update(reasons)
                m.firewall_actions.update(self.firewall.actions)
                self.firewall.actions.clear()
        return len(rows)

    def rates(self, now):
        events = self.tail.read()
        self.metrics.add_requests(events)
        if self.crowd:
            for e in events:
                if e.get("client_ip"):
                    query = e.get("query_hash")  # the Gateway writes "none" for an empty query
                    self.crowd.add(e["client_ip"], epoch(e["started_at"]), e["route"], None if query == "none" else query)
        self.recent.extend((epoch(e["completed_at"]), outcome(e)) for e in events)
        while self.recent and self.recent[0][0] <= now - RATE_SECONDS:
            self.recent.popleft()
        counts = Counter(kind for _, kind in self.recent)
        rps = {kind: round(counts[kind] / RATE_SECONDS, 2) for kind in ("admitted", "limited", "blocked", "local", "error")}
        return {"total": round(len(self.recent) / RATE_SECONDS, 2), **rps}

    def cycle(self, now):
        errors = []
        if now - self.last_end > STALE_SECONDS:
            self.state = "unknown"
        rps, crowd = self.rates(now), {}
        if self.crowd:
            crowd = self.crowd.evaluate(now)
            self.firewall.block(crowd, now)
        rules = self.firewall.rules(now)
        fallback = None
        try:
            fallback = int(self.gateway.apply(rules)["fallback_active"])
        except (OSError, ValueError, KeyError) as error:
            errors.append(self.failed("gateway", error))
        replicas, action = None, "unavailable"
        try:
            replicas = self.kube.replicas()
            target, action = self.scaler.target(self.state, rps["admitted"], replicas["desired"], now)
            if target != replicas["desired"]:
                self.kube.scale(target)
                with self.metrics.lock:
                    self.metrics.scale_events[action.removeprefix("scale_")] += 1
                if action == "scale_up":
                    threading.Thread(target=self.time_ready, args=(target, time.monotonic()), daemon=True).start()
                replicas["desired"] = target
        except (OSError, ValueError, KeyError) as error:
            errors.append(self.failed("kubernetes", error))
        status = {"at": datetime.fromtimestamp(now).astimezone().isoformat(timespec="milliseconds"), "time": now,
                  "state": self.state, "rps": rps, "clients": self.clients, "rules": rules, "fallback": fallback,
                  "wanted": self.scaler.wanted(rps["admitted"]), "replicas": replicas, "scale": action, "errors": errors}
        if self.crowd:
            status["crowd"] = {"alarm": self.crowd.alarm, "flagged": len(crowd)}
        with self.metrics.lock:
            self.metrics.status = status
            probabilities = self.metrics.probabilities
        self.write({**status, "probabilities": probabilities})

    def write(self, row):
        self.log.write(json.dumps(row) + "\n")
        self.log.flush()

    def time_ready(self, target, started):
        """Measure the scale-up until every requested Pod is Ready."""
        while time.monotonic() - started < 120:
            try:
                replicas = self.kube.replicas()
                if replicas["desired"] != target:
                    return  # superseded by a newer decision
                if replicas["ready"] >= target:
                    seconds = round(time.monotonic() - started, 2)
                    with self.metrics.lock:
                        self.metrics.ready_seconds = seconds
                    self.write({"event": "scale_up_ready", "replicas": target, "seconds": seconds})
                    return
            except (OSError, ValueError, KeyError):
                pass  # the main loop counts API errors
            time.sleep(.25)


def run(session, model, capacity, gateway_pid, crowd):
    env = os.environ
    classifier = Classifier(model)
    metrics = Metrics(capacity, {"gateway": gateway_pid, "controller": os.getpid()})
    gateway = Gateway(env["DACN2_POLICY_ADDR"], env["DACN2_POLICY_TOKEN"])
    kube = Kubernetes(env["DACN2_K8S_API"], env["DACN2_K8S_CA_FILE"], env["DACN2_SCALER_TOKEN"])
    serve_metrics(metrics, env["DACN2_METRICS_ADDR"])
    parent = os.getppid()
    print(f"defense-controller: model {classifier.sha256[:12]}, C={capacity:g} req/s per Pod", flush=True)
    with (session / "decisions.jsonl").open("a", encoding="utf-8") as log:
        controller, last = Controller(session, classifier, gateway, kube, capacity, metrics, log, crowd), 0.0
        try:
            while os.getppid() == parent:
                fresh = 0
                try:
                    fresh = controller.read_windows(time.time())
                except (OSError, ValueError, KeyError) as error:
                    # A file can be replaced mid-read; the next pass retries it.
                    print("window read: " + controller.failed("inference", error), file=sys.stderr, flush=True)
                # Act right after a new window; keep rules, replicas and metrics fresh without one.
                if fresh or time.time() - last >= CYCLE + 1:
                    last = time.time()
                    controller.cycle(last)
                time.sleep(.25)
        finally:
            try:
                gateway.apply([])
            except (OSError, ValueError):
                pass  # the Gateway is already down, or its rules run out by TTL


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("session", type=Path)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--capacity", type=float, required=True)
    parser.add_argument("--gateway-pid", type=int, required=True)
    parser.add_argument("--crowd-evidence", action="store_true", help="also block addresses sharing one pattern")
    args = parser.parse_args()
    if not .5 <= args.capacity <= 100000:
        parser.error("--capacity must be 0.5..100000 requests/s per Pod")
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
    try:
        run(args.session, args.model, args.capacity, args.gateway_pid,
            crowd_evidence.CrowdWatch() if args.crowd_evidence else None)
    except (ValueError, OSError, KeyError) as error:
        sys.exit(f"defense-controller: {type(error).__name__}: {error}")


if __name__ == "__main__":
    main()
