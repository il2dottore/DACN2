# Lab API contracts — backend and Gateway

## Traffic relay — 2026-12-13

`127.0.0.1:18447`, header `X-DACN2-Relay: 1`, JSON. Errors: `{error}` with 400, 403, 404, 409 or 413.

| Call | Purpose |
|---|---|
| `GET /session` | Lab token, course IDs, certificate, SPKI and clock (`now`) |
| `GET /status?run=ID` | Heartbeat, stop request, last controller decision |
| `POST /run` `{id, args}` | Reserve the lab; `args` are `generate-traffic.cjs` arguments |
| `POST /calibrate` `{id, clients, engines}` | Register client stacks before the scenario |
| `POST /finish` `{id, state, started_at, ended_at, records, counts}` | Store evidence, return the score |
| `CONNECT 127.0.0.1:18444` + `X-DACN2-Source` | Byte tunnel from one of the run's addresses |

## Training telemetry v2 — 2026-11-08

Additive Gateway request event schema_version=2 retains v1 fields for UI/history.
`query_hash` is `none` for a captured empty query or a per-process HMAC-SHA256
digest of the exact encoded query; oversized queries produce null. The random
key is not logged. `query_group` remains legacy and is not a v2 entropy input.
`upstream_response_ms` measures RoundTrip entry to observed body EOF; it is null
for incomplete/error reads. `upstream_headers_ms` is retained as a different
measurement. V2 CSV converts response timing and IAT to seconds.

`gateway_h2_stream` schema_version=2 records connection_id, stream_id,
started_at and status. HEADERS on a new increasing odd stream ID emits opened;
trailers do not open streams. A constant-memory passive observer counts frame
headers without retaining payloads; Go remains the validating protocol owner.
Invalid/capacity states are explicit, with100k stream cap per connection. These
are observed stream starts, not instantaneous active concurrency or proof that
every stream completed a valid request. s_mux includes observed preflight streams
on selected browser connections. Generator attribution excludes other connections.

The opt-in test traffic boundary additionally permits only fixed `/lab/page`,
`/lab/assets/app.css`, `/lab/assets/app.js`, `/lab/assets/icon.svg`, owned course
detail reads and bounded course queries. Existing exact origin/token/method/body,
concurrency and rate limits remain. Ordinary demo mode has no lab asset/query
exception. Assets have gateway_local outcomes and do not fake backend timing.

Dataset v2 has generator_ground_truth labels plus per-window role checks.
Interrupted/error/unjoined runs cannot be labelled; Mixed requires both roles
within the window. Source hashes bind events/ground truth and new profile files.
Training preparation derives source-group splits before fitting a Normal-only
Markov reference. Training X never contains IDs, labels, engine or ground truth.

## UI-03c additive dashboard contract — 2026-11-01

The local dashboard runner defaults to persistent `dacn2`; it reuses existing
canonical courses and keeps registrations on shutdown. `--test-db` retains the
old disposable QA lifecycle. Direct Gateway session auth/CORS/allowlisted IDs
and request API remain unchanged; backend `.env` is not modified.

Local snapshot schema1 adds `database: dacn2|dacn2_test`, `persistent: boolean`;
`backendMode` is `native-demo-db` or `native-test-db`. Connection fields add nullable
`ja4_r`, `ja4_o`, `ja4_ro`; H2 adds nullable `text`, `settings[{id,value}]`,
`windowIncrement`, `priorities[{stream_id,dependency,exclusive,weight}]`,
`headersPriority`, `pseudoHeaders`. Raw JA4 strings are bounded to8192chars,
original hash100, Akamai text4096; arrays capped64settings/32priorities/16pseudo
names. Only validated allowlisted properties are exposed. Null means unavailable;
0 and [] preserve actual observations. No new model-feature/window/CSV API.


Updated: 2026-10-30. Backend contract and Gateway M1-04 health/event behavior
are implemented and verified locally. User Gateway restart is needed to load
the new source; execution evidence and scope limits are at the end.

## Boundary and identity

### UI-03b direct browser addition (2026-10-31)

User authorized minimal Gateway CORS and fingerprint correlation changes. Existing
backend routes/business logic remain unchanged. gateway_request schema_version1
adds `protocol` (HTTP/1.0,HTTP/1.1,HTTP/2.0 or unknown), now19fields. Earlier18field
examples/verification below are historical. Consumers tolerate additive fields.

New `gateway_tls` JSON schema1 has connection_id and ja4/ja4_r/ja4_o/ja4_ro;
new `gateway_h2` JSON schema1 contains the existing H2 observation fields with
connection_id. Both use the listener's same ID as request events; IDs scoped to
Gateway process/session. TLS event is ClientHello observation, not authentication
or proof handshake succeeded; H2 status and per-request protocol are separate.
Legacy text diagnostics retained. No TLS key/header/body added to JSON events.

Optional browser lab mode configured together by DACN2_BROWSER_ORIGIN (only
http://127.0.0.1:5173), DACN2_BROWSER_TOKEN (64hex ephemeral session capability),
DACN2_BROWSER_COURSE_IDS (1–10 owned positive IDs). All absent disables mode.
Invalid/partial config fails without printing values. No production auth claim:
local Windows user/processes remain trusted. Token is in local page metadata,
never logs/argv/source; removed before forwarding to backend.

In lab mode: direct browser GET /courses and POST /courses/:id/registrations
require exact Origin and X-DACN2-Session. Writes only owned IDs, JSON studentCode,
1KiB/4s read bound,30actions/10s and8inflight. No arbitrary routes/query targets.
Only GET /health,/gateway/health allowed without Origin for supervisor checks.
Preflight OPTIONS validates origin/method/header allowlist and returns204 locally,
no upstream; not counted as workload completion. Lab refusals are local boundary
errors, not bot-blocking policy evidence.400/403/404/405/413/415/429 retain no body
input. CORS exposes X-Request-ID/X-DACN2-Connection-ID/X-DACN2-Protocol, no wildcard
origin/credentials. Actual response includes connection ID and request protocol.
The fixture/rate restrictions apply only in opt-in lab mode; native/K3s defaults
preserve their previous behavior. More detail: DASHBOARD_DATA_MAPPING.md UI-03b.

UI-03 adds a separate local development adapter, not new Gateway/backend routes.
Its concrete endpoints, origin/header/target limits and SSE schema are in
[DASHBOARD_DATA_MAPPING.md](DASHBOARD_DATA_MAPPING.md#ui-03-current-implementation-override--2026-10-31).
Existing service contract below is unchanged. UI demo mode uses native NestJS with
owned fixtures in dacn2_test; does not claim current K3s observation or browser JA4.

The backend is an isolated lab workload. `studentCode` is a caller-supplied synthetic participant identifier, not a verified student identity. No real student data, account authentication, or production authorization is implemented. Bind the local server to loopback. Before networked deployment, explicitly design trusted identity/authorization and network access controls; gateway bot detection is not authentication.

## Read operations

### K3s lab boundary and probe semantics (M1-05g)

The verified backend Deployment runs one trusted lab replica in `dacn2-lab`.
Container HOST0.0.0.0 is necessary for Service access; host exposure remains
only Docker127.0.0.1:13000→NodePort30080, with Kubernetes API127.0.0.1:16443.
Cluster Pods and the local Windows account/Docker administrators are trusted lab
operators, not authenticated end users. No public/LAN publication or external
user access is authorized by this deployment. Caller studentCode remains a lab
identifier; forwarding headers are not identity or authorization. No namespace
RBAC grant or service-account token is given to the backend Pod.

`/health` reports process HTTP liveness, not ongoing DB availability. An unprivileged
DNS-wait initContainer precedes app startup; the app establishes a DB connection
before listen. Startup/readiness/liveness probes use this existing endpoint.
Readiness later remaining200 during a DB outage is a
known limit; no DB-readiness or production availability claim. Successful
`/courses` and detail smoke must separately establish current DB connectivity.

DB password is created as a namespace-local Secret through kubectl stdin from
ignored backend/.env, referenced with secretKeyRef; no real password in tracked
YAML, arguments, logs or example files. The local cluster datastore retains that
Secret, and its admin kubeconfig/Docker access can retrieve it: base64 storage is
not encryption. Keep admin artifacts private; no production secret-store claim.
Only scoped lab app credentials are used. Existing WindowsPG route has sslfalse,
limited to the controlled local lab; no remote TLS guarantee.

- `GET /health`: 200 with service status.
- `GET /courses`: 200, array of `{ id, code, name, capacity, registeredCount, availableSeats }`.
- `GET /courses/:id`: 200 with the same course summary; 400 for invalid ID, 404 for missing course.
- IDs in paths must be positive decimal safe integers (maximum 9007199254740991). IDs in JSON responses are strings to preserve PostgreSQL BIGINT representation.

## Register

`POST /courses/:id/registrations`, `Content-Type: application/json`.

```json
{ "studentCode": "DEMO001" }
```

The body must be an object with exactly `studentCode`, a string matching `[A-Za-z0-9_-]{1,30}`. Normalize to uppercase; do not trim whitespace silently. Invalid bodies/IDs return 400 before any database mutation.

201 response:

```json
{ "id": "1", "courseId": "1", "studentCode": "DEMO001" }
```

- 404: `COURSE_NOT_FOUND`.
- 409: `ALREADY_REGISTERED` (including when the course is now full).
- 409: `COURSE_FULL`.
- Domain errors include `{ statusCode, code, message }`. Validation errors use Nest's standard 400 shape. Unexpected database failures remain 500 and must roll back.
- A retry after a committed registration returns 409; there is no idempotency-key protocol in this slice.

## Consistency and acceptance

All writers lock the course row with `SELECT ... FOR UPDATE` before checking duplicates/capacity. Insert and counter increment run on the same checked-out PostgreSQL client in one transaction. Unique `(course_id, student_code)` and capacity CHECK constraints remain enabled. Rollback must undo both mutations, and pooled clients must always be released. Local transaction lock/statement timeouts bound waits.

Acceptance: valid registration persists once; malformed input, absent course, duplicate, and full capacity leave no mutation. Concurrent distinct participants cannot oversubscribe; concurrent duplicate requests produce one registration/counter increment. An injected counter-update failure rolls back the insert. Unit tests verify transaction cleanup; E2E tests verify persisted outcomes in the dedicated test database.

## Test database

E2E uses `dacn2_test`, separate from `dacn2`; Jest setup selects it before loading the application. Create this database with the existing admin role and apply migrations 001–003 once, then `backend/test/fixtures/grants.sql` (test-only grants). Never apply test grants to the demo database. The test fixture grants allow insertion/deletion of synthetic course rows for cleanup, without elevating the production application role.

E2E creates unique synthetic courses and removes only those rows and dependent registrations in `afterAll`. Do not run E2E against a database containing valuable data. Existing read tests use the seeded CS101 course.

## Gateway M1-04 — contract v1 (implemented locally)

Implemented by gateway/telemetry.go and main.go (M1-04b). Listener remains local HTTPS
127.0.0.1:8443. No inference, rate limiting, metrics exporter or database writes
are introduced by this contract. Request telemetry is separate from the existing
TLS/JA4 and H2 observation messages.

### Gateway-owned health

- Exact decoded path `/gateway/health`, without trailing slash, is reserved by
  Gateway. Query parameters do not change routing and are never logged.
- `GET /gateway/health`: HTTP200, Content-Type `application/json`, body:

```json
{"status":"ok","service":"dacn2-gateway"}
```

- `HEAD` returns the same status/representation headers, without response body.
- Other methods on this exact path: HTTP405, `Allow: GET, HEAD`, fixed body
  `Method not allowed\n` (text/plain). No upstream attempt for any method here.
- This is process liveness: no backend/DB/inference calls, no runtime secrets or
  infrastructure details. Backend downtime must not make this endpoint fail.
- `/health` continues to proxy unchanged to backend; its success is distinct from
  Gateway liveness. `/gateway/health/` is not a local health alias; it proxies.
- Every local health request is still logged, with `route_kind=gateway_local`.
  It must be excluded from future workload/admitted-RPS aggregation.

### Request ID and connection correlation

- Gateway generates an ID per accepted HTTP request: startup-random 16-byte hex
  prefix plus `-` plus a process-wide increasing positive integer (max64 chars).
  Startup randomness failure is an explicit startup error, not a silent fallback.
- Client-provided `X-Request-ID` is not trusted: replace it on the request sent
  upstream and on the response header with the generated ID. No auth meaning.
- Event `request_id`, outbound `X-Request-ID` and response `X-Request-ID` agree.
  Local health and error responses also get this response header when headers can
  still be written. Each request on the same connection gets its own ID.
- `connection_id` is the existing listener-assigned positive integer, shared with
  that connection's H2 observation. Obtain it from server connection context;
  missing context is null, not zero or a fabricated IP-derived ID.
- IDs are local process identifiers; no cross-process/global client identity claim.
  This slice does not retrofit JA4 log correlation or create a client/session store.

### Request completion JSON event

Exactly one `gateway_request` event per HTTP request that enters Gateway's handler,
on normal return, proxy error, client cancellation or response abort/panic. TLS
handshake failures and requests rejected before the handler have no such event;
existing server error diagnostics remain the source for those failures.

Each event line is one JSON object without a text timestamp prefix. Existing
startup/TLS/H2 diagnostics may remain text; consumers select `event` and `schema_version`.
Required fields (nullable fields are present as null when unknown):

- `schema_version`: integer1; `event`: constant `gateway_request`.
- `request_id`: generated ID; `connection_id`: integer or null.
- `started_at`, `completed_at`: UTC RFC3339Nano timestamps; `latency_ms`: finite
  nonnegative number measured by Go's monotonic elapsed clock, not wall-clock subtraction.
  Latency covers handler entry through completion/abort, including upstream wait
  and body copy; it excludes TCP/TLS setup and is not an upstream-only metric.
- `client_ip`: normalized TCP peer IP (IPv4-mapped IPv6 unmaps to IPv4), no port;
  null if invalid/unavailable. `client_ip_source`: `tcp_peer` or `unavailable`.
  Ignore X-Forwarded-For, Forwarded and X-Real-IP for identity; strip them on the
  outbound request and generate X-Forwarded-For from the actual peer only.
  Direct local topology only: introducing a trusted proxy requires a new contract.
- `method`: one of GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS/CONNECT/TRACE/OTHER;
  OTHER represents any other method token without retaining arbitrary client text.
- `route`: bounded route template: `/gateway/health`, `/health`, `/courses`,
  `/courses/:id`, `/courses/:id/registrations`, or `unknown`. For course templates,
  match path shape without recording ID values, including invalid-ID attempts.
  No raw path, query, Host, User-Agent, headers, request/response body or studentCode.
- `route_kind`: `gateway_local` for reserved health path; otherwise `upstream`.
- `upstream_attempted`: boolean, true only once transport RoundTrip is actually
  invoked for this request. False for local health or failure before transport.
  This does not prove network delivery, backend success or admitted/forwarded RPS.
- `upstream_status`: final response status returned by RoundTrip, or null when no
  response was obtained; backend4xx/5xx remain ordinary upstream responses.
- `status_code`: final HTTP status actually committed to the client, or null if
  no final headers were committed. Ignore informational1xx (except protocol-switch101) when recording final
  status; implicit body write commits200. A failed upstream attempt returning
  Gateway502 has upstream_status=null/status_code=502.
- `response_bytes`: number of body bytes successfully written through the response
  writer, excluding headers; count returned n, not requested buffer length.
  HEAD/local errors/partial writes must have truthful counts.
- `outcome`: `gateway_local`, `upstream_response`, `proxy_error`, `client_canceled`,
  `response_aborted` or `handler_panic`; `error_code`: null or enum below.

Illustrative event, not execution evidence; numbers are example values:

```json
{
  "schema_version": 1,
  "event": "gateway_request",
  "request_id": "0123456789abcdef0123456789abcdef-1",
  "connection_id": 3,
  "started_at": "2026-10-30T08:44:35Z",
  "completed_at": "2026-10-30T08:44:35.0125Z",
  "latency_ms": 12.5,
  "client_ip": "127.0.0.1",
  "client_ip_source": "tcp_peer",
  "method": "GET",
  "route": "/courses",
  "route_kind": "upstream",
  "upstream_attempted": true,
  "upstream_status": 200,
  "status_code": 200,
  "response_bytes": 256,
  "outcome": "upstream_response",
  "error_code": null
}
```

### Proxy errors, aborts and privacy

- Default behavior remains bounded proxy-to-backend: upstream response-header
  timeout5s, existing server header/idle limits. This slice does not claim a total
  request/body timeout or add automatic retries.
- If RoundTrip fails before final response headers, current Gateway502 behavior
  remains when writing a response is still possible. Never manufacture upstream200.
- Classification precedence: canceled request context → client_canceled;
  timeout error/context deadline → upstream_timeout; dial error → upstream_dial_error;
  other transport failure → upstream_error. No raw error text in request JSON.
- For proxy_error outcome, error_code is upstream_timeout/upstream_dial_error/
  upstream_error. Context cancellation uses outcome=client_canceled and
  error_code=client_canceled; do not claim delivery of a502 if none was committed.
- Body-copy/read/write failure after response headers may trigger Go's abort
  handling: outcome=response_aborted, error_code=response_aborted; keep the
  already committed status/partial bytes. Do not overwrite a committed200 with502.
  Cancellation detected at completion takes precedence over response_aborted.
- Unexpected handler panic: outcome=handler_panic/error_code=handler_panic,
  preserve committed status/bytes, log once and re-panic so net/http retains normal
  abort/recovery behavior. The re-panic value is normalized to http.ErrAbortHandler
  so net/http does not print arbitrary panic values/stacks. Original values are
  neither included in JSON nor sent to the client.
- Backend400/404/409/500 with a successfully copied response use upstream_response,
  error_code=null. Status alone must not be mistaken for a transport exception.
- Use JSON encoding for fixed/enumerated fields; no client-controlled multi-line
  content. Peer IP is restricted lab metadata, not an authenticated person or a bot
  verdict; shared IP/NAT can represent multiple clients.

### Acceptance before marking M1-04 implemented

- Gateway health GET/HEAD200/other405 works with backend offline and never calls
  RoundTrip. Backend `/health` continues proxying, failing502 when backend is down.
- H1/H2 proxy bodies/status remain correct; streaming/flush and optional response
  operations used by reverse proxy retain behavior after response-writer wrapping.
- Exactly one event and matching generated IDs, including concurrent H2 requests,
  separate IDs on a reused connection and shared H2 connection_id correlation.
- Tests cover spoofed forwarding/request-ID headers, IPv4/IPv6/invalid peer,
  known/unknown/sensitive-query paths, HEAD/no-body, upstream4xx/5xx, refused
  connection, timeout, cancellation, partial response and abort/panic paths.
- Record actual committed status/bytes and bounded nonnegative latency; don't assert
  fragile exact timing. No request-local metadata retained after request completion.
- stdout JSON event emission is synchronous like existing console logging, with no
  new unbounded queue/client map. Output blocking can affect latency; no throughput
  or lossless-persistence claim. Future bounded export/drop accounting is a later task.
- Run gofmt/vet/full Go tests/race/build and controlled local smoke, then update
  evidence. Contract-only M1-04a did not prove runtime behavior; M1-04b evidence follows.

### M1-04b verification — 2026-10-30

- Implemented telemetry.go, telemetry_test.go and main.go wiring. JSON request
  events are written on stdout without the normal logger's timestamp prefix.
- gofmt/vet/full Go tests/race/build PASS. Additional streaming-delivery and
  real client-cancellation tests subsequently passed with race detector.
- Tests use fake transports and real isolated HTTP/TLS loopback servers. H1/H2
  reuse/concurrent requests retain unique IDs and connection_id/H2 correlation;
  forwarding/request-ID spoofing, routes/IPv6/invalid-peer/privacy, statuses,
  timeout/refusal/cancel/body abort/panic/partial write/HEAD/103 and flush covered.
- Compiled source copy (only listen/upstream port changed) smoke: localGET/HEAD200,
  POST405, proxy200, backend-down local200/proxy502, backend recovery200. Exactly8
  completion events, trusted IDs/peer and no sensitive query/header strings.
- Evidence ignored .local-backups/telemetry-smoke-1793351019191/result.json,
  gateway.stdout.log/gateway.stderr.log. Test Gateway18443/backend were stopped;
  user's8443/3000/DB untouched. TLS keylogging disabled for smoke child.
- No performance/load/production/cluster claim. Normal course/health HTTP request
  response scope tested; upgraded protocol tunnels and detached/hijacked-connection
  byte accounting are not validated. response_bytes counts body writes through the
  wrapped response writer, not raw writes after a connection is hijacked.
# M2 additive telemetry fields — 2026-11-06

Opt-in DACN2_TRAFFIC_LAB=1 raises only the existing browser-lab action ceiling
from30to300per10seconds. Exact Origin/token/route/body checks and8inflight ceiling
still apply. The Live runner accepts --traffic-lab only with --test-db and records
trafficLab:true in result.json. Generator requires that flag plus matching active
session IDs and database dacn2_test in both report and snapshot. Its own scheduler
limits dispatch to20actions/s,4clients and300seconds. No arbitrary target URL input.

Latest additive field ua_family is chromium/firefox/safari/unknown. Request event
now has23fields. has_grease checks numeric cipher/extension/version/group/signature
GREASE. Reference profile and optional Markov versions/kind are captured in the
dataset manifest; see current FEATURE_SPEC for coverage and acceptance evidence.

gateway_request schema_version1 adds upstream_headers_ms (nullable nonnegative
RoundTrip-to-headers milliseconds), query_group (none/present) and is_static
(suffix-based boolean). Existing field semantics remain. gateway_tls adds has_grease,
currently scoped to ClientHello cipher suites and extensions. Consumers tolerate
additive fields. CSV schema traffic-window.v1 has 12 ordered feature columns,
session/window keys, optional label, duration status, missing_reasons, coverage,
and a session-local events.jsonl reference. Missing numeric cells are empty.
This is a pilot contract; compatibility and capture gaps are in FEATURE_SPEC.

# Firewall policy API — 2026-12-13

Off unless `DACN2_POLICY_TOKEN` (≥32 characters) is set. Listens on `DACN2_POLICY_ADDR`, loopback only, default
`127.0.0.1:18446`. Every call needs `Authorization: Bearer <token>`.

- `PUT /policy` replaces the whole rule set atomically; any invalid rule rejects the update:
  `{"rules":[{"ip":"10.0.0.9","action":"block|limit","ttl_seconds":60,"rate_per_second":1,"reason":"..."}]}`.
  At most 1024 rules, TTL 1..600 s. An empty list is also the controller's heartbeat.
- `GET /policy` returns `rules`, `counters` and `fallback_active`. `DELETE /policy` removes every rule.

A refused request gets 429 with `Retry-After: 1` and code `POLICY_LIMITED`, `POLICY_BLOCKED` or `FALLBACK_LIMITED`; its
`gateway_request` event carries the same lowercase value in `outcome`. `/gateway/health` is never refused.
`DACN2_NETWORK_MODE=k3s-lab` additionally permits an `http://10.43.x.x:port` upstream.
