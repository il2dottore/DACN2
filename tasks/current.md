2026-12-16 (latest): models/dacn2-v8-12f is the official model (user decision), merged into local `main`, not pushed.

2026-12-16: demo model is models/dacn2-v8-12f (12 selected features, branch `feature/model-12f`), by user decision although it
missed the preset legitimate FPR limit (2.78% vs 2%; v6-client 2.08% on the same captures). See docs/PROGRESS.md.

2026-12-15 dacn2-client: chạy trọn 4 kịch bản (seed 21, 60 giây) bằng `start-lan.sh cli all` với IP thật 192.168.145.28-127; Gateway nghe thêm 192.168.145.10:18444 (`--lan-ip`).
Người 0 client bị từ chối, bot Mixed 2/2 và DDoS 3/3 bị chặn, 0 request lỗi, phiên tự dọn. Một lượt mỗi kịch bản. Còn mở: chạy bằng GUI từ Windows qua hai tunnel, đo model với nhiều seed trên IP thật. See docs/PROGRESS.md.

# Current milestone

2026-12-13: merged into local `main` (not pushed); run/demo guide is USAGE.md. Open: Chrome `Failed to fetch` a few seconds after a scale-up
can end a demo phase early (rerun it).

2026-12-13 traffic-app: GUI on the Windows host drives the lab through an SSH tunnel and relay. Tunnel and calibration work from Windows.
L7 DDoS measured from Windows; GUI fixed at 3-4 addresses and no RAM check, by user request. Open: full Normal/Flash/Mixed runs from Windows. See docs/PROGRESS.md.

2026-12-13 cross-client evidence (`--crowd-evidence`, off by default): 50-100 address basic bots now 202/225 caught, 0 human requests refused;
journey_bot still 0/52. One connection failure near a scale-up missed the "no failed request" criterion. Decided by the user: keep it off by default and
enable it only for distributed-attack demos. Rollback: .local-backups/global-evidence/rollback.sh. See docs/PROGRESS.md.

2026-12-13 distributed test: the same rate over 50-100 addresses evades both v6-client (Normal 13/13) and the firewall (0 bots
caught). Open decision for the user: report it as a limitation, or add cross-client evidence. See docs/PROGRESS.md.

2026-12-13 latest: autoscaling, per-client firewall and Grafana run on K3s around v6-client
(`scripts/defense-lab.sh`). Four scored demos: 0/4071 human requests refused, 17/20 bot clients caught, one
browse_bot in Mixed missed completely. C=3 req/s per Pod is a demo budget (one Pod measured ~570 req/s at p95 1.5 ms).
Open: NAT-shared clients, controller auto-restart, real users. See docs/PROGRESS.md.

2026-12-12 latest: user decided to keep models/dacn2-v6-client and stop model experiments and testing.
Per-client stack code and sparse/blind2/blind3 profiles were removed from the repo (archived in
.local-backups/client-first). Entries below are historical.

2026-12-12: per-client scoring, 15 fresh holdout sessions (7600xx). Primary "client rule" failed
preset limits (standard FPR 4/48). Secondary "stack" met all four: 90.4% vs 82.4% acc, Mixed recall
163/180 vs 117/180, FPR 1/360. Confirmation (7700xx, 8 sessions): 98.7% vs 95.3% acc, Mixed 92/96 vs
80/96, FPR 0/190, but the paired CI lower bound was 0, not >0, so the preset rule was missed. Demo stays
models/dacn2-v6-client; the user decides on adopting stack (code in .local-backups/client-first/integration). Open: unseen human-like bots. See docs/PROGRESS.md.

2026-12-12: retraining with 30 one-bot Mixed sessions was REJECTED by preset criteria (hard FPR
6.9%, hard accuracy -4.2 points); models/dacn2-v6-client stays. Over 34 lab sessions v6-client is 91.6%
acc, Mixed alarm recall 304/408, FPR 8/814. Open: one journey_bot among people still looks like
Flash_Crowd; next candidate is scoring each client before the window. See docs/PROGRESS.md.

2026-12-12: demo model is models/dacn2-v6-client (12 + 18 client features, v5+hard
corpus). 19 lab sessions: 90.9% acc; hard 91.1% acc/91.1% recall/0.5% FPR;
unseen browse_bot recall 65%. Open: Mixed recall (59/228 windows called Flash_Crowd), more human Normal, new blind family before any
further model selection. See docs/PROGRESS.md. Entries below are historical.

Scope decision (user, 2026-12-12): original course-registration site only, v6-client stays the demo
model. The multi-site experiment did not meet its preset limit; its model and code were deleted.

2026-12-12: models/dacn2-xgboost3 integrated with test-model.cjs but NOT accepted.
Trained on the synthetic v6 fixture; fresh captures give 25.9% accuracy over 143
windows and 0/72 attack windows detected. Next: collect a real ready:true corpus,
retrain, then evaluate on new seeds. See docs/PROGRESS.md.
Update same day: use models/dacn2-v5-caf5858c (historical real corpus): 143/143 on the
same captures, but only for the familiar generator. Open: harder/unseen attack families
and more human Normal captures before any effectiveness claim.
Baseline recorded: unseen poll/cache_bust/crawl recall >=99.9%, but l_markov alone gives
99.95%, so the benchmark is too easy. Next: journey-following bots and off-journey humans.

M2–M3 dataset v6: offline capture importer and Colab holdout/ablation/TreeSHAP
implemented and fixture-tested. Next evidence is capture from actual participants
and a device/network cohort reserved for blind evaluation. Record coverage and
per-class errors before selecting any candidate feature beyond the original 12.

2026-11-24 frozen-model fresh capture: test-model.cjs runs bounded4phases on
test DB, archives holdout traffic separately and predicts12features with saved
XGBoost+Markov. No fit/refit; original training/validation/test groups refused.
Actual seed700100/30s:24eligible windows,accuracy87.50%,macroF1 87.34%,
legitimate-windowFPR1/12=8.33%. Normal6/6,Pure6/6,Flash5/6,Mixed4/6.
Flash1 falsely Mixed; Mixed2 predicted Pure. All12attack-bearing windows flagged
as Pure/Mixed, but only one new group/familiarv5family, not generalization proof.
SHA model/schema/reference/metadata unchanged; cleanup confirmed. Phase-end
evaluation, not realtime or automatic blocking. See PROGRESS for evidence.

2026-11-23 report: report-xgboost.py renders4panel PNG/SVG from saved model,
verified source hashes/test confusion matrix/validation replay. Train curve
reconstructed from saved model prefixes; no refit. First model figure604test/
6groups generated and visually checked, with lab/shortcut caveat. Model quality
on fresh independently designed workloads remains open.

2026-11-23 first offline XGBoost: large seed10000 batch completed; prepared
corpus3718windows/34Gateway groups, ready:true. Added bounded2CPU training,
strict schema/group/Markov checks, validation-only early stopping, saved model,
metrics and predictions. Tests prove changed test labels cannot alter saved
model and reloading reproduces predictions. First frozen run2638train/476val/
604test scores100% on test; depth3 tree also100%, using l_markov and s_mux.
No split overlap or duplicate vectors found. Shortcut/unseen-workload evidence
remains unresolved; no production/DDoS effectiveness claim. See PROGRESS.

2026-11-23 interrupted-process recovery: source capture shows Chrome requests
failed after user reported Task Manager closure. Separate5002 generator died
without final logging and left a dead lock. Controller now records exit cause
and archives only its own confirmed-dead child lock, preserving raw data and
protecting live/foreign owners. 51 Node tests PASS; exact full5002 retry completed
all12runs/1809requests/3Gateway groups, zero unjoined requests and confirmed
cleanup. Corpus119eligible windows/9groups; ready:false only for volume minima.

2026-11-23 source-backed revision v5: reviewed pinned FRADE/QuickPizza-k6/AWS
detector source, documented fit/gaps in ARCHITECTURE, added paired environment
controls and counterbalanced Node role, explicit dropped-dispatch counters and
RF/behavior-only/transport-only/per-group audit metrics. Source-backed here
means tested local changes, not imported upstream detection results. 50Node/
3Python tests pass; final v5 smoke8runs/886requests/2groups confirms paired
environment, both Node roles and cleanup. Audit adds validation-frozen binary
alarm with FPR and recall separate from four-class metrics. Full-corpus model
and blind-workload validation remain open; no1%FPR or deployment claim.

2026-11-23 root correction implemented: v3 erased behavioral distinctions and
labelled scenario intent even when workloads overlapped. v4 adds stateful
registration journeys, baseline/crowd demand and inter-journey dwell, three
explicit bot behaviors, behavior-ground-truth validation and minimum mixed-role
support. New preparation excludes obsolete v2/v3 generator captures without
deleting them. 49 Node tests and2 Python tests PASS. Seven real Gateway groups,
28scenario runs,3879requests,95eligible windows,all surge checks pass and fixtures
cleaned. Fixed-model diagnostic has63train/16validation/16test rows; both models
test100%, RF validation75%/legitimate FPR50%, so model quality is unresolved.
No XGBoost retraining or production acceptance. See latest docs/PROGRESS.md.

Generator shortcut correction (2026-11-20): supplied3567-row ZIP audited;
depth3 tree independently reproduces100% holdout scores. X/y and Gateway group
separation pass, but per-class client count/pacing/UA workflows are stereotyped.
Generator v3 varies real bounded traffic profiles with overlap; batch order is
shuffled. Preparation adds distribution/duplicate/constant/provenance diagnostics;
audit-training.py examines a prepared directory or ZIP. 45Node/2Python tests PASS.
Original notebook is missing. Fresh corpus and independent holdout evaluation
remain required before interpreting model quality. Old ready:true is a corpus
coverage gate, not proof against shortcuts. See docs/PROGRESS.md and README.

Training contract v2 (2026-11-08): telemetry/formulas, Chrome+Node source-IP
diversity, four-class request ground truth, independent-group splitting,
train-only Markov fitting and quality-gated CSV export implemented and tested.
42 Node tests, Go tests/vet/Linux race, dashboard lint/build and six UI tests
PASS. Successful local pilots currently provide five groups and 34 eligible
windows with all 12 varying features. Dataset remains ready:false until at least
25 independent groups and 2400 eligible windows pass the documented checks.
No model trained; target-rate/generalization validation and protection/scaling
integration remain open. README contains bounded smoke/full collection commands.
See the latest v2 checkpoint in docs/PROGRESS.md; earlier entries are historical.

Windows startup fix (2026-11-08): team-live.ps1 sends its port-check JavaScript
on stdin instead of a Windows PowerShell native `node -e` argument. Regression
reproduced the SyntaxError before the fix and passes for free/busy loopback
ports afterward; prerequisites check PASS. See docs/PROGRESS.md.

M2-03…05 generator pilot (2026-11-06): implemented four bounded Chrome scenarios
in scripts/generate-traffic.cjs. Fixed loopback18444, active dacn2_test and explicit
--traffic-lab required. At most4clients/20actionspersecond/300seconds, fixed
dispatch interval/no backlog, Ctrl+C or stop.request and browser cleanup.
Each run saves separate request ground truth, manifest and attributed12featureCSV.
Incomplete request joins clear labels; split_group_id groups shared Gateway state.
Actual10s pilots PASS: Normal9requests,Flash41,DDoS77,Mixed77;0errors/0unjoined,
3CSVrows each including partialfinal. Mixed19legitimate/58attack. Stop test
interrupted at15requests,0unjoined. Source1793932379439cleanup:true,locksabsent.
30Node tests and Go tests/vet/race/build PASS; syntax/diff checks PASS.
Evidence in .local-backups/traffic/traffic-*/; see README commands.
M2-06 bulk diverse-session collection remains pending: these are low-load,
single-host/API-only scenario-intent pilots. No saturation, trained-model,
query/static variation or realistic distributed IP claim. Do not call dataset complete.

M2-01/M2-02 bounded lab v1 acceptance (2026-11-06): PASS in documented scope.
User GUI session1793931659689 proves Chrome201/409/H2 and all12numeric outputs
where eligible (Markov fixture). Closed39rows,cleanup:true,no collectorError,
0duplicates/late/malformed,session.lock absent. Agent replay exactly matches
a64040776ee3f92cdfebe84393ccdcc809cd77e87823fd596dc93f2d97131663.
Real child SIGKILL recovery PASS: .local-backups/m2/crash-1793931943854/
recovery-result.json; recovers2events,detects1damagedtail,repeatCSVhashidentical.
Acceptance supersedes pending secondGUI/crash notes below. Current deliverable
is bounded collector with narrow Chromium reference coverage and nullable Markov
until a train-only artifact is provided. M2-03 onward bulk collection and actual
model training remain user's next work; no dataset/model readiness claim.

Latest M2 (2026-11-06): GUI Chrome201/409/H2 session1793930731964 PASS,
cleanup:true/67CSVrows. Second1793931318740 starts/stops with profile+Markov fixture
snapshots,cleanup:true/11rows; Computer Use blocks further UI due URL-confidence.
Lab feature-lab-1793931296098 reconciles10H2clientstreamIDs/10Gatewayrequests,
12requests/2peerIPs/query/static/upstream PASS.8feature+5adapter tests and
Go tests/vet/race/build PASS. UA-family/reference matching and numeric GREASE
implemented; unknown fingerprints remain unavailable. Test-mode per-session cert
works around expired native configured certificate. All own sessions stopped.
M2 remains IN_PROGRESS: finish secondGUI/reference proof and hard-kill recovery.

M2 implementation checkpoint (2026-11-06): IN_PROGRESS. Added bounded pilot
feature-window collector/replay and automatic CSV snapshots every5s in native/team
Live runner, with raw JSONL/manifest and stop-time reconciliation. Added Gateway
GREASE(ciphers/extensions), query presence/static suffix and upstream headers timing.
23 Node regressions PASS; Go tests/vet/build PASS (3.359s full tests); runner syntax
and diff checks PASS. Four new tests cover hand calculations/nulls/Markov/cross-window
IAT and replay/dedup/boundaries/damaged line/hash equality. No browser/DB/traffic run.
Still pending m_cross UA/reference, complete GREASE scope, true stream reconciliation,
two actual Live sessions, crash proof and final feature evidence matrix. Limits
100k events/1h are pilot bounds. M2-01/M2-02 are not complete. See FEATURE_SPEC.

## Kế hoạch thu dữ liệu M2 (06/11/2026)

Trạng thái: đã lập kế hoạch. Collector, dữ liệu pilot và dataset huấn luyện còn chờ triển khai. Các lựa chọn dưới đây là đề xuất để kiểm chứng ở M2-01.

1. **M2-01 — chốt hợp đồng đo.** Trong `docs/FEATURE_SPEC.md` ghi đơn vị, đối tượng đếm, tử/mẫu số, event/trường nguồn, miền giá trị, độ bao phủ, lý do thiếu và ví dụ tính tay cho từng feature. Dùng cửa sổ UTC 5 giây không chồng lấn theo `started_at`, loại probe/health và CORS preflight, giữ request workload lỗi. Chốt thời hạn chờ event hoàn tất, xử lý event trùng/trễ/mất và kết nối mở từ cửa sổ trước. Ghi thay đổi schema có version trong `docs/API_CONTRACT.md`. IP lấy từ TCP peer. Nối TLS/H2 với request bằng phiên Gateway + connection ID. Với chuỗi hành vi, thử nhóm theo kết nối và đo mức phân mảnh khi browser mở nhiều kết nối trước khi chốt khóa nhóm.
   - Một dòng đại diện toàn bộ traffic Gateway trong một cửa sổ của một lần chạy lab (`session_id`). Nhãn tùy chọn `window_label` thuộc Normal, Flash_Crowd, Pure_L7_DDoS, Mixed_Traffic. Phiên Live thông thường để trống nhãn. Ground truth bot/hợp lệ theo client hoặc request nằm riêng phía generator.
   - Quy ước đề xuất để kiểm thử: lấy thời điểm mở phiên UTC làm T0, dùng [T0+5k, T0+5(k+1)) giây. Xuất cả cửa sổ rỗng trong thời gian quan sát, đánh dấu cửa sổ cuối thiếu thời lượng. Chốt giới hạn bộ nhớ và thời gian chờ event muộn trước khi viết collector.
2. **M2-02 — bổ sung tín hiệu và tự ghi CSV mỗi lần chạy Live.** Dùng chung collector cho dashboard-live và team-live. Làm theo từng nhóm dưới đây, mỗi nhóm có fixture và kết quả tính tay.
   - `r_ip, h_ip, h_uri`: đếm request theo IP và route template, tính request/IP và entropy log2. Kiểm tra hai IP xuất hiện đều cho entropy 1 bit.
   - `rho_ja4, r_no_grease, m_cross`: nối JA4 của kết nối phục vụ request với IP. Bổ sung cờ GREASE từ ClientHello trước bước lọc và phân loại họ UA tại Gateway. Phiên bản hóa bảng so khớp UA–TLS/H2, trả unknown cho mẫu chưa biết. Đếm GREASE theo kết nối quan sát đủ để tránh một kết nối nhiều request lấn át mẫu.
   - `s_mux`: đo stream H2 mang request trên mỗi kết nối H2 đang phục vụ trong cửa sổ. Đối soát nhiều request đồng thời trên một kết nối với capture độc lập trước khi dùng event handler làm đại diện cho stream. HTTP/1 ghi không áp dụng.
   - `h_query, r_static`: phân nhóm query an toàn tại nguồn (chốt nhóm không query, tên tham số cho phép và nhóm khác), tính entropy theo nhóm đã công bố. Gắn loại tài nguyên và đưa tài nguyên tĩnh của kịch bản qua Gateway. Kiểm tra với traffic có/không query và có cả API lẫn tài nguyên tĩnh. Không lưu giá trị query thô.
   - `iat, l_markov`: giữ timestamp bắt đầu và thứ tự route trong từng chuỗi. Tính khoảng cách giữa request liên tiếp. Giữ lại chuyển tiếp route để tính log-xác suất Markov sau khi chia phiên. Fit bảng tham chiếu trên các phiên Normal thuộc train, dùng cùng bảng cho holdout/inference. Chốt smoothing, trọng số, thứ tự khi đồng thời và quy tắc qua biên cửa sổ.
   - `t_up`: thêm timer đơn điệu tại transport từ lúc bắt đầu RoundTrip tới khi nhận response headers, tính trung bình ms trên lượt có phản hồi. Công bố ranh giới đo gồm cả đường truyền đến upstream. Timeout không sinh latency bằng 0.
3. **Pilot có đối soát.** Trong lab được phép, chạy phiên nhỏ có nhiều IP peer thực sự phân biệt được, browser HTTP/2, client HTTP/1, kết nối tái sử dụng, đọc/ghi, query và tài nguyên tĩnh. Nếu tất cả chung loopback, sửa topology trước khi thu đại trà. Xuất raw event có giới hạn, manifest phiên và bảng cửa sổ. Kiểm tra biên 5 giây, duplicate, thiếu TLS/H2, cửa sổ rỗng, probe và request lỗi. Mỗi feature phải có ít nhất một ví dụ đo được đối chiếu đúng và ca thiếu phù hợp. Với Markov dùng bảng cố định dành riêng cho fixture. Báo cáo coverage theo feature/giao thức. Phân biệt null + lý do với số 0 thực đo.
4. **M2-03…06 — thu bốn lớp.** Mỗi phiên ghi session_id, seed, phiên bản, cấu hình, topology, khoảng thời gian và kịch bản. Chạy Normal, Flash Crowd, Pure L7 DDoS, Mixed ở nhiều phiên độc lập, thay đổi cường độ, số client và lịch thao tác. Có phiên Flash và DDoS gần nhau về RPS. Tránh gắn riêng một tool với một nhãn. Mục tiêu tham chiếu khoảng 25 phiên, 2.400–3.600 cửa sổ. Đặt trần RPS/concurrency/thời lượng/tài nguyên, điều kiện dừng và kiểm tra cleanup trước mỗi lần chạy. Ghi nhãn cửa sổ riêng với ground truth client/request phía generator. Đánh dấu cửa sổ chuyển pha mơ hồ.
5. **M2-07 — nghiệm thu dataset.** Chia train/validation/holdout bằng session_id trước mọi bước học từ dữ liệu. Tạo đủ 12 cột theo thứ tự cố định, ghép nhãn và giữ metadata/ground truth ngoài đầu vào model. Lưu manifest split, version feature, artifact Markov và hướng dẫn tái tạo. Kiểm tra phiên không chồng giữa các tập, số cửa sổ theo lớp, phân bố/coverage từng feature theo lớp và đối soát ngược về raw log. Nếu một feature thiếu toàn bộ hoặc chỉ xuất hiện ở một lớp do cách tạo tải, sửa nguồn và thu lại phiên bị ảnh hưởng.

**Tiêu chí bàn giao M2-01 và M2-02**

- Mỗi phiên có thư mục riêng chứa `windows.csv` (12 cột feature theo thứ tự cố định, nhãn tùy chọn, metadata và khóa truy vết), `events.jsonl` (event nguồn giới hạn trường) và `manifest.json` (phiên bản schema/công thức, thống kê và trạng thái kết thúc). Thiếu bảng Markov thì để trống l_markov với lý do, lưu chuyển tiếp đủ để tính lại bằng bảng có version sau khi chia phiên.
- Ghi dần cửa sổ ra đĩa. Đối soát cuối phiên theo started_at từ log nguồn, khử trùng theo khóa event, thay file kết quả sau khi bản tính lại hoàn tất. Test replay cùng log cho cùng số dòng và giá trị, event tới sau khi ghi CSV, dừng đột ngột, phát hiện dòng ghi dở và phục hồi từ phần log còn nguyên.
- Đo coverage theo đúng mẫu số: kết nối TLS đủ điều kiện với GREASE, request đánh giá được với UA, lượt upstream nhận headers với t_up (kể cả 409). Tách timeout và lỗi kết nối. Test nhiều request trên ít kết nối, cả H2 tuần tự và đồng thời: s_mux đo số stream/kết nối. Với iat ghi rõ trọng số từng khoảng và cửa sổ nhận khoảng qua biên.
- Bàn giao bảng 12 dòng ghi công thức, đơn vị, nguồn, lý do thiếu, test, kết quả kỳ vọng/thực tế và mức bằng chứng (fixture hoặc lab). Chạy hai phiên nhỏ để xác minh file riêng từng phiên, lệnh Live thông thường và khả năng truy về event. Báo rõ các ca chưa kiểm chứng.

Phạm vi giao cho trợ lý là M2-01, M2-02 và kiểm chứng nhỏ. Các mục 4–5 là lộ trình tiếp theo cho người dùng tự thu dữ liệu quy mô lớn và chuẩn bị train. Bước triển khai đầu tiên sau lượt lập kế hoạch là viết hợp đồng cửa sổ và fixture cho `r_ip, h_ip, h_uri`.

TEAM-LIVE prerequisite follow-up (2026-11-05): user requests complete setup
notes after recipient hit missing Go. README now enumerates all Windows tools,
versions/PATH, Chrome install location, Docker/WSL2/Linux/Compose, network/ports.
team-live aggregates prerequisite errors before installation/startup and adds
-CheckOnly. PowerShell mocked missing-tools/wrong-version/success checks and
AST syntax/diff checks PASS. No actual installs/containers/DB actions; recipient
end-to-end rehearsal still pending. Local changes not committed/pushed here.

TEAM-LIVE portability prepared (2026-11-05). Phase: M1 handoff maintenance;
task: fix new-checkout Live startup failures (dependencies/env/DB/certificate).
Acceptance: explicit team DB15433 mode without backend/.env; native DB5432
unchanged; local env/cert generation; direct browser H2 preserved; no data reset.
Added scripts/team-live.ps1 and --team-db config with 5 regression tests.
13 config/data/adapter tests PASS; Node/PowerShell syntax and diff whitespace PASS.
No service startup/DB writes/clean-clone rehearsal. Real team-mode browser
registration, restart persistence and cleanup verification remain pending;
no complete handoff release claim. Changes local only, not committed/pushed.
Next: publish reviewed source when requested, then recipient runs wrapper and
records actual Live201/409/fingerprint/persistence/stop evidence. M2 unchanged.

TEAM-HANDOFF source package prepared (2026-11-01), user asked to stop excessive
verification. Added Windows scripts/team.ps1 setup/start/stop/status/logs, local
certificate generator and .env.team.example. New checkouts generate their own
secrets/cert; existing .env.team without TLS override preserves old cert mounts.
No Docker/test/smoke/rehearsal run. Source-only ZIP excludes secrets/dependencies/
builds/captures/backups. README explicitly records Docker dashboard preview-only,
Live integration pending; not a complete end-to-end release. No commit/push.


TEAM-UI01 user build/HTTP-health PASS: dashboard on5173, fourCompose services
running. Browser visual checks not yet recorded; Live adapter still missing.
Next TEAM-UI02 direct-browser API/telemetry integration, then portable cert/env
setup and clean-clone rehearsal. Not yet a complete team handoff package.


TEAM-GW02 user write/restart proof PASS:201→count1/seats59→409 (Docker dacn2).
TEAM-UI01 preview image/service prepared, USER BUILD PENDING. Container UI is
explicitly mock/unavailableLive, no adapter yet. Native command unchanged.
Next: user build/three-route check, then Compose Live integration and portable
team setup. No agent runtime/tests, commit or push in this slice.


TEAM-GW02 local user build/read-smoke PASS (2026-11-01):3containers running,
PostgreSQL/backend healthy; curl --cacert to18445 ownhealthok and5courses returned.
Compose dashboard/browserH2/write-persistence and clean-clone team setup still
pending. No agent runtime changes; see newest PROGRESS checkpoint.


TEAM-GW01 user test/vet PASS (2026-11-01): user transcript go test60s
ok dacn2/gateway3.419s, go vet exit with no diagnostic. TEAM-GW02 implemented,
USER BUILD/SMOKE PENDING: Gateway Dockerfile Go1.27.3 multi-stage/scratch/nonroot,
allowlist context excludes cert/key; Compose explicit mode backend:3000, host
loopback18445, existing cert/key read-only mounts with missing-path refusal.
No agent Docker build/start/tests. Native dashboard not connected to this stack;
per-machine certificate provisioning and team dashboard packaging remain pending.


TEAM-GW01 IMPLEMENTED / USER VERIFICATION PENDING (2026-11-01): user asks agent
 to edit config; user will run tests. Gateway DACN2_NETWORK_MODE=compose-team
 adds exact listener0.0.0.0:8443 and HTTPbackend:3000 origin exceptions; native
 loopback/defaults preserved, unknown modes refused. Added boundary tests and
 corrected existing test getenv stub to return empty for unknown keys. gofmt and
 diff whitespace check performed; Go tests/vet/build NOT_RUN in this slice.
 No services/DB/Compose/cert changes or commit/push. Next user runs Go tests,
 then Gateway image/Compose/certificate wiring (not implemented yet).


CLEAN-02 COMPLETE (2026-11-01): maintenance/folder cleanup. Entrypoints unchanged;
shared scripts→scripts/lib, tests→scripts/tests. Removed unreachable mock branches.
1765files/726.15MiB disposable artifacts removed;558 retained evidence hashes PASS.
Manifest .local-backups/cleanup-20261101/result.json. README explains folders/files.
Checks: build/typecheck/lint/6RTL/14Node/4staticChrome/1liveChrome PASS; QA
1793533492197 cleanup:true. No DBmainwrites/cluster/load/commit/push; M2 deferred.


UI-03c COMPLETE (2026-11-01) — user-authorized steps1–2 only. Default dashboard
runner uses persistent dacn2 canonical courses; no business cleanup at shutdown.
QA explicitly --test-db, live write tests refuse mainDB. Fingerprint explorer
shows validated4JA4/rawH2/request joins plus searchable12feature explanations,
provisional units/sources/missing reasons. All12 aggregate values unavailable;
no collector/formula finalization/dataset/CSV. M2 remains NOT_STARTED.
Evidence: frontend build/typecheck/lint+6RTL PASS;5adapter+3lifecycle tests PASS;
4static Chrome PASS; clean directChromeH2 testDB write/metadata/feature/axe/
responsive PASS, session1793531833818 cleanup:true. Main read-only2start/stop
stablecourses/seats/hashPASS: .local-backups/ui03c/main-readonly-1793531917813/.
Real API201→persistentcleanup→restart count1/duplicate409 PASS using ONLY testDB:
.local-backups/ui03c/retention-testdb-1793531993898/; cleanup:true/hashunchanged.
No automated mainDB writes. All verification sessions stopped; user self-runs
node scripts/dashboard-live.cjs. No reset command, no commit/push. UI-02/K3sUI,
hostedCI and academicacceptance pending. Earlier UI-03b checkpoints below historical.

Updated: 2026-11-01 (Asia/Bangkok).
Stop checkpoint (user request, 2026-10-31): UI-03b manual user demo PASS: registration201/request21110074ce07868d4cf1f0e0ef2330f7-18, connection3/HTTP2.0 correlated with JA4 and H2/Akamai in journal/fingerprint UI. Real writes use per-session fixtures in dacn2_test; graceful cleanup removes owned fixtures/registrations, so DEMO001 can register against new course IDs next run. Persistent demo registration storage and training-data collection are not implemented. No session.lock found at checkpoint; host listeners not inspected. Docs-only update, no new tests/runtime/code changes or stage/commit/push. Stop here; next implementation task requires user scope choice. UI-02/K3s UI integration/M2 remain pending.
Current objective: UI-03b direct Chrome→HTTPS Gateway COMPLETE. Actual HTTP/2 registration and correlated JA4/H2/request proven; native test DB session only. All QA sessions stopped/cleaned for user to self-run. UI-02 animations and K3s UI integration remain pending; M2 not started.
M1-RAM01: user-authorized active lab startup reserve lowered 5→3 GiB in backend-lab (integration/benchmark inherit it). Runtime emergency stop <1 GiB and quotas unchanged; lower-RAM runtime not yet verified. Historical measurements remain unchanged.
Cleanup checkpoint 2026-10-31: CLEAN-01 removed only disposable local artifacts (62,519 files / 997.66 MiB); source, active dependencies, secrets/config, DB backups and M1 evidence/runtime prerequisites retained. Manifest: .local-backups/cleanup-20261031/result.json. M1 status unchanged; M2 not started.
Phase: M1 COMPLETE in controlled local lab scope; M2 not started. Hosted M0 CI evidence and academic acceptance remain pending.
Task type: M1-FIX01 complete and user-run M1 integration PASS confirmed (2026-10-30). Evidence .local-backups/m105h/1793369445009/result.json:83.996s,19HTTP1+1H2=20events, registration/races/recovery/cleanup PASS, demo/test hashes unchanged, backend restored dacn2/replicas1 and cluster stopped. This turn only read evidence/update checkpoint; no code/runtime/tests rerun. Earlier RAM-refused manual attempts are historical.
Stop checkpoint: UI-03b QA stopped, user self-runs node scripts/dashboard-live.cjs; automatically opens dedicated pinned Chrome lab window. Own Gateway18444/backend13001/Vite5173 and test fixtures; stop command cleans. Evidence .local-backups/ui-live/1793443487111/direct-proof.json and GUI1793443711377/result.json cleanup:true. Gateway opt-in boundary/TLS event/protocol changed with explicit user authorization; Backend/AI/env untouched. Preserve local changes/no commit/push, no cluster/load actions.
Latest M1 closure (2026-10-30): Gateway→Pod→WindowsPG HTTPS/H2read/write-testDB/races/recovery PASS; latest .local-backups/m105h/1793367774888/result.json,20events exact19HTTP1+1H2. DNS coldstart EAI_AGAIN fixed by bounded initDNSwait,0restart assertions retained. Controlled benchmark .local-backups/m106/1793367470786/result.json/summary.csv/environment.json:400RPS offered bothtargets, four15s validations6000HTTP200each,0errors/shed; direct399.64–399.83/p953.29–3.37ms, Gateway399.97–399.99/p953.94–4.37ms. C_work319=floor(.8×minimumvalidationgoodput),20%headroomchoice, NOTmaximum; saturation not reached400cap. OnePod500m/192Mi/Node24.22.2/PG17.8/5courses/HTTP1keepalive, activewindow128.0s,total157.4s; peakgenerator83.61MiB, RAMsamples≥5.80GiB.15946Gatewayevents reconcile dispatches/200. BackendnofixESLint/build/8unit/9E2E and Gofmt/vet/fulltests/race/buildPASS. Script syntax/manifest serverdryrun/securityscope review/cleanup verified. No model/dataset/production/full5Podresource claim; no app/user data invitations or commit/push.
Latest M1-05f (2026-10-30): actual Pod DNS/TCP5432/SASL10 SCRAM-SHA-256/passwordlogin/read-only SELECT bothWindowsDB PASS. Cachedimage import initially failed missingindexblob; cachedamd64 export+archiveimport succeeded, no pull/versionchange. Podnonroot65534/readonly/dropcaps/noSAToken,64Mi/250m/300sdeadline; run28.299s. PodIP10.42.0.20; WindowsPG17.8 seesclient127.0.0.1/sslfalse/read_onlyon. Demo5courses/3registrations,test5/0 and rowhash before/after match. Password execstdinonly, noSecret/specenv/file/argv/output. OwnPodUID/label checked/deleted; clusterstopped/defaultconfigunchanged; initialRAM6.0527/final5.5933GiB. Evidence .local-backups/m105f/1793365214835-bc3ea7/result.json; helper probe.cjs in parent; ARCHITECTURE/DEPLOYMENT details. No HBA/firewall/app/env/DBwrites/Gatewaychange/tests/commit/push. BackendPod deployment/NodePort APIs still missing.
Latest M1-05e (2026-10-30): tool SHA256/version and image digest PASS. User closed apps inclVSCode; RAMgate≥5 preserved (earlyrefusal4.9358, retainedcreate6.3876GiB). k3d5.9.0/K3s1.35.9+k3s1/kubectl1.35.9; one server3GiBcap, zeroagents/noLB/Traefik/ServiceLB, standardtoolshelper. APIreadyzOK/nodeReady/system3PodsReady afterwarmup and stop/start; pressureFalse/OOMfalse/restarts0. Bindings127.0.0.1:16443→6443 and13000→30080; no backendservice. Retainedtrial+supplement143.532s; sampleRAMminimum5.6793GiB, final5.6848. Finalowncontainersstopped/defaultkubeconfigunchanged. Evidence .local-backups/m105e/1793364531571/result.json and1793364531571-resume-1793364615141/result.json; tools under .local-backups/tools, kubeconfigACLrestricted/ignored. Corrected directport suffix and helper's tools/APIkey assumptions; ownfailedcluster removed before successfulrerun. No app/DB/env changes/tests or commit/push. Procedure DEPLOYMENT.md.
Latest M1-05d (2026-10-30): user clarifies RAM consumed by other apps and will close them when needed; do not infer permanent hardware insufficiency or close apps. Snapshotfree2.83GiB/15.77, C20.75/D65.48GiBfree; Docker28.1.1/Linux, no runningcontainers/contextnames, only kubectl1.32.2. Candidate k3d5.9.0/K3s1.35.9+k3s1/kubectl1.35.9; release metadata/source/Windows checksums/registry digests verified, runtime combination NOT_TESTED. Plan one server/zeroagent/noLB/Traefik/ServiceLB,3072MiB cap, loopback16443+13000, separate ignored tools/kubeconfig,≥5GiBfree heuristic before trial,180screate/10minoverall/emergencystop/cleanup. Evidence .local-backups/m105d-survey.json; ARCHITECTURE/DEPLOYMENT contain details. No apps closed or app/DB/env/runtime changes; tests not rerun for docs/audit-only.
Latest M1-05c (2026-10-30): HOST default127.0.0.1 verified native; image HOST0.0.0.0, Node24.22.2 official base pinned digest, multi-stage/lockfile/prune/usernode/allowlist context. No-fix ESLint/build/8unit/9E2E PASS on hostNode20; Dockerbuild and CMD health/list/detail200 on host.docker.internal5432 PASS.192MiB/0.5CPU/64PIDs/read-only/nonroot1000; no .env/src/CLI in image. Demo5courses/3registrations and hashes unchanged; own resources stopped. Evidence .local-backups/m105c/1793363254953/result.json, reproducible procedure docs/DEPLOYMENT.md. Initial RAMfree1.63GiB; no cluster/benchmark/load/commit/push. Node24 full E2E not run; Pod path/versions/resources/hostedCI remain.
Latest M1-05b (2026-10-30): actual container DNS/TCP/SCRAM app authentication/read-only SELECT PASS on both Windows DBs via host.docker.internal:5432. Server sees peer127.0.0.1; no HBA/firewall/hosts/env changes needed. Demo5/3,test5/0,sslfalse; bounded non-root cached-image probes removed, original DBcontainerstopped/volume intact. Pod path/memory/version readiness remain. Evidence and next proposed M1-05c backend container prep in ARCHITECTURE/PROGRESS; no app source/tests/newimages/cluster/commit/push.
Latest M1-05a (2026-10-30): RAMfree3.21–3.32GiB/15.77GiB, Docker/WSL running with no active containers, no k3d/cluster manifests/context. NativePG17.8 listen*5432/ssloff; loopback app loginPASS, inspectedHBAloopbackSCRAM. Existing distro DNS host alias points to addressnotoncurrentWindows; TCPprobe fails there and to verifiedWSLhostgateway. Rootcause/container/Pod authentication unverified. Detailed proposal/evidence/primary refs in ARCHITECTURE.md and ignored .local-backups/m105a-survey-20261030.json. No installs/containers/config changes. Next proposed M1-05b DB-path probe with disposable container, only after user scope choice; overall M1-05 incomplete.
User-run M1-04 confirmation (2026-10-30 16:08–16:09): four events IDs1..4/shared connection1; local health200/no upstream and proxied health200/attempted true, errornull, truthful bytes/latency; screenshot service dacn2-gateway200. Original user Gateway restarted. Response X-Request-ID header not shown (query param in screenshot is not the response header); no reason to infer missing header. No code/test/runtime changes this evidence turn. Next proposed M1-05a topology/resources/connectivity audit only, after user choice; no cluster installed.
Latest M1-04b (2026-10-30): telemetry.go/tests and main.go wiring implemented per contract. Own healthGET/HEAD200/other405, generated IDs/trustedpeer/forwarding sanitization,18field JSON completion/status/bytes/monotoniclatency, transport errors/cancel/abort/panic. gofmt/vet/full tests/race/build PASS; added real streaming/cancel targeted tests race PASS. Controlled compiled-copy backend down/recovery smoke8requests/8events PASS; no user server/DB changes or commit/push. User Gateway restart/manual check next, then user chooses new scope. Details in PROGRESS/API_CONTRACT.
Latest M1-04a (2026-10-30): Gateway telemetry/health contract specified in docs/API_CONTRACT.md, measurement/window boundaries in FEATURE_SPEC.md and decision in ARCHITECTURE.md. Exact local /gateway/health GET/HEAD200/other405, generated request IDs, socket peer boundary, completion JSON status/bytes/monotoniclatency, proxy errors/cancel/abort/panic and regression criteria defined. Contract-only, NOT_IMPLEMENTED; no app tests/runtime changes. Next proposed M1-04b implementation after user scope choice. M1-03 remains local-scope DONE.
Current closure (2026-10-30): M1-03 local TLS/TCP extraction DONE. User restarted15:44:35 and supplied all four JA4 variants plus H2/Akamai event; Node SHA256 independently matches sorted/original raw fields. Fixtures, errors/limits/race tests, offline JA4 capture checks and same-session Chrome H2 metadata/hash comparison are recorded. Older runtime/remaining-variant notes below are historical. Next proposed M1-04a request telemetry/health contract, after user choice. Whole M1/12-feature pipeline/cluster still incomplete; certificate trust failures remain explicit.
Latest M1-03i (2026-10-30): JA4_r/JA4_o/JA4_ro implemented/logged with shared helpers, published FoxIO four-variant fixtures and GREASE/order/empty/signature/nonmutation tests PASS. FoxIO SHA c6469a7b0dbf8fe963810162429fbfd9d1acc4d5 pinned in FEATURE_SPEC.md. Offline saved-capture JA4/JA4_r matched TShark; original variants matched independent Node calculation. gofmt/vet/all tests/race/build PASS. User Gateway not restarted; manual restart/four-log runtime check next before scope closure. Older missing-variants notes superseded; no traffic/DB/commit/push in this slice.
Latest M1-03h (2026-10-30): independent same-session Chrome headless capture PASS. Copy of Gateway changed only bind port18443;35packets/0drop,11decodedH2 packets,health200. TShark metadata and Node-computed Akamai text/MD5 exactly match unique same-session Gateway event; ignored result/source hashes/PCAP evidence in docs/PROGRESS.md. Own test processes stopped, temporary port released; original8443/3000 untouched. No app code or tests changed/rerun. Remaining M1-03: Gateway JA4 raw/original variants; next proposed M1-03i after user scope choice. Historical “capture/hash pending” notes below are superseded.
User-run M1-03g live evidence (2026-10-30 15:28:14): restarted Gateway emits Akamai text `1:65536;2:0;4:6291456;6:262144|15663105|0|m,a,s,p`, MD5 `52d84b11737d980aef856699f885ca86`, matching tested fixture; full H2 observation in user log, checkpoint in docs/PROGRESS.md. Same-session independent capture/hash reconciliation and JA4 raw/original variants remain; M1-03 not complete. Evidence-only turn, no new code/tests/runtime changes.
Latest M1-03g (2026-10-30): Akamai four-field serializer/MD5 added in gateway/akamai*.go and connected to live event; source references pinned in FEATURE_SPEC.md. Strict missing/unsupported metadata => null+reason. Chrome baseline expected text/hash and Firefox paper fixture, independent Node MD5 cross-check, failure/order tests, live integration assertions, gofmt/vet/full Go tests/race/build PASS. No user Gateway restart or same-session independent hash capture yet; raw/original JA4 variants also missing. User manual restart/log check next, further scope selection before new work; no commit/push. Latest checkpoint overrides older “no hash” status below.
User-run live evidence (2026-10-30): Gateway restarted; terminal15:19:14 shows headers_observed with Chrome-like SETTINGS/window/priority/pseudo-header metadata exactly matching prior independent Chrome baseline. Postman screenshot health200 confirms real proxy/backend recovery after earlier upstream3000 refusal. No new independent capture or Chrome h2/200 screenshot yet; see docs/PROGRESS.md. No code/tests/runtime changes in evidence-reading turn; Akamai/hash and JA4 variants remain incomplete.
Latest M1-03f (2026-10-30): live TLS owner integrated in main.go via h2_live.go. Bounded128 active observations, 2s idle-capable timer from first post-handshake H2 Read, mutex/exact-once cleanup and safe metadata JSON event; H1 bypass/capacity unavailable preserve proxy. Production-listener H1/H2 and saturated proxy200, silent TLS timeout preserving Read, concurrent Close, exact128/129/reuse tests PASS. gofmt/vet/full tests/race/build PASS; targeted live race rerun after admission test PASS. No restart of user Gateway/backend or real8443 smoke/capture yet; remaining live Chrome independent comparison, Akamai serialization/hash and JA4 variants. README/manual restart updated, no commit/push. Next proposed M1-03g in docs/PROGRESS.md, after user scope choice.
Latest M1-03e (2026-10-30): HPACK/CONTINUATION bounded decoding implemented in h2_frames.go, with h2_hpack_test.go and existing tests updated. golang.org/x/net v0.62.0 pinned, verified APIs/source and go mod verify. Captures pseudo-header name order through END_HEADERS, validates continuation sequence, drops transient block/decoder on termination. Caps: compressed16KiB/dynamic4096/string8192/list16KiB/128fields plus 64KiB/32frames/2s. RFC independent vectors, splits/EOF/errors/limits, real Go TLS proxy H1/H2, gofmt/vet/all tests/race PASS. No live main.go observer/admission128/idle timer or Chrome comparison/Akamai hash yet. Latest checkpoint and next proposed M1-03f in docs/PROGRESS.md; no commit/push.
Latest M1-03d (2026-10-30): bounded post-SETTINGS observer implemented/tested in gateway/h2_frames*.go; WU stream0, standalone PRIORITY and HEADERS priority kept distinct; metadata parsing stops at end of first HEADERS, records END_HEADERS. Shared 64 KiB/2s/32-frame budget; no payload buffering. Fragmentation/EOF/malformed/missing/limits tests, Go-client TLS proxy H1/H2, gofmt/vet/full Go tests/race PASS. main.go unchanged; no live observer/idle timer/128-slot owner, HPACK/pseudo-header/Akamai yet. Next proposed M1-03e HPACK/CONTINUATION, after user scope choice. Detailed teaching/checkpoint in docs/PROGRESS.md; no commit/push.
Latest M1-03c (2026-10-30): initial SETTINGS parser and fragmentation/EOF/malformed/limit/deadline tests implemented in gateway/h2_initial*.go. Test-only TLS wrapper parses real Go client SETTINGS; H1/H2 proxy health PASS. gofmt/vet/all Go tests PASS. 64-settings lab cap and 64 KiB input budget; timeout checks need future owner idle timer. main.go unchanged; no WINDOW_UPDATE/priority/HPACK/Akamai or live 32-frame/128-slot observer yet. User learning updates given throughout. M1-03 still IN_PROGRESS; next proposed slice in docs/PROGRESS.md.
Latest M1 slice (2026-10-30): M1-03a draft feature contract created; M1-03b test-only TLS wrapper feasibility PASS in gateway/observer_conn_test.go on installed Go 1.27.3. H1/H2 each proxy two health requests with expected body/status/protocol; H2 plaintext preface matches, H1 observer bypassed. gofmt/vet/all Go tests PASS with localhost access. No main.go integration, frame parser, live observer limits, Chrome comparison or Akamai hash yet. User wants explanations showing edited locations while agent works. Next proposed M1-03c: bounded frame parser with fragmentation/missing/error tests, after user scope choice. Full evidence in docs/PROGRESS.md.
Latest override (2026-10-30): local DB moved from Docker 15432 to existing Windows PostgreSQL 17 at 5432. Demo 5 courses/3 registrations and test 5 courses/0 registrations restored; both table hashes and sequence states matched Docker. App password unchanged, backend env port/example/docs updated. Owner dacn2_admin NOLOGIN/NOCREATEDB; app non-admin. ESLint/build, 8 unit/9 E2E PASS. Docker DB stopped with volume retained; compiled health/list/detail smoke PASS afterward on 3300 and smoke process stopped. Backups and evidence: .local-backups/postgres-to-windows-20261030-140813/. No extra synthetic records or API logic changes. HEAD now 1dab3c8; no remote/CI check or commit/push. Older runtime/PID/15432 handoff below is historical; use docs/PROGRESS.md first section for current state.
Handoff: M1-01..06 local lab complete, evidence above/PROGRESS. Retained cluster stopped, no generator/Gateway left. Next M2-01featurecontract before aggregation/data collection, after user choice. Earlier missing-deployment/PodDB/benchmark notes historical. Hosted M0 CI evidence missing; production/real-user/project completion not claimed.
Plan: [DACN2_PROJECT_MASTER_PLAN.md](../DACN2_PROJECT_MASTER_PLAN.md).

This is the canonical execution tracker. Master-plan checklists describe planned work, not independent completion evidence. docs/PROGRESS.md is the latest session handoff, not another backlog.

## Dashboard UI work

User request 2026-10-31 authorized UI-00, then “ok làm đi” authorized UI-01. Source design is existing untracked
docs/DACN2_GLASS_SECURITY_DASHBOARD_SPEC.md (preserved); requested filename absent,
so docs/DASHBOARD_DESIGN_SPEC.md links to it. No separate dashboard backlog.

- [x] UI-00 — inventory frontend/API/telemetry, reconcile architecture and data
  provenance, document missing interfaces and implementation sequence. Outputs:
  docs/ARCHITECTURE.md UI-00 note, docs/DASHBOARD_DATA_MAPPING.md, entry link,
  PROGRESS/current checkpoint. Source/docs audit and recorded M1 PASS reviewed;
  no application modification, package installation, deployment or generated load.
- [x] UI-01 — dashboard/ React/Vite/TS project, compatible pinned
  dependencies, glass tokens/layout and three static routes. Obvious Mock Design
  label, loading/empty/unavailable/offline, light/dark/reduced motion. No connected
  Start/load control. Gate: build/lint/unit checks and screenshots1920×1080,
  1366×768,390×844, keyboard/contrast review. Files restricted to dashboard/,
  relevant docs and a focused CI addition if selected; service edits require scope.
  Evidence: build/typecheck/lint PASS;4 RTL tests PASS;4 Playwright tests PASS,
 9 screenshots in ignored dashboard/test-results/ (3 routes ×3 viewports), axe
  light all routes +dark overview no violations; keyboard/theme/reduced-motion/
  no-backend-API-requests and Live fixture hiding checked. npm audit0 after patched
  router/Vitest/tooling +minimatch11.0.1 override; Node20.20.2. Static design only,
  not real registration, streaming, bot generation or policy. No new CI job.
  UI-01a checkpoint (2026-10-31): all visible labels/ARIA/fixtures localized,
  Segoe UI/Arial font with larger body/control text, compact overview tabs
  (Sơ đồ/Lưu lượng/Nhật ký/Dấu vân tay), collapsible help and desktop course rows.
  Build/typecheck/lint/5 RTL/4 Chrome tests PASS,9 refreshed screenshots and axe
  checks PASS. Desktop default page heights:1920×1080 all1080px (no scroll),
  1366×768 overview816/demo828/simulation837px (48–69px scroll). Mobile keeps
  natural vertical flow1512/1625/1801px; no forced clipping. UI-02 still not started.
- [ ] UI-02 — bounded animated topology, solid data/dashed control edges, exact
  source labels, max40/15 pulses, pause/reduced motion. Gate: deterministic replay,
  sampled semantics, bounded DOM/buffers and performance evidence.
- [ ] UI-03 — separately review live browser CORS/TLS and telemetry transport;
  UI-03b direct-browser slice COMPLETE: optional Gateway origin/session/fixture/
  size/rate guards, fresh Chrome profile with scoped SPKI certificate exception,
  actual HTTP2/CDP direct URLs, POST201/409 and same-connectionJA4/H2/Akamai proof.
  Go test/vet/race, frontend build/lint/5RTL/4adapter/4staticChrome +realChromePASS;
  GUI auto-launch also verified, all sessions cleaned. Existing cert/key preserved,
  Windows/mainChrome trust unchanged. More resilience/K3s integration still pending.
  Native-proxy slice COMPLETE(2026-10-31): optional local adapter +owned native
  supervisor, real API via Gateway, SSE/health/events/JA4 and browser form.
  Native scope documented in DATA_MAPPING/ARCHITECTURE/DEPLOYMENT. Tested actual
  Chrome201/duplicate409/full409/request-ID/journal/privacy/sanitized fingerprint,
  graceful stop+hash cleanup PASS, screenshot evidence retained. Whole UI-03 gate
  for K3s and expanded resilience remains pending (direct browser completed above).
  read-only adapter proposal, no invented server endpoints. Gate: verified
  Gateway path, health/registration/error responses, source reconciliation,
  dedup/restart/gap/late/out-of-order/disconnect tests. Do not infer admission or
  fingerprint identity beyond existing contracts; service changes need approval.
- [ ] UI-04 — only after M2/lab controller prerequisites: authenticated local
  bounded scenario supervisor, allowlist/singleton/kill-switch/cleanup. Gate:
  target/cap enforcement, timeout/disconnect/Stop verification and actual evidence;
  no claim bot blocking until M4 enforcement exists, no scaling until M5 evidence.
- [ ] UI-05 — sanitized replay,5-minute reproducible demo,15min memory/handler
  test, responsive/browser/accessibility/security checks. Gate: build/lint/tests/
  Playwright smoke and evidence; unavailable capabilities stay explicit.

Open dependencies: frontend static only; no stream/controller exists; no CORS/browser trust
verification; JA4 text lacks connection correlation; completion ≠ arrival/admission;
real browser client identity through proxy unresolved; isolated interactive write
fixture lifecycle pending; AI/policy/autoscale/Prometheus/Grafana missing. Versions,
adapter hosting must be verified before UI-03. UI port5173/preview4173 loopback only.

## Documentation work completed

- [x] Read all six existing Markdown files and compare the plan with project guidance.
- [x] Identify stale product-definition status, inconsistent paths, and skill-routing gaps.
- [x] Align entry points, document ownership, M0 next actions, and specialist verification guidance.
- [x] Preserve unresolved scope/acceptance questions and separate lab, production, and real-user evidence.
- [x] Extract docs/PRODUCT.md and docs/REQUIREMENTS.md: product audience/value, chosen workflow, scope, requirement IDs, testable acceptance and evidence gaps. This is a working baseline, not final academic approval.

Documentation checks alone do not prove application behavior; M0-01 has separate inventory evidence in docs/ARCHITECTURE.md.

## Backend foundation evidence

- [x] User-requested simplification: five source files, one module, validation/types beside controller/service, two test suites (8 unit/9 E2E). Removed unused Hello World route; replaced its tests with health checks. Kept four useful lab endpoints and DB behavior. Previous local source/tests/docs preserved in ignored .local-backups/backend-before-simplify-20261029/; no reset or secret/DB change. Backend scope frozen to lab read/write workload; no additional business scenarios planned.

- [x] NestJS backend scaffolded under `backend/`; `GET /health` returns HTTP 200.
- [x] PostgreSQL 17 runs through Docker Compose on local port 15432 with a healthy status.
- [x] Application role `dacn2_app`, initial `courses`/`registrations` schema, and five seed courses were created through versioned SQL files.
- [x] NestJS starts with a bounded PostgreSQL connection pool and fails startup when required database configuration is unavailable.
- [x] Bugbot findings from 2026-10-29 were fixed: source layout, production entrypoint, root npm artifacts, environment example, generated-file ignores, startup rejection handling, and the production Multer advisory.
- [x] `GET /courses` reads seeded course summaries from PostgreSQL with explicit response types and unit/E2E coverage.
- [x] `GET /courses/:id` uses a parameterized query and returns explicit 400/404 errors for invalid or missing course IDs.
- [x] Migration `003_repair_course_names.sql` repairs Vietnamese seed names corrupted by the original PowerShell text pipeline; migrations containing Unicode are copied into the container as raw files before execution.

- [x] `POST /courses/:id/registrations` validates synthetic lab codes and uses a single-client transaction with course-row locking, duplicate/full checks and atomic counter updates.
- [x] Separate `dacn2_test` database; unit 8/8 and E2E 9/9 PASS including concurrent last-seat/duplicate requests and rollback. Fixtures cleaned up.

M0-03's local backend slice and M0-02b setup verification are complete. M0-04 CI/log/smoke implementation and local rehearsal are complete; hosted GitHub Actions evidence and academic requirements sign-off remain pending.

## Established direction from the master plan

- Problem: distinguish legitimate traffic surges from L7 DDoS, protect legitimate clients in Mixed Traffic, and avoid scaling from rejected load.
- Planned stack: Go Gateway; Python/FastAPI four-class ML; NestJS/PostgreSQL on K3s; Prometheus/Grafana. NestJS with Windows PostgreSQL and HTTPS Go Gateway run locally; JA4 variants, live H2/Akamai fingerprinting and request telemetry are locally verified. Inference, K3s deployment and monitoring are not implemented. Training will use Google Colab.
- Primary journey: legitimate traffic -> mixed lab traffic -> per-client mitigation and admitted-RPS scaling -> cooldown, with logs/dashboard evidence.
- Original schedule: 19/10–04/12/2026 with three named members. Actual availability, task ownership, and schedule feasibility are unverified; elapsed dates do not imply completed work.

## Next work and dependencies

- [x] M1-FIX01 (2026-10-30): scripts/lab-command.cjs extracted integration runner, preserves child failure cause/exit/RAM/evidence in backendFailure and message, scrubs plaintext/base64 secrets, retains timeout/generic fallback. Six real-child tests PASS after2redreproductions; original user run .local-backups/m105h/1793368878538 failed from backend .local-backups/m105g/1793368878823 at4.5247GiB, historical replay now shows correct reason/path. No threshold/service/DB changes or app-suite rerun; current full user demo remains NOT_RUN after fix.

M1 local lab complete; next proposed M2-01 define/test12features, missingness, capture quality and window input contract, after user choice. M2-02aggregator and generators/data come afterward. Recalibrate C when quota/data/mix/apps change; do not force estimated40–45RPS or claim full-lab capacity from one-Pod read baseline.

- [x] Authorized pre-push ignore check after stop: .gitignore extended for TLS key logs/raw captures/Go build outputs/tsbuildinfo; 19 ignored paths and 8 required includable paths verified, candidate file paths and lightweight private-key/GitHub-token scan checked. No application tests needed for this ignore-only change; no stage/commit/push or feature work.

- [x] M1-03 diagnostic H2 capture slice: Chrome 156 headless, fresh isolated profile, loopback 8443 capture 35 packets/0 drops; TLS key log allowed TShark to decode client SETTINGS (1:65536;2:0;4:6291456;6:262144), WINDOW_UPDATE=15663105, first request pseudo-header order :method,:authority,:scheme,:path and HEADERS priority metadata (exclusive=1/dependency=0/weight=256). Health response 200. Saved pcap/JSON/observations ignored. This is an independent baseline, not a live Gateway H2 observer or Akamai fingerprint implementation. Gateway intentionally stopped after diagnostics; clear keylog env before restart. Go fmt/vet/6 JA4 subtests PASS.

- [x] M1-03 Postman independent capture slice: TShark 4.6.9/Npcap 1.88 running; NPF_Loopback capture filtered to host 127.0.0.1/TCP 8443, max 30 s/1024 KB/200 packets. Actual 49 packets, 0 dropped; ClientHello frame 4/stream 0; Postman GET health returned 200. TShark-computed JA4 t13i180900_5d04281c6031_78e6aca7449b exactly matches prior Gateway log; pcap/JSON/result local evidence retained, capture process stopped. This verifies one Postman client, not the whole M1-03 milestone.

- [x] M1-03 (local extraction scope): HTTPS/ClientHello/JA4 plus raw/original variants and FoxIO fixtures, independent Postman JA4, bounded live H2 metadata/HPACK/Akamai, failure/limit tests and same-session Chrome capture comparison verified. User runtime four-JA4 log confirmed15:44:35, raw/hash independently checked. Scope TLS-over-TCP and tested clients; not every browser/version, QUIC/DTLS, complete certificate trust or the entire M1/12-feature pipeline.
- [x] M1-04 (local HTTP lab scope): health and request/client/latency/proxy-error completion events implemented; full tests/race/build and compiled isolated backend-down/recovery smoke PASS. User restart/manual health events confirmed 2026-10-30 16:08–16:09; no production/performance/dataset/window/upgrade-tunnel claim. Evidence/limits in docs/API_CONTRACT.md and PROGRESS.md.
- [x] M1-05c: backend container Dockerfile + HOST default compatibility, allowlist context/non-root runtime and bounded health/readDB smoke PASS. Scope/evidence/limits above and in DEPLOYMENT.md; no schema/secret changes, own resources cleaned.
- [x] M1-05d: RAM/Docker/tools/ports audit, selected release/checksum/digest/source verification, bounded trial/stop/recovery plan complete; docs-only evidence, runtime NOT_TESTED.
- [x] M1-05e: verified project-local tools/image, freshRAM≥5, one K3s serverReady/APIloopback, all3systemPodsReady and stop/start recovery; ownclusterstopped, defaultconfigunchanged. Runtime pair verified only in this bounded empty-cluster scope; evidence above.
- [x] M1-05f: actual disposable Pod DNS/TCP/SCRAM/passwordlogin/read-only SELECT to bothWindowsDBs verified, source127.0.0.1/readonlyon/hashesunchanged; no HBA/firewall/Secret changes; ownPoddeleted/clusterstopped. Scope/evidence above.
- [x] M1-05g: tracked namespace/Deployment/Service+labscript, APIserver schema validation, one192Mi/500mReadyPod, NodePort loopback13000, health/list/detail200/error400/404, privateSecretstdin, demo hashesunchanged/cleanupPASS. Evidence .local-backups/m105g/1793366302157/result.json; firstcreate2exit1restarts beforeReady unexplained, repeatcoldstart0restart. No app source/test changes or full Node24E2E claim.
- [x] M1-05h: configurable loopback Gateway/3sdialtimeout, fmt/vet/tests/race/buildPASS, HTTPS/H2→Pod→WindowsPG, testDBfixture create201/invalid400/duplicatefull409, backend0→1 localhealth200/proxy502/recovered200/persistedwrite, fixturecleanup/demo+testhashesrestored/clusterstopped. Evidence .local-backups/m105h/1793367144513/result.json,16events. DNSrace EAI_AGAIN diagnosed/fixed by boundedDNSinitContainer; rollouttransient502 retained and actualfixture-readroute awaited beforePOST. Testsequencesadvance; no demo writes.
- [x] M1-06: bounded one-Pod benchmark complete per pre-recorded FEATURE_SPEC; C_work319RPS with20%headroom, saturationnotreached400cap. Discovery/2repeatsperpath, rawlatencies/CSV/versions/hash/resource evidence, noerrors/shed/hashchanges, all ownruntime stopped. Conditions/limits above and ARCHITECTURE/DEPLOYMENT.
- [x] M1-05: one backendPod/Service deployed, actual PodDB/Gateway HTTPS/H2 path and testDBread/write/races/persistence/failure/recovery verified; no HBA/firewall changes. Retained stopped. Full autoscaling/AI/monitoring not in this completion claim.
- [x] M1-01/02 controlled local lab: real HTTPS/H2 reverseproxy through Pod; explicit trusted labcertificate/CAfingerprint in smoke. Browser/system trust-root installation and public deployment remain separate limits.
- [ ] M2-01 (proposed, not started): chốt/test12feature definitions/units/missing/capturequality/windowinputs in FEATURE_SPEC. Await user scope choice; preserve session splits and label-vs-client evidence boundaries. No bulk dataset or attack generation before collector/scenario contracts.

- [x] Storage prerequisite: Docker disk image moved via Docker Desktop to D:\DockerData\DockerDesktopWSL; pg_dump backups ignored by Git, PostgreSQL healthy and 9/9 E2E PASS after move. RAM available about 2 GB; cluster feasibility remains unverified.
- [x] M0-01 (survey): repository/dependencies, OS/CPU/RAM/disk, runtime versions, Docker/WSL and cluster-tool availability inspected read-only; evidence and conditional single-node k3d proposal in docs/ARCHITECTURE.md. Only 2.1 GB RAM available. No cluster installed or full-lab capacity proven; runtime validation remains M1-05/06.
- [ ] M0-02a (partial): PRODUCT.md and REQUIREMENTS.md extraction and backend acceptance mapping are complete; academic scope/acceptance questions remain unresolved before final MVP sign-off.
- [x] M0-02b: root README corrected, root .env.example added, backend README extended with first-time role/password/demo migrations and application-login verification. Clean source copy installed with npm ci; separate Compose project/empty volume on 25432 passed migrations, read-only ESLint/build, 8 unit/9 E2E and compiled-server smoke on 3300. Both fresh databases retained five courses/zero registrations; test server/project/volume cleaned, original PostgreSQL healthy on 15432. Evidence: docs/PROGRESS.md and ignored .local-backups/dacn2-m002b-945797ca/result.txt/checks.log. Existing Windows/Docker host used; no fresh OS installation claim.
- [x] M0-03: health, course list/detail and concurrency-safe registration verified. Contract in docs/API_CONTRACT.md; synthetic identity is local-lab only.
- [ ] M0-04 (implementation/local verification complete; hosted CI pending): one workflow .github/workflows/backend-ci.yml with Node 20.20.2/PostgreSQL 17, read-only permissions, timeout, test-only role/schema/grants, npm ci → lint without --fix → build → 8 unit/9 E2E → compiled health smoke with cleanup. Existing console LOG/ERROR conventions documented in backend/README.md, no logging framework. Exact bootstrap/smoke plus checks PASS on isolated local PostgreSQL; fixture count 5 courses/0 registrations and cleanup confirmed. YAML parsed; official action v7 refs verified/pinned. Hosted Actions NOT_RUN until workflow is committed/pushed. Build compiles TypeScript; no separate typecheck script.
- [ ] M1 onward: follow plan dependencies in small verified slices. Test TLS/H2 capture feasibility early, before bulk dataset collection.

## Open questions

- Are all 12 features, including JA4 and Akamai H2 capture, mandatory for academic acceptance? The plan lists them in MVP/M1–M2 but places complete capture in P1. Retain the 12-feature target until resolved; do not silently accept a reduced model.
- Does academic acceptance require only the reproducible lab, or also production deployment and external real-user validation? Existing production/user-validation standards remain in force for those completion claims.
- Confirm budget, actual member availability/owners, remaining schedule feasibility, lab resources, and university requirements not recorded in the plan.
- First dynamic journey implemented: course registration (list/detail -> register -> success/duplicate/full result). studentCode is caller-supplied synthetic identity; production authentication/authorization remains future work before networked deployment.
- M1-05c/d adopted incremental-implementation/planning-and-task-breakdown at immutable revision recorded in SKILL_ROUTING.md. Other workflow adoption remains unselected; no blanket skill-pack installation.

## M0 acceptance and verification

- Environment audit has inspectable evidence and a feasible lab topology; unknown/unavailable tools are explicit.
- First slice has concrete inputs/outcomes, failure/security cases, dependencies, and executable verification.
- Backend starts through documented commands; health/dynamic behavior and stop/cleanup are verified.
- Relevant configured checks pass with actual output; missing checks are disclosed. Documentation alone does not satisfy M0.

## Evidence and limitations

- Reviewed Markdown and workspace inventory on 2026-10-29. Report.pdf exists but was not independently checked against the plan.
- Git HEAD and remote main confirmed at 052704e8cee8c868d43949560ecd095df67ae7f8 (backend simplification). User pushed backend changes; several docs/env example remain modified/untracked. Agent has not committed/pushed.
- Backend, Compose/PostgreSQL setup, tests, examples, CI workflow, Go HTTPS/JA4 source and ignored diagnostic captures now exist. Hosted Actions result is not recorded; Kubernetes manifests, traffic datasets and model artifacts remain absent.
- Latest verification on 2026-10-29 after simplification: read-only ESLint/build PASS, unit 8/8 PASS (one suite), E2E 9/9 PASS (one suite) on dacn2_test, compiled startup/health/list/detail/UTF-8 PASS; removed scaffold GET / returns 404. Earlier M0-02b clean-install evidence remains valid for setup: npm ci + empty isolated DB/migrations/tests passed before consolidation. No dependency change/audit in simplification. Training, load generation, Kubernetes deployment, production validation, and real-user validation: NOT_TESTED.
- Documentation verification and handoff: see docs/PROGRESS.md.

## Proposed first backend workflow

Domain: course registration demo.

Primary journey:
1. List courses.
2. View course details.
3. Submit a registration.
4. Receive a success or failure result.

First-slice acceptance:
- GET /health returns HTTP 200 when the service is running.
- Course list/detail endpoints read seeded data from PostgreSQL.
- A valid registration is persisted.
- Invalid input, missing courses, and duplicate registrations
  return explicit errors without creating invalid records.

Scope exclusions:
- Payments, email delivery, and a full account system.
- A polished frontend in the first slice.

Status: course listing/detail/registration implemented and tested locally; full protection lab remains planned.


## Demo scenarios

First complete scenario: course registration.
- List courses and view details.
- Register while seats remain.
- Reject duplicate registrations.
- Prevent registrations exceeding capacity under concurrent requests.

Additional movie-ticket/product-order scenarios are out of current scope by the user's simplification request. Course APIs are sufficient as the lab workload.

Shared protection:
- Go Gateway, telemetry, ML inference, client policy,
  admitted-RPS scaling, and monitoring.

Verification:
- Run legitimate-only and mixed lab traffic.
- Measure successful legitimate operations, false blocking,
  bot mitigation, latency, and data correctness per scenario.

Status: course backend journey implemented/tested locally and simplified. Shared protection remains planned and untested; additional business scenarios are outside current scope.
