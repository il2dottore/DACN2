# Gateway feature specification

## Training contract v2 — 2026-11-08

User requested report-aligned measurements and an enforced training-data boundary.
New captures use traffic-window.v2; historical v1 CSVs remain unchanged and are
not silently relabelled or interpreted with v2 units. The report's hypothesized
ranges are hypotheses, not acceptance thresholds or values to manufacture.

| Feature | v2 definition |
|---|---|
| r_no_grease | requests joined to TLS without GREASE / requests joined to TLS |
| rho_ja4 | distinct joined JA4 / distinct joined TCP peer IP |
| m_cross | mismatch fraction among recognized versioned JA4/H2/UA-family pairs; unknown is missing with coverage |
| s_mux | distinct observed initial client HEADERS stream IDs / H2 connections in the 5-second window; not instantaneous concurrency |
| h_ip | Shannon entropy, log2, of request counts by TCP peer IP |
| h_uri | Shannon entropy of normalized base routes |
| h_query | Shannon entropy of per-instance HMAC digests of exact encoded query strings, including an explicit empty-query class; never raw query values |
| r_static | static-resource requests / eligible requests, all observed at Gateway |
| r_ip | requests / active peer IP / 5 seconds, req/s/IP |
| iat | mean successive request-start gaps per TCP peer IP, seconds; reconnects preserve the observed peer sequence |
| l_markov | mean natural log transition probability per observed peer sequence; Laplace-smoothed reference fitted from Normal training groups only |
| t_up | mean elapsed upstream RoundTrip-to-body-EOF, seconds, excluding transport errors/incomplete body reads; includes gateway body-read pacing, not pure backend CPU time |

Peer IP is an observed network endpoint, not an authenticated user. NAT and a
single localhost browser do not supply a diverse training population. The
restricted traffic lab may serve fixed HTML/CSS/JS/SVG at Gateway and vary bounded
queries; ordinary registration routes remain unchanged. Any transport helpers
must preserve end-to-end browser TLS and bind real loopback source addresses;
X-Forwarded-For never creates source-IP diversity.

Raw events, versioned profile references and generator request ground truth are
retained for replay. Scenario labels express controlled generator intent, not
evidence of real-world attack saturation. Unjoined/error/interrupted scenarios
cannot receive a valid label. Empty, partial, unlabelled, malformed, incomplete
capture or missing-feature windows are excluded from training exports.

Training preparation groups by source Gateway session before deriving a Markov
reference or any preprocessing. Train/validation/test groups must be disjoint;
only explicitly labelled Normal training events may fit the Markov reference.
Fixture references are forbidden. IDs, labels, tool identifiers and ground truth
never enter X (exactly the 12 ordered feature columns). y and group metadata are
separate. Every export writes a quality receipt and refuses a readiness claim
when class/session/tool/IP diversity or feature variation is insufficient.

Verification plan: hand-calculated weighted GREASE, query distinctions, units,
reconnect IAT and train-only Markov; delayed-body upstream timing; fragmented H2
stream counts and trailers; wrong/missing labels and group leakage rejection;
bounded local runtime smoke. No production/model-accuracy claim from those tests.

Primary references consulted: RFC8701 (GREASE numeric extension values), RFC9113
sections5/8 (streams and HEADERS), Go1.27.3 net/http Response.Body semantics,
scikit-learn GroupKFold/common pitfalls (group separation and train-only fitting).
https://www.rfc-editor.org/rfc/rfc8701.html
https://www.rfc-editor.org/rfc/rfc9113.html
https://pkg.go.dev/net/http#Response
https://scikit-learn.org/stable/common_pitfalls.html
https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.GroupKFold.html

## Generator-attributed scenario export — 2026-11-06

scripts/generate-traffic.cjs runs fixed-loopback, test-DB-only scenarios and
exports a separate dataset under .local-backups/traffic/traffic-UUID/dataset/.
T0 is recorded after all browser clients are prepared. Windowing uses the existing
5s contract. Request IDs returned to each Chrome fetch select Gateway completions;
TLS/H2 metadata are joined by their source-session connection IDs. The source Live
logs are retained unchanged. Scenario/client IDs and legitimate/attack ground truth
stay in separate generator files, outside12model inputs. dataset_scope declares
generator_attributed_requests. source_gateway_session_id and split_group_id identify
shared source state; all runs sharing that group must stay in one ML split.
Labels use operator_scenario_intent provenance. Missing response IDs or missing
joined completions clear the label and mark data_quality incomplete.
Partial final windows retain duration status. Idle/full windows still appear.
No Markov artifact is copied from Live, preventing fixture values from entering
these scenario exports. Replay can later use a train-only reference.
Both roles use installed Chrome; human clients alternate reads and fixture
registration with500–1500ms think-time, bot clients repeat reads without think-time.
Default offered caps are2actions/s Normal and8for the other cases; actual goodput
is measured. Fixed templates are pilot workloads. API-only route restrictions keep
query/static features constant in this version; single-host IP diversity is limited.

## Bounded lab v1 acceptance — 2026-11-06

The pending second-GUI and process-crash checks below are now satisfied.
User session1793931659689 has39closedCSVrows,201/409HTTP2 screenshot evidence,
cleanup:true and0duplicate/late/malformed events. Replay SHA256 exactly matches
a64040776ee3f92cdfebe84393ccdcc809cd77e87823fd596dc93f2d97131663.
Its eligible windows have numeric values for all12features using the explicitly
marked Markov fixture. First-request IAT/Markov remain null. An IAT greater than
5000ms is valid because intervals can cross window boundaries.
scripts/tests/collector-crash.cjs killed a separate worker before clean shutdown,
recovered2events from its log, detected1incomplete trailing line and reproduced
the same CSV hash on repeated recovery. Evidence is under
.local-backups/m2/crash-1793931943854/. This verifies process termination recovery
from retained writes, with no claim about physical power-loss durability.
M2-01/M2-02 are accepted for this bounded lab v1. Event/session caps, known-profile
coverage, connection-local behavior and train-only reference requirements remain
part of the contract. Dataset/scenario/model validation is M2-03 onward.

## M2 implementation checkpoint — 2026-11-06

Latest verification supersedes the initial pilot gaps below. Eight feature tests and
five adapter tests PASS. Go full tests/vet/race/build PASS (3.438s / race4.322s).
GUI Chrome session1793930731964 proved registration201, duplicate409, HTTP/2,
joined JA4/H2 and periodic CSV; stop cleanup:true. Session1793931318740 proved
separate CSV/reference snapshots and cleanup:true; GUI interaction in that second
session was stopped by Computer Use URL-confidence enforcement.
Loopback lab feature-lab-1793931296098 independently counted10 client stream IDs
against10 Gateway H2 requests on one connection,12requests total from2peerIPs,
query mix, static ratio1/12 and real upstream timing. Eight tests include all12
numeric formulas with fixed reference inputs, nulls, malformed IP, unknown pairs,
cross-window IAT, late-event revision, duplicate/replay hash and damaged log recovery.

UA family is now emitted as chromium/firefox/safari/unknown, never raw UA.
m_cross is mean mismatch on request pairs recognized by the exact JA4 + Akamai
MD5 profiles in scripts/data/fingerprint-profiles.json. Initial profile version
chrome-lab-20261106-v1 covers two observed Chromium fingerprints from the known
GUI browser session. Unknown pairs stay null with coverage0. Copy reference files
into every dataset session so future changes do not silently alter old sessions.
GREASE v1 now checks ciphers/extensions/supported versions/groups/signature schemes.
ALPN byte strings are outside this explicit numeric definition.
Optional DACN2_MARKOV_REFERENCE points to a versioned local JSON reference with
kind fixture or train_reference. Fixture output is marked markov_kind:fixture
and must be excluded from training. Production references declare train_session_ids;
replay refuses overlap when the dataset manifest explicitly declares holdout or
validation. Actual split correctness remains the training pipeline's responsibility.
Optional DACN2_WINDOW_LABEL accepts only the four project classes and records
operator_declared provenance. Default labels remain empty.
Test-DB runner generates a separate per-session certificate. This enabled GUI
verification after the configured native certificate expired, without replacing it.
Native non-test startup still requires a valid configured certificate.

Remaining acceptance: finish GUI verification in the second session, validate
end-to-end numeric m_cross/reference behavior beyond unit fixtures, and record a
hard-kill/recovery pilot. M2 remains IN_PROGRESS. Existing per-session memory/event
bounds and limited profile coverage apply.

Current implementation is a bounded pilot collector in scripts/lib/feature-window.cjs.
Each session starts T0 at collector creation, UTC; windows are [T0+5k,T0+5(k+1)).
Requests are assigned by started_at. Health (/health and /gateway/health) and OPTIONS
are excluded; other request outcomes are retained. Every window through shutdown is
exported, including empty windows. The final shorter window is partial.
Request ID deduplicates completions within one session. connection_id belongs to that
session only. IP uses the TCP peer. IAT and Markov use connection-local sequences,
ordered by started_at then request ID for ties. The later request owns a cross-window
interval/transition. Concurrent requests are ordered observations, not authenticated
user navigation. IP coverage in loopback labs must be reviewed before training.

| Feature | Formula/unit | Eligibility and current evidence |
|---|---|---|
| r_no_grease | non-GREASE connections / eligible connections | numeric ClientHello fields; Go per-field tests and real Chrome GREASE |
| rho_ja4 | distinct JA4 / distinct IP | same request subset joined to TLS; ratio can exceed one |
| m_cross | mean of mismatch0/1 on known pairs | bounded UA enum plus exact JA4/H2 reference; unknown pairs excluded with coverage |
| s_mux | H2 requests / active H2 connections | 10 issued client stream IDs matched10handler requests, sequential and concurrent |
| h_ip | -sum(p log2 p), bit | requests with peer IP |
| h_uri | -sum(p log2 p), bit | bounded route templates, including unknown |
| h_query | -sum(p log2 p), bit | none/present query classes v1; values never retained |
| r_static | static requests / eligible requests | case-insensitive path suffix css/js/png/jpg/svg/ico/woff2; useful only for paths observed by Gateway |
| r_ip | requests with IP / distinct IP | invalid/missing peers excluded and counted in coverage |
| iat | arithmetic mean consecutive gaps, ms | connection-local, equally weighted intervals across connections |
| l_markov | arithmetic mean ln P(next route given previous) | supplied train-only reference; fixture supports unseen_probability; live defaults null |
| t_up | mean time from RoundTrip entry to response headers, ms | includes successful transport responses with backend 4xx/5xx; transport errors excluded |

Empty denominators produce empty CSV cells (null) plus missing_reasons, while observed
zeros remain zero. coverage contains valid request/IP/query/static/TLS/GREASE and
connection counts. A complete window denotes full duration only, not full capture.
The current schema does not certify lossless capture or model readiness.

Every five seconds the bounded session log is replayed to replace windows.csv via
a flushed temporary file. Later completions revise their original windows on the
next replay. Stop performs a final replay. Replay of identical inputs/end time is
deterministic. Resource limits: 100,000 selected events, 1 MiB input fragment,
one-hour session. Exceeding limits stops the Live session with collectorError.
These pilot limits must be revised through a separately tested streaming design
before bulk collection. Files are under .local-backups/ui-live/SESSION/dataset/.
Recovery command: node scripts/replay-features.cjs DATASET_DIR END_UTC [MARKOV_JSON].
Replay counts malformed lines, skips them, and records CSV hash. Recovery never
certifies completeness of a truncated source. Disk exhaustion/error remains visible.
Markov JSON must be a trusted local artifact with version, transitions[from][to]
and unseen_probability in (0,1]. Fit it only after session splits.

Remaining acceptance is listed in the latest verification above. M2-01/M2-02
remain IN_PROGRESS until those checks are finished.

## Fresh-machine gateway audit — 2026-11-05

Scope: read-only readiness review of commit
`277d9f5a4db3d7868ce21ca69a3cff03eaead7fc`, using `compose.team.yaml` on a
new Windows checkout. Existing extraction code was not changed. The gateway
works as raw telemetry, but the complete 12-feature training pipeline is not
ready for bulk collection.

Actual checks: `scripts/team.ps1 start` built and started all four services;
PostgreSQL/backend/dashboard healthy, gateway reachable. Seven explicit Node
requests plus Edge health and automatic favicon produced nine completion
events: five HTTP/1.1, four HTTP/2.0, three TLS events and two H2 observations.
Local gateway health bypassed upstream; backend health and five-course list
returned 200; missing course returned 404; empty registration body returned 400.
No registration or application-data writes were made. HTTP/1.1 and Node H2
trusted only the generated lab certificate; Edge used its certificate SPKI in
a separate temporary headless profile, without changing the system trust store.

All seven explicit response request IDs matched exactly one completion; all
completion events joined TLS by connection ID and H2 events where applicable.
Generated IDs replaced a supplied request ID; supplied X-Forwarded-For did not
become client identity. Edge H2 metadata produced Akamai
`1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`, MD5
`52d84b11737d980aef856699f885ca86`, independently recomputed with Node crypto.
Node H2 omitted the initial connection WINDOW_UPDATE and correctly yielded
`akamai=null`, `akamai_reason=missing_window_update`. This is serializer/join
verification, not an independent packet capture or proof for every client.
Full Go gateway tests passed in Go 1.27.3 Linux container
(`go test -count=1 -timeout 60s ./...`).

| Training input | Current usable evidence / missing work |
|---|---|
| r_no_grease | GREASE is not a structured TLS field; JA4 removes GREASE. Add explicit capture evidence before calculating the ratio. |
| rho_ja4 | JA4 and peer IP exist, but define window weighting and correct observed client topology. |
| m_cross | User-Agent family and the compatibility rules are absent from structured events. |
| s_mux | Requests have connection IDs and protocol; exact stream IDs/lifecycle are not recorded for the full connection. Define whether handled-request counts satisfy the intended formula. |
| h_ip / r_ip | Current requests all share Docker peer `172.18.0.1`. Distinct generator contexts or spoofed headers do not demonstrate distinct clients. |
| h_uri | Bounded route exists; define endpoint normalization, unknown routes and window calculation. |
| h_query | Query information is deliberately absent; choose a privacy-preserving representation and formula before collection. |
| r_static | No static-resource classification; unknown route alone cannot identify a static request. |
| iat | Handler start timestamps exist; define per-client identity, ordering, first sample and window boundaries. |
| l_markov | Route observations exist, but no normal-navigation model or likelihood computation is implemented. |
| t_up | `latency_ms` measures the whole gateway handler/response, including downstream writes. Add a separately defined upstream timing measurement. |

Collector prerequisites: immutable run/session identifier on all retained events,
gateway-instance/restart disambiguation (connection IDs restart at 1), TLS/H2
timestamps and capture quality, bounded retention/backpressure, explicit
5-second window formulas and missing-value semantics, generator-side labels
kept out of features, and session-based train/validation/test splits. Consume
structured stdout once; legacy diagnostic H2 lines duplicate the same
observation and must not be counted as separate captures.

Local evidence: `.local-backups/setup-audit/smoke.json`, `gateway.log`,
`verification.json`; smoke and log-validation scripts in the same ignored
folder. The Docker dashboard is still a static preview: actual browser load
showed “DỮ LIỆU MẪU” and “Trực tiếp (chưa có)”. No live adapter, dataset,
model, autoscaler or traffic generator was added in this audit.

## UI-03c explanatory inventory — 2026-11-01

Dashboard's fingerprint explorer now lists the 12 planned features from the master
plan: r_no_grease, rho_ja4, m_cross, s_mux, h_ip, h_uri, h_query, r_static, r_ip,
iat, l_markov, t_up. This is an educational inventory, not final M2 formulas or
implemented aggregate outputs. Units labeled provisional stay provisional.
All 12 values are unavailable until their actual calculations are implemented
and tested. Raw JA4/H2 metadata and per-request latency are separate observations;
Gateway total latency must not silently substitute for t_up. No CSV export,
training-data retention or labeling pipeline is introduced in steps1–2.


## M1-06 — controlled one-Pod capacity measurement

Pre-measurement contract (2026-10-30): selected by user after M1-05h. Only local
owned lab GET `/courses` on HTTP127.0.0.1:13000 and HTTPS127.0.0.1:18443; one
backendPod500m/192Mi, WindowsPG with5courses, unchanged data, HTTP/1.1 keepalive.
No DDoS/client attribution, training data collection, public targets or DB writes.

Hard bounds: rates10/25/50/100/200/400req/s,≤32inflight, response64KiB,
request timeout1s,≤180s generating requests, overall10min including setup/cleanup.
GeneratorRSS≤256MiB; stop on hostfree<1GiB, backendrestart/OOM or errorburst>5%.
Ctrl+C stops request generation/own Gateway/cluster; preserve unrelated services.
Preflight validates one Ready backendPod, image/resources/loopback cluster owner.

Use open-loop scheduled slots with no unbounded queue. Record scheduled, dispatched,
completed, success/error, concurrency-shed, late-shed, scheduler lag and actual
drain duration; do not hide unserved slots or report desiredRPS as achievedRPS.
Latency measured monotonically at dispatch through body completion (not scheduled
arrival); unserved slots are reported separately to expose omission under load.
Each target warmup2s, discovery tiers5s, then two15s validation repeats at its
highest passing tier. On a failing validation, report C unavailable rather than
loosening conditions. Stop higher tiers once a discovery tier fails the condition.

Project capacity condition: p95≤80ms, HTTP/transport error≤1%, successful slots≥95%,
no generator-late shedding. This adopts80ms as a local experimental threshold,
not a claim the Report specified this exact percentile or an achieved production
SLO. Record p50/p95/p99 and all unmet targets; no tuning thresholds after results.

For each target, highest passing offered tier is a validated working point, not
maximum sustainable capacity. C is floor(0.8×minimum achieved goodput over both
validation repeats and both targets);20%headroom is an explicit project scaling
choice, not a measurement. If400passes, mark saturation not reached. Repeat values
show noise; Gateway/direct differences include TLS/proxy and run-order/system
effects, not an isolated causal overhead claim. Record generatorCPU/RSS and
backendcgroup or metrics snapshots with sampling limitations. Changing hardware,
Podquota, DBsize, endpoint/mix or competing apps requires recalibration before M5.

## M1-03 — HTTP/2 fingerprint (draft)

### Mục đích
Thu đặc điểm HTTP/2 phía client để phục vụ fingerprint.
Chưa dùng fingerprint để tự kết luận hoặc chặn client.

### Dữ liệu cần quan sát
- SETTINGS đầu tiên của client, không phải ACK:
  giữ danh sách ID/value theo đúng thứ tự xuất hiện.
- WINDOW_UPDATE đầu tiên trên connection (stream_id = 0):
  giữ giá trị increment.
- PRIORITY frames và priority metadata trong HEADERS:
  lưu riêng, không đánh đồng hai loại.
- Pseudo-header của request đầu tiên:
  giữ thứ tự tên, không lưu giá trị header.

### Baseline Chrome đã kiểm chứng
- SETTINGS: 1:65536;2:0;4:6291456;6:262144
- WINDOW_UPDATE increment: 15663105
- Pseudo-header order: :method,:authority,:scheme,:path
- HEADERS priority: exclusive=1, dependency=0, weight=256
- Không thấy standalone PRIORITY frame trong capture mẫu.

### Quy tắc
- Phân biệt giá trị 0 quan sát được với dữ liệu chưa thu được.
- Dữ liệu thiếu/lỗi không được tạo fingerprint như dữ liệu đầy đủ.
- Không lưu body, cookie, authorization hoặc TLS session keys.
- Observer phải có giới hạn thời gian, bộ nhớ và số connection.
- Giới hạn thử nghiệm cho mỗi kết nối: tối đa 64 KiB dữ liệu đầu vào,
  tối đa 32 frame và tối đa 2 giây kể từ khi bắt đầu đọc H2.
- Tối đa 128 kết nối được quan sát cùng lúc; khi hết chỗ, đánh dấu
  observation_unavailable cho kết nối mới.
- Ngừng quan sát khi đã có SETTINGS đầu tiên, WINDOW_UPDATE của
  connection và pseudo-header request đầu tiên, hoặc khi chạm giới hạn.
- Nếu thiếu một trường bắt buộc, ghi incomplete cùng lý do; không tính hash.
- Không giữ byte/header value sau khi trích xuất các trường cần thiết.
- Akamai four-field text/MD5 đã triển khai ở M1-03g, cùng phiên Chrome headless
  đã đối chiếu độc lập PASS ở M1-03h. JA4 variants đã có ở M1-03i; chờ runtime
  restart/log check trước khi chốt phạm vi M1-03.

### M1-03i — JA4 raw/original (hiện tại, 30/10/2026)
- Runtime bổ sung15:44:35: user restart, đủ4JA4 logs và H2/Akamai event; Node
  SHA256 từ raw phiên thành công khớp JA4/JA4_o. M1-03 extraction local scope
  chốt DONE trong tracker; các dòng “chờ runtime” dưới đây là trạng thái trước lần này.
- ja4.go dùng chung raw-list helpers; không mutate các slice ClientHello.
  JA4/JA4_r sort cipher/extension, extension bỏ0000/0010; JA4_o/JA4_ro giữ thứ tự
  gốc và giữ0000/0010. Mọi dạng bỏ GREASE, signature algorithms luôn giữ wire order.
- JA4_r/JA4_ro dùng hex lowercase4 ký tự, danh sách dấu phẩy; signature list có
  underscore riêng khi có giá trị. JA4_o hash SHA256 truncated12 của original lists.
  Empty cipher/extension hash dùng000000000000 theo technical spec; raw empty dùng
  field rỗng. Prefix dùng cùng hàm đã có; scope TLS-over-TCP, không QUIC/DTLS.
- main.go giữ dòng JA4 cũ, thêm JA4_r/JA4_o/JA4_ro trong ClientHello callback.
  Chỉ ID/algorithm metadata, không domain/header/body/secret trong các dòng mới.
  JA4_o/ro có thể đổi khi browser thay wire order, không phải lỗi sorted JA4.
- FoxIO reference pin c6469a7b0dbf8fe963810162429fbfd9d1acc4d5:
  https://github.com/FoxIO-LLC/ja4/blob/c6469a7b0dbf8fe963810162429fbfd9d1acc4d5/technical_details/JA4.md
  và python/ja4.py đã đọc để đối chiếu. Published JA4/JA4_r/JA4_o/JA4_ro fixture
  PASS, cùng GREASE/order/empty/no-signatures/input-nonmutation tests.
- Offline capture M1-03h: TShark4.6.9 JA4/JA4_r khớp Go; original/raw-original
  từ ordered ClientHello metadata khớp Node independent computation. Không dùng
  TLS key log hoặc phát traffic mới. TShark không xuất original variants ở check này.
- Capture sample: JA4 t13i1516h2_8daaf6152771_cb7bf5808d99,
  JA4_o t13i1516h2_acb858a92679_866014123543.
  Evidence .local-backups/ja4-variants-offline-1793349598621/result.json.
- gofmt/vet/full Go tests/race/build PASS; chưa restart user Gateway để kiểm log
  bốn dạng trên phiên mới. Không tự gọi toàn bộ M1 hoặc 12-feature pipeline DONE.

### M1-03h — đối chiếu capture cùng phiên (hiện tại, 30/10/2026)
- Chrome156.0.8078.79 headless profile mới → Gateway bản sao trên127.0.0.1:18443
  → backend thật3000. Bản sao chỉ đổi bind port, SHA256 từng source/module đã ghi
  trong evidence; không sửa Gateway source/tiến trình8443 người dùng.
- Capture NPF_Loopback TCP18443/host127.0.0.1, max20s/1024KiB/200packets.
  Thực tế35packets/0drop,11packet chứa H2; tcp.stream0 client49806, stream H2=1.
- TShark4.6.9 với keylog lab riêng đọc SETTINGS/WU packet12, health HEADERS14,
  response22/:status200. Chỉ một Gateway observation và một health request trong
  capture, ghép cùng phiên rõ ràng. Mọi metadata và Akamai text/Node MD5 khớp Go.
- SETTINGS1:65536;2:0;4:6291456;6:262144, WU15663105, standalone priorities[],
  HEADERS exclusive=true/dependency0/weight256, pseudo method/authority/scheme/path.
  Akamai text/hash khớp baseline Chrome ở M1-03g.
- Evidence ignored: .local-backups/h2-same-session-1793349076648/result.json,
  http2.json, gateway.log, dumpcap.log, chrome-health.pcapng; tls.keys riêng không
  in/embed/share. PCAP SHA2563ca176015673fba91c2a7207f68aa9a480905d1e55087da110804a86a4301636.
- Gateway/Chrome/dumpcap thử kết thúc, cổng18443 đã kiểm tra bind lại được.
  TLS keylog chỉ bật trong env process thử. Chứng chỉ allowlist SPKI chỉ Chrome
  process/profile lab; không thay trust store hay cấu hình browser người dùng.
- Đây là một Chrome headless sample, không chứng minh mọi browser/session hoặc
  hiệu năng/tất cả failure paths. Không rerun application tests ở capture-only slice;
  bằng chứng vet/tests/race/build của M1-03g giữ nguyên. Không dataset/K3s/model.

### M1-03g — Akamai serialization/hash (hiện tại, 30/10/2026)
- akamai.go tạo chuỗi numeric SETTINGS|connection-WU|standalone-PRIORITY|pseudo-order.
  Giữ wire order, không sort; ID lạ/ID lặp/settings value0 giữ nguyên.
  PRIORITY tuple dùng stream:exclusive(0/1):dependency:weight(1..256), nối dấu phẩy;
  danh sách quan sát rỗng dùng 0. HEADERS priority vẫn là metadata riêng, không gộp vào tuple.
- Profile output: akamai-h2-four-field-v1, text không whitespace/newline và MD5
  lowercase hex của đúng bytes text. MD5 là nhãn fingerprint tương thích, không xác thực.
- Chỉ xuất khi status=headers_observed, SETTINGS đã quan sát, connection WU có
  increment hợp lệ, PRIORITY interval đã quan sát và đủ bốn pseudo-header m/a/s/p
  không lặp. Extended/partial CONNECT chưa hỗ trợ serializer, vẫn giữ metadata.
- Mọi status lỗi/thiếu/unsupported trả akamai=null, akamai_reason cụ thể.
  Không thay WU thiếu bằng 0/00 dù format tham chiếu có sentinel absent. Đây là
  missing-capture policy của dự án, không được hiểu là client không gửi WU.
- Event JSON có akamai={format,text,md5} hoặc null. Serializer chạy trên snapshot
  sau khi trả slot, không giữ parser/headers và không ảnh hưởng proxy decision.
- Fixture Chrome baseline/live metadata: text
  1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p
  MD5 52d84b11737d980aef856699f885ca86.
- Test fixture Firefox từ paper, Chrome từ baseline; MD5 kỳ vọng tính độc lập bằng
  Node crypto. Order/duplicate/unknown/settings empty/priority vs HEADERS priority,
  missing/error/unsupported và live event integration PASS. gofmt/vet/full tests/
  race/build PASS. Chưa restart code mới hay đối chiếu hash live cùng phiên bằng tool độc lập.
- Nguồn primary format: Akamai Black Hat EU2017 whitepaper §4 (bản gốc có pseudo
  suffix và absent WU00); curl_cffi customize docs (four-field representation).
  TrackMe source đã đọc tại commit 9d2e865ad663ae114e28c33ddc08a4797b4ecaa8:
  https://github.com/pagpeter/TrackMe/blob/9d2e865ad663ae114e28c33ddc08a4797b4ecaa8/pkg/http/fingerprint_h2.go
  và pkg/server/connection_handler.go (MD5 call, priority weight+1).
  https://www.blackhat.com/docs/eu-17/materials/eu-17-Shuster-Passive-Fingerprinting-Of-HTTP2-Clients-wp.pdf
  https://github.com/lexiforest/curl_cffi/blob/main/docs/impersonate/customize.rst

### M1-03f — live owner và tích hợp Gateway (hiện tại, 30/10/2026)
- main.go nạp certificate, cấu hình ALPN h2/http/1.1 rồi Server.Serve qua
  observedTLSListener. Go 1.27.3 nhận diện wrapper TLS qua HandshakeContext/
  ConnectionState; GetConfigForClient/JA4 và keylog opt-in vẫn hoạt động theo code.
- h2_live.go giữ parser riêng cho mỗi connection; tối đa 128 observer đang thu
  bằng channel slots. Đây không phải giới hạn tổng số TCP connection/request.
  Hết slot: một event observation_unavailable/capacity, proxy tiếp tục bình thường.
- Làm rõ mốc timeout: 2 giây từ lần Read H2 đầu tiên được gọi sau handshake,
  trước khi chờ byte plaintext. Client im lặng cũng hết thời gian quan sát.
  Không tính từ TCP accept; không thay read deadline/đóng kết nối khi observer timeout.
- Read, timer callback và Close dùng chung mutex. Kết thúc quan sát chỉ một lần,
  dừng timer, bỏ parser/block và trả slot trước report; các Read sau không thu lại.
  H1/TLS handshake chưa thành công không chiếm slot observer. Không tạo keylog mặc định.
- Event H2 observation là JSON có connection_id, status/reason, settings,
  window_increment, priorities, headers_priority, pseudo_headers, frames, bytes.
  Missing=null; settings/priorities đã quan sát rỗng=[]; giá trị header/body/key không
  có trong snapshot/log. ID này chưa được ghép vào log JA4, không phải client identity.
- Integration tests dùng production listener/manager: H1/H2 proxy 200, saturated
  slots vẫn 200, TLS peer im lặng timeout nhưng Read mạng còn chờ, Close đồng thời,
  đúng 128 observer/129 bypass/re-admission và cleanup PASS. Full Go tests/vet/race/
  build PASS. Không đo throughput/latency/memory full-lab hoặc chống DDoS thực tế.
- Chưa restart Gateway do người dùng đang chạy, chưa smoke binary trên 8443/backend
  thật, chưa live Chrome/capture độc lập hoặc Akamai text/hash. Source đã tích hợp;
  cần restart để tiến trình cũ dùng code mới. Không gọi M1-03 DONE.

### M1-03e — HPACK/CONTINUATION (hiện tại, 30/10/2026)
- Ghi đè điểm dừng M1-03d bên dưới: quan sát tới END_HEADERS của header block
  đầu tiên, kể cả nhiều CONTINUATION. Không được chen frame khác hay đổi stream.
- Dùng golang.org/x/net/http2/hpack v0.62.0, kiểm tra API trong source đã cài;
  go.mod/go.sum pin dependency. Không tự viết Huffman/dynamic-table decoder.
- Tối đa 16 KiB block nén; 4096 byte dynamic table; 8192 byte mỗi name/value;
  tối đa 128 fields và 16 KiB decoded header-list size (name+value+32 mỗi field).
  Vẫn chung budget 64 KiB/32 frame/2 giây. Đây là lab caps, không phải KPI.
- HPACK cần giữ encoded bytes và header values tạm thời để giải mã/dynamic table.
  Không ghi file/log/gửi đi các giá trị này; bỏ tham chiếu block/decoder ở mọi
  trạng thái kết thúc (không cam kết secure-zero bộ nhớ Go). Chỉ tên pseudo-header
  theo wire order được giữ làm kết quả. Không giữ body hay header values sau đó.
- headers_observed thay first_headers_observed. Chỉ nói đã giải mã header block
  và có :method, không chứng minh HTTP request hợp lệ toàn bộ. Kiểm tra duplicate/
  pseudo sau regular/unknown pseudo; net/http vẫn chịu trách nhiệm validation request.
  Không có WU stream0 vẫn là nil; không được tính hash đầy đủ từ dữ liệu thiếu.
- HPACK sai/truncated: invalid. Vượt cap hoặc thiếu :method: incomplete, có reason.
  Không xuất pseudo-header list một phần khi lỗi/EOF/timeout/limit.
- END_HEADERS flag lưu cho HEADERS ban đầu; false có thể vẫn thành công sau
  CONTINUATION. Status kết thúc cho biết block đã giải mã, không dựa riêng flag này.
- Tests: RFC7541 C.3.1/C.4.1 độc lập; Huffman/indexed/dynamic table, mọi split
  HPACK qua CONTINUATION/từng byte/EOF, wrong stream/interleave, malformed/limits/
  cleanup và TLS Go client proxy H1/H2 PASS. gofmt/vet/full tests/race/mod verify PASS.
- Chrome fixture trong h2_frames_test.go là tổng hợp metadata và static HPACK để
  test logic, không phải raw replay của capture Chrome. Chưa live Chrome verification.
- Chưa main.go integration, admission128/idle timer, Akamai serialization/hash.
- Nguồn: https://pkg.go.dev/golang.org/x/net/http2/hpack@v0.62.0
  và https://www.rfc-editor.org/rfc/rfc7541.html (Appendix C).

### M1-03c — parser SETTINGS đầu tiên (30/10/2026)
- Phạm vi: h2_initial.go đọc preface, frame header 9 byte và payload SETTINGS
  theo RFC 9113 §3.4, §4.1, §6.5. Đây chưa phải bộ kiểm tra toàn bộ HTTP/2.
- Giữ đúng thứ tự ID/value, kể cả ID lạ, ID lặp và giá trị 0. SETTINGS rỗng
  hợp lệ được phân biệt với chưa quan sát được SETTINGS.
- Trần riêng cho SETTINGS đầu tiên: 64 mục; đây là giới hạn lab, không phải
  giới hạn giao thức. Vượt trần: incomplete/settings_limit. Header khai báo
  vượt ngân sách đầu vào 64 KiB: incomplete/byte_limit, không cấp phát payload.
- Trạng thái collecting → settings_observed, incomplete hoặc invalid.
  Sai preface/header/giá trị SETTINGS được kiểm tra: invalid kèm lý do.
  EOF/read error khi chưa đủ dữ liệu: incomplete/read_ended. Timeout: incomplete/timeout.
  Dữ liệu SETTINGS một phần bị loại bỏ khi kết thúc thất bại.
- settings_observed chỉ xác nhận SETTINGS đầu tiên, chưa là fingerprint hoàn chỉnh.
  feed trả số byte đã dùng để lớp gọi có thể chuyển tiếp phần còn lại cho parser sau.
- Deadline 2 giây được kiểm tra khi gọi feed (kể cả feed rỗng). Parser không tạo
  timer/goroutine; owner tương lai phải kiểm tra khi read idle và dọn tài nguyên.
- Test wrapper hiện gọi parser với dữ liệu Go client thật. Chưa tích hợp main.go;
  giới hạn 32 frame/128 connection và timeout idle thực tế chưa được triển khai.
- Tests bao phủ mọi vị trí chia đôi, từng byte, EOF tại mọi vị trí, order/duplicate/
  unknown ID/zero/empty, reserved stream bit, frame header/SETTINGS sai, deadline,
  giới hạn 64/65 mục và độ dài payload lớn. Fixture Chrome là baseline đã chép
  từ capture; integration mới dùng Go client, chưa đối chiếu live Chrome.
- Nguồn: https://www.rfc-editor.org/rfc/rfc9113.html
- Kiểm chứng M1-03c: gofmt/go vet/full Go tests và go test -race PASS;
  race detector chỉ kiểm tra các đường chạy trong tests hiện có.

### Kiểm chứng dự kiến
- Đối chiếu từng trường với capture Chrome đã lưu.
- Kiểm tra frame bị chia qua nhiều lần đọc.
- Kiểm tra thiếu dữ liệu, dữ liệu lỗi và vượt giới hạn.
- Xác nhận proxy HTTP/1.1 và HTTP/2 vẫn hoạt động.

### M1-03d — metadata sau SETTINGS (30/10/2026)
- h2_frames.go ghép parser SETTINGS với vòng đọc frame tiếp theo, dùng chung
  ngân sách 64 KiB/2 giây. Trần 32 frame tính cả SETTINGS đầu tiên.
- Giữ WINDOW_UPDATE stream 0 đầu tiên (bỏ reserved bit), increment phải khác 0.
  WINDOW_UPDATE stream khác không được dùng làm connection increment.
  nil có nghĩa chưa thấy trong khoảng quan sát, không thay bằng số 0.
- PRIORITY frames giữ wire order, stream, exclusive, dependency và weight thực
  bằng byte + 1. HEADERS priority giữ riêng, xử lý đúng PADDED/PRIORITY flags.
  Kiểm tra độ dài, stream 0 không hợp lệ, tự phụ thuộc và padding vượt payload.
- Chỉ giữ tối đa 6 byte metadata của frame; bỏ qua payload không cần thiết,
  không giữ HPACK/body/header values, không cấp phát theo payload length.
- Lát cắt hiện tại dừng ở cuối HEADERS frame đầu tiên, ghi stream và END_HEADERS.
  first_headers_observed chỉ nói metadata frame đã thu, không khẳng định HPACK
  hợp lệ hoặc fingerprint đủ. CONTINUATION/HPACK/pseudo-header chưa xử lý.
- Danh sách PRIORITY rỗng chỉ có nghĩa không có PRIORITY frame trước HEADERS
  đầu tiên trong cửa sổ đã đọc; không kết luận client không bao giờ gửi PRIORITY.
  EOF/timeout/limit là incomplete; invalid frame được nhận diện là invalid.
  Các metadata đã quan sát trước lỗi có thể còn để chẩn đoán, không dùng tạo hash.
- Trần frame/byte đã có trong parser; idle timer thực tế và 128-slot admission
  vẫn cần owner khi tích hợp live. Không thay main.go trong lát cắt này.
- Kiểm chứng: mọi split/từng byte/EOF; Chrome metadata fixture 15663105 và
  HEADERS exclusive=1/dependency=0/weight=256; standalone priorities khác với
  HEADERS priority; reserved bits, padding, missing metadata, malformed frames,
  timeout và biên 32 frame/64 KiB. Go-client TLS proxy H1/H2, vet/full tests/race PASS.
- Nguồn: RFC 9113 §6.2/6.9 và RFC 7540 §6.2/6.3 cho legacy priority fields.

### Vị trí observer — phương án cần kiểm chứng
TLS giải mã → observer đọc bản sao có giới hạn → net/http xử lý H2 → proxy.

Observer chỉ đọc dữ liệu client gửi vào; phải chuyển nguyên byte và lỗi đọc
cho net/http. Chỉ kích hoạt khi TLS đã thương lượng ALPN `h2`.
HTTP/1.1 đi qua đường xử lý hiện tại.

Một kết nối chỉ giữ dữ liệu cần thiết để hoàn thành fingerprint đầu tiên.
Hết thời gian, vượt giới hạn hoặc lỗi giải mã thì ghi trạng thái incomplete
và ngừng quan sát; request vẫn được net/http xử lý theo lỗi thực tế.

Cần kiểm chứng trước khi chọn cách bọc kết nối:
- Go vẫn nhận ra kết nối TLS và tự bật HTTP/2.
- Byte bị chia giữa nhiều lần Read vẫn được ghép đúng.
- Không đọc trước làm treo request hoặc thay đổi timeout.
- Không lưu toàn bộ body hay header value.

### M1-03b — thử điểm bọc TLS (đã kiểm chứng 30/10/2026)
- Test-only: gateway/observer_conn_test.go, chưa tích hợp vào main.go.
- Trên Go 1.27.3, kiểu bọc nhúng *tls.Conn giữ HandshakeContext và
  ConnectionState. Read gọi tls.Conn.Read rồi trả nguyên n/err cho net/http.
- Server.Serve với TLSConfig.NextProtos có h2/http/1.1 phục vụ được cả hai
  giao thức qua proxy tới upstream loopback thử nghiệm.
- Hai GET /health cho mỗi giao thức trả 200 và body đúng; H2 ALPN=h2,
  observer nhận đúng 24 byte client preface. H1 không kích hoạt observer.
- Chỉ giữ prefix cố định 24 byte trong test; chưa parser frame, chưa cơ chế
  timeout/capacity/cleanup của observer thực tế, chưa Akamai fingerprint.
- gofmt, go vet và toàn bộ Go tests PASS. Đây là Go-client integration test,
  chưa chứng minh Chrome capture hoặc byte-fragment/error handling đầy đủ.
- Cách nhận diện kiểu bọc phụ thuộc Go 1.27.3 đã kiểm tra; cần chạy lại test
  khi nâng Go, không mặc định mọi phiên bản có cùng hành vi.

## M1-04 — request telemetry và health (implemented locally)

Chốt contract M1-04a, triển khai/kiểm chứng M1-04b ngày30/10/2026. Schema/HTTP behavior/acceptance canonical nằm tại
[API_CONTRACT.md — Gateway M1-04](API_CONTRACT.md#gateway-m1-04--contract-v1-implemented-locally).
Phần này ghi mục đích/cách đo; không phải evidence runtime hay bảng12features hoàn chỉnh.

### Workflow và nguồn event
- Gateway nhận HTTP request sau TLS → tạo request ID + lấy connection context →
  local health hoặc proxy → ghi một JSON completion event sau return/abort/panic.
- `/gateway/health` GET/HEAD kiểm Gateway liveness, không gọi backend; `/health`
  vẫn đi tới backend. Cả local health405 cũng thuộc route_kind=gateway_local.
- `request_id` do Gateway tạo; client không tự chọn request ID đáng tin cậy.
  `connection_id` là ID listener/H2 hiện có, không phải IP hoặc user identity.
- `client_ip` lấy socket RemoteAddr, không source port; unmap IPv4-mapped IPv6.
  Parse lỗi: null/unavailable, không gán tất cả về127.0.0.1. Không tin forwarded
  headers; outbound XFF phải được dựng lại từ peer thật, không nối spoofed list.
  NAT/shared IP chưa được giải quyết bằng mô hình client identity này.

### Định nghĩa phép đo
- `started_at`: wall-clock UTC tại handler entry; `completed_at`: UTC khi chốt
  completion event, trước encode/write log. RFC3339Nano, timestamps không lấy từ client.
- `latency_ms = time.Since(start).Seconds()*1000`: monotonic duration của handler,
  bao gồm upstream wait/body copy, không bao gồm TLS setup hoặc thời gian ghi log
  sau khi đã chốt event. Giá trị finite >=0, đơn vị ms, có thể có phần thập phân.
- `response_bytes`: tổng n ghi body thành công, không cộng byte header và không
  dùng len(buffer) khi partial write. Status final chưa commit: null, không tự gán200.
- `upstream_attempted`: transport RoundTrip đã được gọi; không đồng nghĩa backend
  nhận request, HTTP success hay workload được admitted. `upstream_status` và
  `status_code` phân biệt response backend với response Gateway sinh ra.
- `route` chỉ là tập template cố định trong API contract; không log raw URL/query,
  body, headers, synthetic identity hoặc arbitrary error/panic text.

### Ranh giới với ML/window/scaling
- M1-04 chỉ hoàn tất per-request telemetry/health. Không tính hay xuất mock12features,
  model input, policy decision, Prometheus labels, dataset ground truth hoặc replicas.
- Completion event đến sau request start; không đếm số event nhận trong cửa sổ để
  suy ra arrival RPS. Collector sau này phải ghi nhận arrival/admission tại đúng thời
  điểm và xử lý pending/late/canceled requests trước khi chốt công thức5s window.
- Health local không thuộc workload/admitted RPS; lỗi backend, local rejection và
  traffic thực sự forwarded cần thống kê riêng. Bộ đếm/fail-safe đó thuộc contract
  window/policy sau, không được suy luận từ upstream_attempted ở bước này.
- JA4/H2 messages hiện không có đầy đủ correlation/missing schema cho mọi request;
  phần join TLS fingerprint vào request/window sẽ cần đặc tả trước thu dataset.

### Verification dự kiến cho M1-04b
- Local health hoạt động khi backend down; forwarded health lỗi đúng502.
- H1/H2/reused connection/concurrent requests, ID generation/propagation/correlation,
  spoofed headers/IP parsing và bounded route fields có regression tests.
- Upstream domain errors vs transport errors, timeout/cancel/partial writes/abort/
  panic được log đúng1event, status/bytes thật, không rò body/query/headers/secrets.
- Không tạo client map/queue vô hạn; metadata chỉ giữ trong lifecycle request.
  Console output synchronous có thể block; chưa claim benchmark hay durable delivery.
- M1-04b gofmt/vet/full tests/race/build và controlled compiled smoke PASS,
  evidence trong API_CONTRACT.md/PROGRESS.md. M1-04a trước đó chỉ review docs.
  User Gateway vẫn cần restart để nạp code; window12features chưa triển khai.

## Frozen-model fresh-capture test — 2026-11-24

`node scripts/test-model.cjs --model=PATH [--seconds=10..60] [--seed=N]`
reuses the existing owned Live lifecycle with one independent Gateway group,
test DB, localhost-only bounded3–4clients/max20actions/s and four v5 scenarios.
Optional `--python=PATH` selects a Python environment with training requirements.
Collector mode remains unchanged for normal dataset batches. Holdout generator
shares the exclusive generator lock but writes under model-holdouts/traffic,
outside the training collector's scan. Stop requests honor the owned holdout
directory. No existing data or model is overwritten.

Predict occurs at each phase end, not realtime: replay full5second windows
with frozen saved Markov reference and observed calibrated fingerprint profiles.
Staged feature replay manifest contains no scenario labels. Python predicts
from exactly12finite ordered numeric features; only then joins window labels
for evaluation. Reject previously used train/validation/test Gateway groups,
changed schema/reference hashes and incomplete/invalid windows. No resampling,
model fit, Markov fit or threshold recalibration. Snapshot hashes of model/schema/
reference/metadata before/after. Report four-class confusion/MacroF1/legitimate
windowFPR separately from client blocking; no mitigation is implemented here.

This establishes fresh captures with familiar generator families only. It does
not establish unseen-workload robustness, attack saturation or detection delay
during an active phase. Cleanup must be confirmed before reporting completion.
## Giao thức dataset v6

V6 sử dụng lại 12 feature và sự kiện Gateway v2. Catalogue `dacn2-dataset.v6`
ghi các phiên đã đóng, partition chỉ định trước, nhóm Gateway và mã thiết bị/mạng
đã ẩn danh. Ground truth là JSONL riêng theo request ID, với `client_id`,
`ground_truth` (`legitimate` hoặc `attack`) và `source` (`human_observed`,
`scripted_legitimate` hoặc `authorized_capture`). Vai trò đến từ hồ sơ thu thập,
độc lập với URL, JA4, HTTP/2 và nhịp truy cập.

Phiên hợp lệ khai báo `baseline` hoặc `crowd`. Crowd cần baseline cùng nhóm
và cùng thiết bị/mạng, có RPS hợp lệ cao hơn baseline và ít nhất hai client theo
ground truth trong cửa sổ. Cửa sổ có cả hai vai trò là Mixed, kể cả khi tỷ lệ
thiểu số thấp. Cửa sổ trong capture đối chứng một vai trò tấn công có nhãn Pure.
Thiếu ghép request hoặc bằng chứng crowd thì giữ trạng thái không nhãn. Kiểm tra
coverage dựa trên telemetry thật, cho phép nhiều client dùng chung một IP.
Markov chỉ học từ phiên baseline train có ground truth hợp lệ đầy đủ. Các cửa
sổ thiếu feature được giữ trong CSV kiểm toán cùng lý do và mẫu số coverage.

## Demo model input contract — 2026-12-16

`models/dacn2-v8-12f` takes, in this order: `r_no_grease`, `h_query`, `r_ip`, `l_markov`, `t_up`,
`client_min_rest`, `client_min_gap_cv`, `client_min_unique_query_per_query`, `client_min_repeat_route`,
`client_max_pause_fraction`, `client_max_unique_query_per_request`, `client_max_repeat_route`.
Chosen from the thirty measured values; it is not the report's original twelve. Capture still records
all thirty, and the firewall uses its own per-client measures. `scripts/select-features.py` builds the
training directory.
