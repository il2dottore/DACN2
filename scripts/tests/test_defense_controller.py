import importlib.util
import io
import json
from pathlib import Path
import tempfile
import time
import unittest
import urllib.error

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("defense_controller", ROOT / "scripts/defense-controller.py")
dc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dc)


def client(ip, **changes):
    return {"ip": ip, "seconds": 15, "rate": 2.0, "rest": 1.4, "gap_cv": .8,
            "unique_query_per_request": .03, "unique_query_per_query": .3, **changes}


BOT = client("10.0.0.9", rest=.4, gap_cv=.2)
HUMAN = client("10.0.0.1")


def actions(rules):
    return {r["ip"]: r["action"] for r in rules}


class EvidenceTests(unittest.TestCase):
    def test_reasons(self):
        self.assertEqual(dc.evidence(BOT), ["steady_no_rest"])
        self.assertEqual(dc.evidence(HUMAN), [])
        buster = client("x", unique_query_per_request=.2, unique_query_per_query=1)
        self.assertEqual(dc.evidence(buster), ["fresh_queries"])
        # Two distinct searches by a person are not cache busting.
        self.assertEqual(dc.evidence(client("x", unique_query_per_request=2 / 30, unique_query_per_query=1)), [])

    def test_few_requests_are_not_evidence(self):
        self.assertEqual(dc.evidence(client("x", seconds=5, rate=1, rest=.4, gap_cv=.1)), [])


class FirewallTests(unittest.TestCase):
    def run_windows(self, firewall, state, count, clients=(BOT, HUMAN), start=0):
        for i in range(count):
            firewall.observe(state, clients, start + 5 * i)
        return actions(firewall.rules(start + 5 * (count - 1)))

    def test_attack_state_limits_then_blocks_only_the_client_with_evidence(self):
        self.assertEqual(self.run_windows(dc.Firewall(), "Mixed_Traffic", 1), {})
        self.assertEqual(self.run_windows(dc.Firewall(), "Mixed_Traffic", 2), {"10.0.0.9": "limit"})
        self.assertEqual(self.run_windows(dc.Firewall(), "Pure_L7_DDoS", 4), {"10.0.0.9": "block"})

    def test_attack_label_alone_never_touches_a_client(self):
        self.assertEqual(self.run_windows(dc.Firewall(), "Pure_L7_DDoS", 20, [HUMAN]), {})

    def test_benign_or_unknown_state_needs_longer_evidence_and_never_blocks(self):
        for state in ("Flash_Crowd", "Normal", "idle", "unclassified", "unknown"):
            self.assertEqual(self.run_windows(dc.Firewall(), state, 3), {})
            self.assertEqual(self.run_windows(dc.Firewall(), state, 20), {"10.0.0.9": "limit"})

    def test_interrupted_evidence_restarts_the_count(self):
        firewall = dc.Firewall()
        for i in range(10):
            firewall.observe("Mixed_Traffic", [BOT] if i % 2 else [HUMAN], 5 * i)
        self.assertEqual(firewall.rules(50), [])

    def test_rules_expire_and_state_is_dropped(self):
        firewall = dc.Firewall()
        self.run_windows(firewall, "Mixed_Traffic", 4)
        firewall.observe("Mixed_Traffic", [], 20)
        self.assertEqual(actions(firewall.rules(15 + dc.BLOCK_TTL - 1)), {"10.0.0.9": "block"})
        self.assertEqual(firewall.rules(15 + dc.BLOCK_TTL), [])
        self.assertEqual(firewall.clients, {})

    def test_benign_state_lets_a_block_run_out_then_limits(self):
        firewall = dc.Firewall()
        self.run_windows(firewall, "Mixed_Traffic", 4)
        self.assertEqual(self.run_windows(firewall, "Flash_Crowd", 11, [BOT], 20), {"10.0.0.9": "block"})
        self.assertEqual(self.run_windows(firewall, "Flash_Crowd", 2, [BOT], 75), {"10.0.0.9": "limit"})


class ScalerTests(unittest.TestCase):
    def test_bounds(self):
        scaler = dc.Scaler(10)
        self.assertEqual([scaler.wanted(x) for x in (0, 10, 10.1, 25, 1000)], [1, 1, 2, 3, 5])

    def test_up_at_once_and_down_to_recent_peak_after_cooldown(self):
        scaler = dc.Scaler(10)
        self.assertEqual(scaler.target("Flash_Crowd", 45, 1, 0), (5, "scale_up"))
        self.assertEqual(scaler.target("idle", 15, 5, 5), (5, "cooldown"))
        for now in range(10, 60, 5):
            self.assertEqual(scaler.target("idle", 0, 5, now), (5, "cooldown"))
        self.assertEqual(scaler.target("idle", 0, 5, 60)[1], "cooldown")
        self.assertEqual(scaler.target("idle", 0, 5, 65), (2, "scale_down"))
        self.assertEqual(scaler.target("idle", 0, 2, 70), (1, "scale_down"))

    def test_fresh_controller_waits_a_full_cooldown(self):
        scaler = dc.Scaler(10)
        self.assertEqual(scaler.target("idle", 0, 4, 100), (4, "cooldown"))
        self.assertEqual(scaler.target("idle", 0, 4, 159), (4, "cooldown"))
        self.assertEqual(scaler.target("idle", 0, 4, 160), (1, "scale_down"))

    def test_attack_does_not_buy_pods_and_unknown_state_holds(self):
        scaler = dc.Scaler(10)
        self.assertEqual(scaler.target("Pure_L7_DDoS", 45, 1, 0), (1, "hold_attack"))
        self.assertEqual(scaler.target("Mixed_Traffic", 25, 1, 5), (3, "scale_up"))
        self.assertEqual(scaler.target("unknown", 0, 3, 500), (3, "hold_unknown"))


class FakeKube:
    def __init__(self):
        self.state, self.down = {"desired": 1, "current": 1, "ready": 1}, False

    def replicas(self):
        if self.down:
            raise urllib.error.URLError("down")
        return dict(self.state)

    def scale(self, n):
        self.state = dict.fromkeys(self.state, n)


class FakeGateway:
    def __init__(self):
        self.rules = None

    def apply(self, rules):
        self.rules = rules
        return {"fallback_active": False}


class FakeClassifier:
    def classify(self, row):
        return row["label"], [.1, .2, .3, .4], .001, None


class ControllerTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.session = Path(folder.name)
        (self.session / "dataset").mkdir()
        self.kube, self.gateway, self.log = FakeKube(), FakeGateway(), io.StringIO()
        self.metrics = dc.Metrics(2, {"controller": dc.os.getpid(), "gateway": 2 ** 30})
        self.controller = dc.Controller(self.session, FakeClassifier(), self.gateway, self.kube, 2, self.metrics, self.log)

    def write(self, name, rows):
        (self.session / "dataset" / name).write_text("".join(json.dumps(r) + "\n" for r in rows))

    def test_cycle_applies_rules_scales_and_reports_without_addresses(self):
        now = time.time()
        stamp = lambda t: dc.datetime.fromtimestamp(t, dc.datetime.now().astimezone().tzinfo).isoformat()
        windows = [{"window_start": stamp(now - 5 * (3 - i)), "window_end": stamp(now - 5 * (2 - i)),
                    "window_status": "complete", "label": "Mixed_Traffic"} for i in range(2)]
        self.write("windows.jsonl", windows + [{"window_start": stamp(now), "window_status": "partial"}])
        self.write("clients.jsonl", [{"window_start": w["window_start"], "clients": [BOT, HUMAN]} for w in windows])
        base = {"event": "gateway_request", "method": "GET", "route": "/courses", "completed_at": stamp(now - 1),
                "latency_ms": 3.0, "upstream_response_ms": 2.0, "status_code": 200, "client_ip": "10.0.0.9"}
        self.write("events.jsonl", [base | {"outcome": "upstream_response"}] * 50 +
                   [base | {"outcome": "policy_blocked", "status_code": 429}] * 7 +
                   [base | {"outcome": "gateway_local", "route": "/lab/page"}] * 3 +
                   [base | {"outcome": "upstream_response", "route": "/health"}] * 9)
        self.assertEqual(self.controller.read_windows(now), 2)
        self.assertEqual(self.controller.read_windows(now), 0)
        self.controller.cycle(now)
        self.assertEqual(actions(self.gateway.rules), {"10.0.0.9": "limit"})
        self.assertEqual(self.kube.state["desired"], 3)  # 5 forwarded req/s at C=2; refused and local ones do not count
        text = self.metrics.render()
        for line in ('dacn2_gateway_requests_total{outcome="admitted"} 50', 'dacn2_gateway_requests_total{outcome="blocked"} 7',
                     'dacn2_gateway_requests_total{outcome="local"} 3', 'dacn2_traffic_rps{kind="admitted"} 5.0',
                     'dacn2_gateway_latency_seconds_bucket{le="0.005"} 50', 'dacn2_ai_state{state="Mixed_Traffic"} 1',
                     'dacn2_firewall_rules{action="limit"} 1', 'dacn2_backend_replicas{kind="desired"} 3',
                     'dacn2_scale_events_total{direction="up"} 1', 'dacn2_firewall_actions_total{action="limit"} 1'):
            self.assertIn(line, text.splitlines())
        self.assertNotIn("10.0.0.", text)
        self.assertIn("10.0.0.9", self.log.getvalue())

    def test_crowd_evidence_blocks_shared_pattern_under_any_state(self):
        now = time.time()
        self.controller.crowd = dc.crowd_evidence.CrowdWatch()
        stamp = lambda t: dc.datetime.fromtimestamp(t, dc.datetime.now().astimezone().tzinfo).isoformat()
        base = {"event": "gateway_request", "method": "GET", "latency_ms": 3.0, "status_code": 200, "outcome": "upstream_response"}
        rows = []
        for i in range(10):
            at = {"started_at": stamp(now - 30 + i), "completed_at": stamp(now - 30 + i)}
            for c in range(6):
                rows.append({**base, **at, "client_ip": f"10.0.1.{c}", "route": "/courses/:id", "query_hash": f"h{c}-{i}" if i % 2 else "none"})
                rows.append({**base, **at, "client_ip": f"10.0.2.{c}", "route": "/courses" if i % 3 else "/lab/page", "query_hash": "none"})
        self.write("events.jsonl", rows)
        self.controller.cycle(now)
        self.assertEqual(self.gateway.rules, [])
        self.controller.cycle(now + 5)
        self.assertEqual(actions(self.gateway.rules), {f"10.0.1.{c}": "block" for c in range(6)})
        self.assertIn("fresh_queries_slow", self.gateway.rules[0]["reason"])
        self.assertIn("dacn2_crowd_alarm 1", self.metrics.render().splitlines())

    def test_silent_inference_and_dead_kubernetes_hold_everything(self):
        self.kube.down = True
        self.controller.cycle(time.time())
        row = json.loads(self.log.getvalue())
        self.assertEqual((row["state"], row["scale"], row["rules"]), ("unknown", "unavailable", []))
        self.assertEqual(row["errors"], ["kubernetes: URLError"])
        self.assertIn('dacn2_controller_errors_total{component="kubernetes"} 1', self.metrics.render())


class ClassifierTests(unittest.TestCase):
    def test_window_eligibility_and_carried_upstream_time(self):
        # (model, an input whose absence must leave the window unclassified)
        for name, needed in (("dacn2-v6-client", "m_cross"), ("dacn2-v8-12f", "client_min_rest")):
            with self.subTest(model=name):
                classifier = dc.Classifier(ROOT / "models" / name)
                row = dict.fromkeys(classifier.order, 0.5)
                coverage = dict.fromkeys(("requests", "ip", "query", "static", "grease", "m_cross", "h2_streams"), 9)
                row.update(l_markov=-1.0, window_status="complete", coverage={**coverage, "h2_capture_errors": 0})
                state, probabilities, _, skipped = classifier.classify(row)
                expected = classifier.model.predict_proba([[row[key] for key in classifier.order]])[0]
                self.assertEqual((state, skipped), (dc.frozen.LABELS[int(expected.argmax())], None))
                self.assertAlmostEqual(sum(probabilities), 1, places=5)
                # Every request refused: upstream time is carried forward instead of losing the window.
                self.assertEqual(classifier.classify({**row, "t_up": None})[0], state)
                self.assertEqual(classifier.classify({**row, needed: None})[::3], ("unclassified", "incomplete_capture"))
                self.assertEqual(classifier.classify({**row, "coverage": {"requests": 1}})[3], "too_few_requests")

    def test_metrics_listener_refuses_public_addresses(self):
        for address in ("0.0.0.0:19100", "192.168.1.5:19100", "127.0.0.1:80", "127.0.0.1:x"):
            with self.assertRaises(ValueError):
                dc.serve_metrics(None, address)


if __name__ == "__main__":
    unittest.main()
