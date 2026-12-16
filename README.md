# DACN2 — L7 cyber-defense lab

**Cách chạy và demo từng bước: [USAGE.md](USAGE.md).**

## Auto-scale, tường lửa và Grafana (K3s)

```bash
scripts/defense-lab.sh up        # PostgreSQL, backend trên K3s, Prometheus, Grafana
scripts/monitoring.sh open       # Grafana: http://127.0.0.1:3300 (xem không cần đăng nhập)
scripts/defense-lab.sh demo      # Normal → Flash → Mixed → DDoS → hạ nhiệt, khoảng 6 phút, in bảng kết quả
scripts/defense-lab.sh start     # chỉ mở phiên, tự phát traffic bằng scripts/generate-traffic.cjs
scripts/defense-lab.sh stop      # xoá luật, đưa backend về 1 Pod
```

**Phát traffic từ máy host bằng GUI:** giải nén `traffic-app/dist/DACN2-Traffic.zip` (tạo bằng `traffic-app/pack.sh`) trên Windows rồi nhấp đúp
`start.cmd`; xem [traffic-app](traffic-app/README.md). Phía máy ảo dùng `scripts/defense-lab.sh host`, `start.cmd` tự gọi lệnh này qua SSH.

Thêm `--clients=10..100` vào `demo` để chia cùng tổng tải cho nhiều IP; mặc định hệ thống
không phát hiện được kiểu này; thêm `--crowd-evidence` để bật dấu hiệu nhiều IP cùng kiểu (thử nghiệm, xem PROGRESS).
Cần dừng dashboard Compose trước (cổng 5173). Kết quả đo và giới hạn: [PROGRESS](docs/PROGRESS.md);
thiết kế: [ARCHITECTURE](docs/ARCHITECTURE.md); xử lý sự cố: [DEPLOYMENT](docs/DEPLOYMENT.md).

## Train XGBoost từ bộ CSV đã được duyệt

### Đo trên họ tấn công chưa thấy

```bash
node scripts/family-folds.cjs THU_MUC_TRAFFIC THU_MUC_TRAINING THU_MUC_FOLD_MOI
~/.dacn2-ml/bin/python scripts/benchmark-families.py THU_MUC_FOLD_MOI BAO_CAO_MOI.json
```

So `unseen` với `same_size_control` để tách tác động của họ lạ khỏi việc thiếu dữ liệu.

### Kiểm thử model đã lưu bằng traffic local mới

Linux, với stack team đang chạy (dừng dashboard Compose vì lab cần cổng 5173):

```bash
docker compose --env-file .env.team -f compose.team.yaml stop dashboard
node scripts/test-model.cjs --model=models/dacn2-v8-12f --seconds=60 --seed=730003 --profile=hard --python=$HOME/.dacn2-ml/bin/python
docker compose --env-file .env.team -f compose.team.yaml start dashboard
```

Model demo là `models/dacn2-v8-12f` (12 feature chọn từ 30, không phải 12 feature gốc của báo cáo;
model 30 feature `models/dacn2-v6-client` vẫn được giữ). `--profile` nhận `standard` (bot dễ), `hard` (bot đi
đúng hành trình người dùng) hoặc `blind` (họ bot không có trong train). Mỗi lần dùng seed mới.
So hai model trên cùng capture đã lưu:

```bash
node scripts/rescore-holdouts.cjs models/dacn2-v8-12f .local-backups/model-holdouts/traffic THU_MUC_MOI ~/.dacn2-ml/bin/python
```

Model cũ: `models/dacn2-v5-caf5858c` (train trên 2.638 cửa sổ capture thật, 143/143 trên
capture mới cùng bộ sinh v5). `models/dacn2-xgboost3` train trên fixture giả lập và chỉ
đạt 25,9% trên cùng capture, chỉ dùng để kiểm tra đường chạy. Cả hai chưa được chứng
minh trên kiểu tấn công khác bộ sinh. Xem `docs/PROGRESS.md`.

Mở Docker Desktop, đợi Engine running. Trong terminal tại repo:

```powershell
$env:Path += ';E:\ai\project-tools\go\bin;E:\ai\project-tools\Docker\resources\bin'
docker compose --env-file .env.team -f compose.team.yaml up -d postgres
node scripts/test-model.cjs --model=.local-backups/models/xgboost-caf5858c-first --seconds=30 --seed=700100
```

Lệnh tự mở Gateway/backend trên database test, chạy4kịch bản và dọn fixture.
Giới hạn3–4clients,20actions/s,10–60giây mỗi kịch bản. Không chạy Live hoặc
collect-dataset đồng thời. Ctrl+C yêu cầu dừng có cleanup. Mặc định dùng Python
tại E:/ai/project-tools/dacn2-ml trên máy này; máy khác có thể chỉ định
`--python=PATH` hoặc biến `DACN2_ML_PYTHON` trỏ tới interpreter có requirements.

Đây là dự đoán sau khi mỗi kịch bản kết thúc: in số cửa sổ5giây được dự đoán
vào từng lớp, chưa phải cảnh báo realtime. Model/Markov/schema giữ nguyên,
không fit lại. Chỉ12feature số được đưa vào predict, nhãn dùng sau để chấm điểm.
Cửa sổ thiếu dữ liệu/đang dở được ghi lý do và bỏ qua, không điền0.

Raw traffic giữ riêng ở `.local-backups/model-holdouts/traffic`, không được
prepare-training quét cùng dữ liệu train. Kết quả ở `.local-backups/model-tests/`:
`result.json` xác nhận cleanup/hash model, `evaluation.json` có confusion matrix,
MacroF1/FPR và từng thư mục phase có `predictions.csv`/`phase-result.json`.
Giữ dataset gốc để kiểm tra group provenance theo metadata model.
Đây là phiên Gateway mới của cùng họ workloadv5; chưa là đánh giá công cụ/
hành vi tấn công chưa thấy hoặc chứng minh máy bị DDoS bão hòa. Không tự chặn IP.

`scripts/train-xgboost.py` yêu cầu thư mục `training` có `ready:true`, đủ
12 feature và các file X/y/groups/schema/Markov. Giữ nguyên split theo Gateway;
fit trên train, chọn vòng học bằng validation, chấm test sau khi fit.
Mặc định CPU tối đa 2 luồng, không cần GPU. Không chạy lại generator để train.

Cài môi trường Python trên E (máy đã có Python):

```powershell
python -m venv E:\ai\project-tools\dacn2-ml
$env:PIP_CACHE_DIR = 'E:\ai\cache\pip'
& E:\ai\project-tools\dacn2-ml\Scripts\python.exe -m pip install -r scripts/requirements-training.txt
```

Chọn đúng batch đã thu thành công, dùng thư mục model mới mỗi lần:

```powershell
$batch = Get-ChildItem .local-backups/traffic-batches -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$modelDir = ".local-backups/models/xgboost-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
& E:\ai\project-tools\dacn2-ml\Scripts\python.exe scripts/train-xgboost.py "$($batch.FullName)/training" $modelDir
Get-Content "$modelDir/metrics.json"
```

Artifact gồm `model.ubj`, metadata/version/hash nguồn, schema, Markov train-only,
metrics/confusion matrices từng lớp/nhóm và dự đoán test. Không ghi đè model cũ.
Xuất báo cáo 4 biểu đồ giống hình evaluation (PNG và SVG, không train lại):

```powershell
$env:MPLCONFIGDIR = 'E:\ai\cache\matplotlib'
& E:\ai\project-tools\dacn2-ml\Scripts\python.exe scripts/report-xgboost.py $modelDir
```

Ảnh `evaluation-report.png` và bản vector `evaluation-report.svg` nằm trong
thư mục model. Giữ thư mục dataset gốc ở đường dẫn ghi trong metadata; script
kiểm hash đầu vào, dự đoán test và đường validation trước khi vẽ. Đường train
được tính bằng cách replay từng prefix của model đã lưu, chỉ vẽ các vòng còn
trong artifact. Vòng học trên biểu đồ tính từ 1. Không ghi đè báo cáo đã có.

`metrics.json` phân biệt dự đoán 4 lớp với alarm nhị phân có threshold chỉ fit
trên validation. FPR theo cửa sổ không phải tỷ lệ chặn nhầm từng client.
Chạy `audit-training.py` để kiểm tra shortcut; điểm lab cao chưa chứng minh
nhận diện DDoS trên workload mới. Giữ test này để báo cáo, không chỉnh model
dựa trên điểm test rồi báo lại như một phép thử độc lập.

Nếu generator bị dừng đột ngột, batch ghi `failed_generator` với scenario,
exit_code và đường dẫn log trong result.json. Controller lưu riêng session.lock
của đúng tiến trình con đã chết để lần thu sau không bị chặn bởi khóa cũ;
file khóa của tiến trình còn chạy hoặc thuộc owner khác vẫn được bảo vệ.
Raw data của lượt gián đoạn được giữ và không vào train. Lỗi request có thêm
chi tiết đã che token trong ground-truth.jsonl. Dùng Ctrl+C trong terminal thu
để dừng có cleanup; Chrome headless và Node là các thành phần của lượt thu.

## Tham khảo mã nguồn và kiểm soát thí nghiệm — generator v5

Đã đọc FRADE (nhịp tương tác và chuỗi truy cập), QuickPizza/k6 (arrival-rate và
khả năng generator không đạt tải đặt vào), và repo pragmatic DDoS trên AWS
(tách validation/test và đánh giá attack chưa thấy). Đường dẫn file/commit và
phạm vi áp dụng nằm trong docs/ARCHITECTURE.md. Các sửa đổi là code riêng cho
DACN2, không chạy script phát tải tới website công cộng của các repo tham khảo.

Batch v5 dùng cùng seed cho4kịch bản trong một nhóm Gateway, cố định số client,
vị trí Chrome/Node và các tham số nuisance giữa các lớp. Mixed luân phiên cho
Node làm người hợp lệ hoặc bot giữa các nhóm. Nhãn không thể dựa vào quy tắc
Node luôn là bot trong Mixed. Manifest lưu experiment_seed và hash môi trường;
prepare-training phát hiện điều kiện thí nghiệm bị lệch. Nếu chạy thủ công,
dùng cùng --seed cho4kịch bản trong cùng phiên Gateway.

Manifest ghi dispatch_counts: số tick đặt vào, số bắt đầu, số mất vì tất cả
client bận hoặc chưa client nào sẵn sàng. Đây là lịch phát có giới hạn/drop,
không tự tăng concurrency để đạt RPS. Giới hạn4client/20thao tác/s giữ nguyên.
Audit Python bổ sung RF cấu hình cố định với đủ12feature và với feature hành vi,
baseline transport/population-only, FPR cửa sổ hợp lệ, Flash recall, confusion
matrix từng nhóm và FPR nhóm tệ nhất. Thiếu nhóm holdout và thiếu kiểm chứng
attack/tool chưa thấy đều được cảnh báo. Test labels chỉ dùng chấm điểm sau fit.
Audit RF còn ghi `validation_calibrated_attack_alarm`: tổng xác suất DDoS+Mixed,
ngưỡng chọn chỉ từ validation để tối đa recall dưới ngân sách FPR1%, rồi giữ
nguyên khi chấm test. Báo động nhị phân có bảng FPR/attack recall riêng bên cạnh
kết quả phân loại4lớp. Mỗi model cần calibration riêng; ngưỡng RF trong audit chỉ
dùng cho chính RF đó. Cỡ mẫu nhỏ chưa chứng minh FPR1% ngoài thực tế.

Chuẩn bị train mới chỉ nhận traffic-behavior.v5. Corpus cũ vẫn được giữ để audit.
Số liệu đẹp ở repo khác và test nhỏ không bảo đảm mô hình DACN2 đạt KPI. Cần thu
và đánh giá nhiều phiên độc lập, kiểm thử workload chưa dùng để phát triển, rồi
mới quyết định có dùng model trong policy hay không.

## Generator v4 — hành vi và nhãn, 2026-11-23

v3 làm các vai trò quá giống nhau: chọn URL gần như ngẫu nhiên, tốc độ Normal/
Flash chồng lấn và thời gian nghỉ làm mất surge. v4 thay bằng hành vi có trạng
thái: người hợp lệ mở trang, tải tài nguyên nếu chưa cache, xem danh sách/chọn
một môn rồi đăng ký đúng môn đã xem. Kết thúc hành trình mới có thời gian đọc/
suy nghĩ. Normal có nhu cầu nền2–5thao tác/s và nghỉ1.8–4.5s giữa hành trình;
Flash có nhu cầu8–16thao tác/s và nghỉ0.3–1.4s. Đây là mức lab, phải xem goodput
thực trong manifest để xác nhận tải quan sát; không suy từ cấu hình gửi.
`quality-report.json` ghi `workload_checks` so sánh goodput Normal/Flash trong
cùng nhóm Gateway. Flash không tăng tải quan sát so với baseline thì bộ dữ liệu
không vượt cổng chuẩn bị train, kể cả đủ số dòng.

Bot thực hiện một trong ba kiểu: poll lặp endpoint, cache-bust query hoặc crawl
tài nguyên với tỷ lệ lặp được lấy mẫu. Mixed chạy cả hành trình hợp lệ và một
kiểu bot. Mọi lớp vẫn có3–4client, cả Chrome/Node; UA override được lấy mẫu
chung, không quy định bot phải có UA giả. Giới hạn tối đa4client/20thao tác/s/
300s và chỉ localhost/test DB vẫn được giữ. Mỗi request lưu behavior ngoài X.
Nhãn v4 kiểm tra behavior phù hợp vai trò; Mixed cần ít nhất2request mỗi vai trò
và mỗi vai trò >=10%request trong cửa sổ. Cửa sổ thiếu bằng chứng không gán nhãn.

Chuẩn bị train mới chỉ nhận `traffic-behavior.v4`. File v2/v3 được giữ nguyên
nhưng bị loại với lý do trong quality-report, để không trộn lại nhãn/hành vi đã
biết có vấn đề. Lệnh thu ngắn/dài bên dưới giữ nguyên. Cần dữ liệu mới; thư mục
CSV cũ không tự trở thành v4. Các phần v2/v3 bên dưới là lịch sử thiết kế.

## Kiểm tra điểm 100% và generator v3 — 2026-11-20

Audit bộ batch do nhóm cung cấp có 3567 dòng (2272 train, 583 validation,
712 test), 29 nhóm Gateway độc lập. X có đúng 12 cột; không phát hiện trùng
nhóm/phiên hay nguyên vector giữa các tập. Một cây quyết định sâu 3 tầng đã
đạt 100% trên cả validation/test bằng h_ip, r_ip và l_markov. Generator v2 có
quy luật cố định theo lớp: rho_ja4=1 ở Normal và .5 ở các lớp khác; m_cross=0
ở hai lớp hợp lệ và >0 ở hai lớp có bot. ready:true cũ kiểm tra độ đầy đủ và
nguồn gốc, chưa phát hiện các shortcut này. Có test-y để chấm điểm là đúng;
chỉ truyền test-X vào predict, dùng test-y sau đó để tính metric.

Generator `traffic-behavior.v3` giữ giới hạn lab, thay số client bằng 3–4 ở
mọi lớp, dùng dải tốc độ có giao nhau, nhịp nghỉ/burst biến thiên ở cả hai vai
trò, cho hai vai trò dùng chung các kiểu truy cập/static/query/đăng ký và
UA override trên Node. Vai trò vẫn do người vận hành chỉ định trong manifest.
Đợt batch đảo thứ tự kịch bản để giảm ảnh hưởng của vị trí khởi động/warmup.
Mọi số feature tiếp tục được đo từ Gateway; không sửa CSV để hạ điểm model.
Lệnh thu ngắn/dài phía dưới giữ nguyên. Thu mới được ghi phiên bản riêng;
dữ liệu cũ vẫn giữ và có cảnh báo khi trộn nhiều phiên bản generator.

Mỗi lần prepare-training tự ghi `dataset-diagnostics.json`: phân bố từng
feature theo lớp, hằng số theo lớp, vector trùng và các phiên bản generator.
Đọc cùng quality-report trước khi train. Qua cổng số lượng/coverage chưa đủ
để kết luận tổng quát hóa tốt.

Kiểm tra trực tiếp thư mục training đã xuất hoặc ZIP batch, không cần phát tải:

```powershell
python scripts/audit-training.py "C:\Downloads\batch.zip" ".local-backups/audit/new-report.json"
```

Đường dẫn ZIP phải là file thực trên máy, output phải là file mới. Script đọc
X/y/groups/reference, kiểm tra schema và trùng dữ liệu, ghi min/median/max theo
lớp. Nếu Python có numpy và scikit-learn, nó chạy thêm cây sâu 3 tầng, từng
feature riêng và thử tráo nhãn train. Nếu thiếu, báo rõ baseline chưa chạy;
có thể cài bằng `python -m pip install numpy scikit-learn`. Các thư viện Python
này chỉ dùng audit tùy chọn, web/collector vẫn chạy bằng các công cụ bên dưới.
Không dùng lại bộ test đã xem để tinh chỉnh generator rồi coi đó là test cuối;
cần giữ một đợt thu độc lập với cấu hình/workload mới cho đánh giá cuối cùng.

## Thu dữ liệu và chuẩn bị train — collector v2

CSV v2 đo lại theo định nghĩa trong `docs/FEATURE_SPEC.md`: GREASE tính theo
request; query dùng HMAC thay vì cờ có/không; stream H2 đếm từ HEADERS; IAT và
độ trễ upstream toàn body dùng **giây**. Không trộn CSV v1 với v2. Dữ liệu cũ
được giữ nguyên để đối chiếu, không tự gán nhãn hay điền số0 cho chỗ thiếu.

Máy mới chạy `scripts/team-live.ps1` một lần để chuẩn bị dependencies/DB/cert.
Nếu đang mở Live đăng ký thật, dừng phiên đó trước khi thu (đăng ký vẫn được giữ):

```powershell
node scripts/dashboard-live.cjs stop --team-db
```

**Chạy thử ngắn** cả4kịch bản, tạo3nhóm Gateway độc lập:

```powershell
node scripts/collect-dataset.cjs --sessions=3 --seconds=20 --seed=1
```

**Đợt thu mục tiêu** theo số lượng trong báo cáo:

```powershell
node scripts/collect-dataset.cjs --sessions=25 --seconds=180 --seed=100
```

Lệnh thứ hai chạy khoảng **5 giờ cộng thời gian khởi động**; không tự chạy khi
build/mở web. Mỗi nhóm tự mở test Live mới, chạy4kịch bản, dừng và dọn fixture.
Chỉ ghi `dacn2_test`, không đăng ký vào DB chính. Tối đa4client,20thao tác/giây,
300giây/kịch bản,30nhóm/lệnh. Ctrl+C yêu cầu dừng và dọn các tiến trình do lệnh
đó tạo; các phiên đã hoàn thành được giữ lại. Không tự dừng phiên Live của người
khác. PostgreSQL Docker phải đang chạy, các cổng Live phải trống.

Mỗi kịch bản có Chrome và Node HTTP/2 (mặc định `--engine=mixed`), dùng địa chỉ
nguồn loopback riêng **thật**. Chrome qua tunnel CONNECT chỉ tới Gateway local:
TLS vẫn kết thúc tại Gateway, không giả IP bằng X-Forwarded-For. Calibration
client chuẩn thực hiện trước T0 và được giữ riêng; unknown fingerprint không
được tự coi là khớp. Luồng thay đổi giữa truy cập API, query, HTML và CSS/JS/SVG
do Gateway lab phục vụ. Bot có cả mẫu API và crawling tài nguyên; vai trò và
engine đều được ghi ngoài vector feature. Đây là các kịch bản lab có kiểm soát,
không chứng minh bão hoà hay DDoS thực tế ở150–450RPS.

Raw logs/CSV từng lượt nằm trong `.local-backups/traffic/traffic-UUID/dataset/`.
Nhật ký điều phối và bản chuẩn bị train ở
`.local-backups/traffic-batches/batch-UUID/`. Có thể kiểm tra lại corpus bằng:

```powershell
node scripts/prepare-training.cjs .local-backups/traffic .local-backups/training/my-first-review
```

Output phải là thư mục mới. Xem `quality-report.json`: lệnh trả exit1 nếu
`ready:false`; đó là **dữ liệu chưa đạt**, không phải đã train thành công.
Receipt liệt kê các nguồn/dòng bị loại, feature thiếu, số phiên, số cửa sổ,
tỷ lệ browser hợp lệ, biến thiên feature và nhóm train/validation/test.
Ngưỡng v2 yêu cầu ≥25nhóm Gateway độc lập, ≥2400cửa sổ đủ điều kiện, đủ4lớp
trong mỗi tập, ≥2engine và ≥2IP quan sát mỗi lớp, ≥50%request hợp lệ từ Chrome,
và cả12feature có biến thiên. Các ngưỡng này là cổng kiểm tra lab, không phải
bằng chứng đạt F1/FPR trong báo cáo; dải giá trị giả thuyết không bị ép vào data.

Chỉ khi đạt cổng kiểm tra mới có `train-X.csv`, `train-y.csv`,
`validation-X.csv`, `validation-y.csv`, `test-X.csv`, `test-y.csv` và metadata
nhóm đi kèm. X chỉ chứa12feature đúng thứ tự; y dùng0Normal/1Flash/2DDoS/3Mixed.
`schema.json` ghi thứ tự, đơn vị và label map. `markov-reference.json` chỉ học
từ Normal trong **nhóm train**; không dùng fixture hoặc validation/test.
Nếu làm GroupKFold/SMOTE sau này, cần fit lại Markov/preprocessing/resampling
riêng trong từng training fold; không tái dùng reference của toàn train cho CV.

Các nguồn lỗi, thiếu nhãn, v1, thiếu capture hoặc sai hash bị loại có ghi lý do.
Cửa sổ rỗng/partial/thiếu feature không vào X. Chỉ có request tài nguyên tĩnh
thì `t_up` thiếu là đúng vì không gọi backend; không điền latency giả.
IP loopback còn khác LAN/Internet; định nghĩa client theo peer IP không phân biệt
người dùng chung NAT. Cần bổ sung thử nghiệm độc lập/đa dạng tải và đánh giá model
trước khi công bố khả năng phân biệt Flash Crowd/DDoS ngoài phạm vi lab này.

## Tạo traffic bốn kịch bản và lưu CSV

Terminal thứ nhất, từ thư mục dự án:

```powershell
node scripts/dashboard-live.cjs --test-db --traffic-lab --no-browser
```

Chờ báo DEMO TRỰC TIẾP. Terminal thứ hai chạy từng lệnh:

```powershell
node scripts/generate-traffic.cjs Normal
node scripts/generate-traffic.cjs Flash_Crowd
node scripts/generate-traffic.cjs Pure_L7_DDoS
node scripts/generate-traffic.cjs Mixed_Traffic
```

Mỗi lệnh mặc định chạy20giây, dùng Chrome headless và Node HTTP/2.
Mỗi kịch bản có3–4client; Mixed có2hợp lệ và1–2tấn công. Mọi vai trò có nhịp
nghỉ/burst và có thể truy cập API/static/query/đăng ký fixture. Mỗi lượt có thư mục riêng dưới
`.local-backups/traffic/traffic-UUID/`, gồm `manifest.json`,
`ground-truth.jsonl` và `dataset/windows.csv` cùng event nguồn để replay.

Điều chỉnh thời lượng, trần dispatch và seed:

```powershell
node scripts/generate-traffic.cjs Mixed_Traffic --seconds=60 --rps=8 --seed=42
```

Trần dispatch là tổng số thao tác/giây, tối đa20. Thời lượng5–300giây,
tối đa4client/inflight của generator. Think-time hoặc client bận có thể làm
goodput thấp hơn trần; manifest ghi số thao tác bị bỏ lượt, lỗi và HTTP status.
Chỉ Gateway cố định127.0.0.1:18444 và DB test được phép. Mở Chrome demo thủ công
cùng lúc sẽ tạo event riêng trong Live, nhưng CSV generator chỉ chọn request
đối soát được bằng request ID của chính generator.

Dừng generator bằng Ctrl+C, hoặc terminal khác:

```powershell
node scripts/generate-traffic.cjs stop
```

Generator đóng các context/browser của nó. Khi đã chạy xong, dừng Live để dọn
fixture test:

```powershell
node scripts/dashboard-live.cjs stop
```

CSV dùng12feature hiện có. Nhãn biểu thị kịch bản do người vận hành chọn, có
ground truth cấp request lưu riêng. Thiếu request ID/không ghép được event thì
dataset để trống nhãn và ghi incomplete. Markov fixture của Live không được
chép vào CSV generator; l_markov chờ bảng tham chiếu train-only.
Các lượt này là pilot local với IP nguồn loopback riêng và biến thiên query/static.
Dùng nhiều phiên độc lập và kiểm tra chất lượng trước khi
thu đại trà. Khi chia train/test, nhóm theo `split_group_id` (phiên Gateway gốc);
để có nhóm độc lập, dừng rồi mở Live mới giữa các phiên thu. Loại cửa sổ partial
khỏi tập train chính hoặc xử lý riêng theo đặc tả.

## Clone và chạy Live giống máy tác giả (Windows)

Chuẩn bị **đầy đủ một lần** trên máy nhận source:

1. **Windows 10/11 và PowerShell**. Hướng dẫn này dành cho Windows.
2. **Git for Windows** để clone/pull: https://git-scm.com/downloads/win.
   Nếu nhận ZIP thì không cần Git để chạy, nhưng không dùng được `git pull`.
3. **Node.js >=22.19.0 kèm npm**, thêm vào PATH khi cài: https://nodejs.org/en/download.
4. **Go >=1.27.3**, bộ cài Windows MSI, thêm vào PATH: https://go.dev/dl/.
   Cần Go trên Windows vì Gateway Live được build/chạy trực tiếp trên host.
5. **Google Chrome**, cài cho mọi người dùng ở
   `C:\Program Files\Google\Chrome\Application\chrome.exe`:
   https://www.google.com/chrome/. Bản chỉ cài trong AppData chưa được runner tìm.
6. **Docker Desktop kèm Compose v2**: https://docs.docker.com/desktop/setup/install/windows-install/.
   Hoàn tất yêu cầu WSL2/virtualization theo bộ cài, khởi động lại nếu được yêu cầu.
   Mở Docker Desktop, chờ engine sẵn sàng và chọn **Linux containers**.
7. **Đóng rồi mở lại PowerShell** sau khi cài để nhận PATH. Cần mạng để tải image,
   npm dependencies và Go modules/toolchain; không dùng offline cho lần đầu.

Không cần cài PostgreSQL Windows, NestJS CLI, Vite, OpenSSL, Python, K3s hay
AI để chạy bản Live này. Script tự cài dependencies dự án và chuẩn bị DB/env/cert;
không xin `.env`, mật khẩu hay chứng chỉ từ máy tác giả.

Kiểm tra cài đặt một lượt (sau khi clone):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\team-live.ps1 -CheckOnly
```

Lệnh này chỉ kiểm tra, không cài dependencies, tạo env hoặc khởi động container.
Nó liệt kê cùng lúc các công cụ thiếu, sai phiên bản, Chrome sai vị trí hoặc
Docker chưa sẵn sàng. Trước khi chạy Live, giữ các cổng5173/13001/18444 trống;
cổng15433 dành cho PostgreSQL Compose (không chạy DB khác chiếm cổng này).

Sau khi chuẩn bị đủ, mở PowerShell:

```powershell
git clone https://github.com/nguyenquanghuy12052005/DACN2.git
cd DACN2
powershell -ExecutionPolicy Bypass -File .\scripts\team-live.ps1
```

Script cài thư viện từ lockfile, tạo `.env.team` và certificate riêng nếu chưa
có, khởi động **chỉ PostgreSQL Docker**, rồi chạy cùng bản Live native như máy
tác giả: Chrome → HTTPS Gateway18444 → NestJS13001 → PostgreSQL15433.
Không cần PostgreSQL Windows hoặc `backend/.env`; không sao chép secret của tác giả.
Dùng cửa sổ Chrome lab tự mở để đăng ký tại `/demo` và xem nhật ký/fingerprint
thật tại `/dashboard`. Không có AI, dataset collector hay autoscaling trong bản này.

Nếu đã bật Docker preview bằng `team.ps1 start`, chạy `team.ps1 stop` trước để
giải phóng cổng5173. Ctrl+C dừng Live; PostgreSQL Docker vẫn chạy và giữ đăng ký.
Muốn dừng DB, chạy `powershell -ExecutionPolicy Bypass -File .\scripts\team.ps1 stop`.
Không xoá volume. Dữ liệu Docker của mỗi máy là riêng; không có đăng ký của tác giả.

Những lần sau có thể dùng `node scripts/dashboard-live.cjs --team-db` khi database
Docker còn chạy và dependencies đã cài. Sau `git pull`, dùng lại `team-live.ps1` để
đồng bộ thư viện. Máy tác giả vẫn dùng `node scripts/dashboard-live.cjs` với DB5432.
Lỗi mật khẩu với volume cũ cần đối chiếu `.env.team` gốc, không tạo mật khẩu mới hay
xoá DB để thử lại. Quy trình máy mới này chưa được diễn tập end-to-end; xem PROGRESS.

## Nhận dự án và chạy bằng Docker (Windows)

Yêu cầu: Git, Docker Desktop đang chạy Linux containers, PowerShell và mạng
để tải image/dependencies lần đầu. Không cần cài Node/Go/PostgreSQL trên host.
Sau khi clone Git hoặc giải nén gói source, mở PowerShell tại thư mục dự án:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\team.ps1 start
```

Lần đầu script tạo `.env.team` với mật khẩu riêng và certificate lab riêng
trong `gateway/.team-tls/`, rồi build/start4service. DB mới tự tạo role,
2database và5môn qua `backend/database/team-init.sql`. DB của mỗi thành viên
nằm trong volume riêng trên máy họ; không có dữ liệu đăng ký/secret của máy gốc.
Không dùng volume có sẵn từ dự án khác. Nếu đổi mật khẩu sau khi DB đã tạo,
phải đồng bộ role DB riêng; sửa env không tự đổi mật khẩu trong volume.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\team.ps1 status
powershell -ExecutionPolicy Bypass -File .\scripts\team.ps1 logs
powershell -ExecutionPolicy Bypass -File .\scripts\team.ps1 stop
```

Stop giữ dữ liệu. Không dùng `down -v` trừ khi chủ động muốn xoá DB local.
Mở http://127.0.0.1:5173/dashboard. Docker backend:13002; HTTPS Gateway:18445;
PostgreSQL:15433. Nếu5173đang bận, dừng demo native trong terminal của nó.

**Trạng thái bàn giao:** API Gateway→backend→DB đã được người dùng xác minh
đọc/ghi/giữ đăng ký qua restart. Dashboard Docker hiện là preview có nhãn mẫu;
Live/đăng ký/fingerprint trong dashboard Docker chưa nối. Bản native đầy đủ hơn
vẫn chạy qua scripts/dashboard-live.cjs trên môi trường Windows đã cấu hình.
AI/dataset/autoscaling chưa triển khai. Đây là source và môi trường để nhóm
làm tiếp, chưa phải bản demo tích hợp toàn bộ. Bộ setup máy mới chưa được chạy
rehearsal trong phiên đóng gói; không coi các bước chưa chạy là PASS.

Mỗi người sửa source trong bản clone, chạy lại lệnh start để rebuild, commit và
push branch riêng. Không gửi node_modules, env thật, cert/key hoặc volume DB.
Certificate tự ký chỉ dùng lab; Chrome có thể báo chưa tin cậy. Hướng dẫn mở
Chrome lab native không tự áp dụng cho container. Không tắt kiểm tra TLS toàn cục.


Status (2026-11-01): **M1 complete in the controlled local lab scope.** HTTPS/H2 Gateway → one K3s backend Pod → Windows PostgreSQL, test-DB writes/races/recovery and one-Pod read benchmark verified. C_work319req/s for the recorded500m/192Mi read profile, with20%headroom; saturation not reached at400RPS. M2 feature/window collector/dataset remains next. HostedCI and academic acceptance questions remain; see [current work](tasks/current.md).

The planned system uses a Go HTTPS Gateway, Python/FastAPI ML control plane, and NestJS/PostgreSQL backend on K3s. It distinguishes Normal, Flash Crowd, Pure L7 DDoS, and Mixed Traffic; applies per-client mitigation; and scales backend Pods from measured admitted RPS. Prometheus/Grafana expose actual behavior.

## Chạy demo đang dùng

Từ `D:\DACN2` chạy `node scripts/dashboard-live.cjs`. Script tự mở Chrome lab,
chạy Vite + Gateway + NestJS native; PostgreSQL Windows cần có sẵn. Đăng ký vào
`dacn2` được giữ sau khi dừng. Đây chưa phải đường K3s/AI/autoscaling.
Dừng bằng Ctrl+C hoặc `node scripts/dashboard-live.cjs stop`.
Xem [hướng dẫn dashboard](dashboard/README.md) và [triển khai/phục hồi](docs/DEPLOYMENT.md).

## Bản đồ code: đọc file nào trước?

```text
DACN2/
├─ dashboard/               Giao diện React và bộ nối log trực tiếp
│  ├─ src/app/              Khung trang, điều hướng, theme, nguồn Live/Mock
│  ├─ src/pages/            Các màn hình đăng ký, tổng quan, mô phỏng
│  ├─ src/components/       Thành phần giao diện dùng lại
│  ├─ src/features/         Kết nối Live và danh mục feature model
│  ├─ src/mocks/            Dữ liệu mẫu có nhãn, không phải dữ liệu train
│  ├─ src/styles/           Kiểu giao diện chung và bố cục gọn
│  ├─ src/tests/            Kiểm thử component React
│  ├─ server/               Đọc log Gateway, kiểm tra dữ liệu, phát SSE cho UI
│  ├─ e2e/                  Kiểm thử giao diện mẫu bằng Chrome
│  └─ e2e-live/             Kiểm thử luồng thật, chỉ ghi dacn2_test
├─ gateway/                 Go: HTTPS, reverse proxy, TLS/H2 fingerprint, telemetry
├─ backend/                 NestJS: API môn học, đăng ký và giao dịch PostgreSQL
│  ├─ src/                  5 file ứng dụng
│  ├─ database/migrations/  SQL tạo bảng, seed và sửa dữ liệu đã có
│  └─ test/                 Unit/E2E và fixture riêng
├─ scripts/                 Các lệnh vận hành được gọi từ thư mục gốc
│  ├─ lib/                  Hàm dùng chung, không chạy trực tiếp
│  └─ tests/                Kiểm thử hàm dùng chung, không bật cluster
├─ kubernetes/              Manifest triển khai backend lên K3s
├─ docs/                    Đặc tả, kiến trúc, cách chạy và bằng chứng tiến độ
├─ tasks/current.md         Tracker công việc duy nhất
└─ .local-backups/          Backup/evidence/công cụ local, không đưa lên Git
```

Luồng đọc code từ thao tác người dùng tới database:

1. **`scripts/dashboard-live.cjs`** bật/tắt các dịch vụ riêng của demo, chọn DB,
   tạo phiên và mở Chrome. **`scripts/lib/dashboard-data.cjs`** chọn môn ổn định
   trong DB chính hoặc tạo/dọn fixture ở DB test.
2. **`dashboard/src/pages/Demo.tsx`** nhận thao tác chọn môn/đăng ký;
   **`src/features/live.ts`** gửi HTTPS tới Gateway và nhận snapshot qua SSE.
3. **`gateway/main.go`** nối các thành phần, mở HTTPS;
   **`config.go`** kiểm tra địa chỉ/cấu hình;
   **`browser_lab.go`** giới hạn origin, token phiên, môn được phép và tần suất.
4. **`gateway/telemetry.go`** reverse proxy tới backend, tạo request ID, ghi
   status/latency/lỗi. **`ja4.go`** tính4biến thể JA4;
   **`h2_initial.go`** đọc SETTINGS; **`h2_frames.go`** đọc frame/HPACK có giới hạn;
   **`h2_live.go`** quản lý observer và connection ID;
   **`akamai.go`** tạo chuỗi/hash fingerprint H2.
5. **`backend/src/main.ts`** khởi động NestJS;
   **`app.module.ts`** nối controller/service;
   **`courses.controller.ts`** định tuyến và kiểm tra input;
   **`courses.service.ts`** đọc môn, đăng ký có transaction/chống trùng/hết chỗ;
   **`database.service.ts`** quản lý pool PostgreSQL.
6. **`dashboard/server/live-adapter.cjs`** lọc log và nối request với fingerprint,
   phát snapshot SSE. **`src/pages/Overview.tsx`** hiển thị số liệu/nhật ký;
   **`src/components/FingerprintPanel.tsx`** giải thích fingerprint;
   **`src/features/model-features.ts`** mô tả12feature dự kiến, chưa tính/train.

Các script lab có mục đích riêng:

- **`scripts/backend-lab.cjs`** vận hành backend trong K3s.
- **`scripts/m1-integration.cjs`** kiểm chứng Gateway→Pod→DB, lỗi và phục hồi.
- **`scripts/benchmark-m1.cjs`** đo tải lab có giới hạn; không phải lệnh demo UI.
- **`scripts/lib/lab-command.cjs`** chạy tiến trình con có timeout và che secrets.
- **`kubernetes/backend.yaml`** khai báo namespace, Deployment và Service.

File `*_test.go`, `*.test.cjs`, `*.spec.ts(x)` là kiểm thử, không phải code dư.
Go giữ source và tests cạnh nhau theo thông lệ package; không tách mỗi file thành
một folder. `node_modules` là thư viện đã cài; `dist` là bản build tạo lại được.
Env thật/cert/key, backup DB, captures và evidence phải được giữ riêng, không commit.
**Chưa có service AI hay collector dataset**; chưa tạo folder rỗng cho phần chưa làm.

## Start here

1. Read the [master plan](DACN2_PROJECT_MASTER_PLAN.md) for scope and M0–M6 milestones.
2. Read [current work](tasks/current.md) for actual status and open questions.
3. Follow [agent instructions](AGENTS.md), [quality constraints](CONSTRAINTS.md), and [skill routing](docs/SKILL_ROUTING.md).
4. Continue using [architecture decisions](docs/ARCHITECTURE.md) and the [session checkpoint](docs/PROGRESS.md).

Primary lab journey: start the controlled backend/Gateway, run legitimate traffic, introduce authorized mixed traffic, observe classification/mitigation/scaling, stop generators, and verify cooldown/cleanup. Intended operators are the project team/evaluators; external user needs and feedback are not validated.

## Actual evidence

M1 Pod demo commands from `D:\DACN2` (project tools/private kubeconfig and existing
WindowsPG required): `node scripts/backend-lab.cjs verify` deploys/checks then stops;
`node scripts/backend-lab.cjs start` leaves lab running explicitly; `stop` stops it.
The retained lab has one backendPod and loopbackNodePort13000. Gateway can target
it with `DACN2_UPSTREAM_URL=http://127.0.0.1:13000`; optional
`DACN2_LISTEN_ADDR=127.0.0.1:18443` keeps a separate smoke instance. Defaults remain
native3000/8443; only explicit HTTP loopback origins/listeners accepted. Full
procedures/results are in [DEPLOYMENT](docs/DEPLOYMENT.md). Startup initContainer
waits for DB DNS to avoid cold-cluster EAI_AGAIN; apphealth does not continuously
check DB. This is a lab workload, not public/authenticated production service.

- The [backend](backend/README.md) implements health, course list/detail, and concurrency-safe course registration using PostgreSQL transactions. API behavior is documented in the [API contract](docs/API_CONTRACT.md).
- Latest recorded backend checks: ESLint/build PASS, 8 unit tests and 9 E2E tests PASS. These are local results, not CI or deployment evidence.
- [Backend CI](.github/workflows/backend-ci.yml) runs install, isolated PostgreSQL setup, lint/build/unit/E2E and compiled health smoke. Open GitHub → Actions → Backend CI after pushing the workflow; no hosted CI result is claimed yet.
- Clean setup verified on 2026-10-29 using an isolated PostgreSQL volume and a clean backend source copy with `npm ci`: role/password, migrations, tests and compiled-backend health/list/detail all passed. This verifies setup on the existing Windows/Docker host, not prerequisite installation on another machine.
- Local PostgreSQL 17 now runs directly on Windows at 127.0.0.1:5432; the backend binds to 127.0.0.1:3000. Docker's former database on 15432 is stopped and retained for recovery. Migration evidence is in [checkpoint](docs/PROGRESS.md).
- Report.pdf is present; its contents were not independently reconciled during this Markdown review.
- HTTPS Go Gateway, four JA4 variants, bounded H2/HPACK/Akamai extraction and request telemetry verified with fixtures/independent captures. k3d/K3s and backendDeployment/Service are installed and retained stopped. Actual Pod DB and Gateway paths, scoped testDBwrites/concurrency/recovery and bounded benchmark have evidence. Dataset/model/inference/autoscaling/monitoring remain; training planned on Colab, full-lab resource feasibility unverified.

## Run the local backend

Backend là API tạo tải đọc/ghi DB cho lab, gồm **5 file nguồn**; xem [bản đồ file và cách chạy](backend/README.md). Phát hiện/chặn DDoS nằm ở Gateway/AI. Không phát triển thêm nghiệp vụ quản lý sinh viên, tài khoản hay frontend.

Prerequisites: Node.js/npm (last verified: Node 20.20.2/npm 10.8.2), PostgreSQL 17 on Windows, and PowerShell. Docker Desktop is no longer required to run the local backend. No cluster is required for this slice.

See [Windows database setup](backend/README.md#windows-postgresql-current-local-setup) for the current machine and recovery instructions. Root [.env.example](.env.example) is only for the optional Docker alternative; [backend/.env.example](backend/.env.example) configures the application role on port 5432. Keep real .env files out of Git. A new machine must provision its roles/databases before application startup; the older Docker bootstrap remains documented separately.

For an already provisioned installation, from the repository root:

```powershell
Set-Location .\backend
npm ci
npm run start:dev
```

The PostgreSQL Windows service must be running. Do not start the old Docker database for normal local development.

In another terminal, `Invoke-RestMethod http://127.0.0.1:3000/health` should return HTTP 200. See the [backend guide](backend/README.md#checks) for course smoke checks, unit/E2E tests, build and stop commands. E2E uses the separate `dacn2_test` database. Registration accepts synthetic lab codes; authenticated user identity is not implemented.

## Run the local Gateway

With the backend running on Windows PostgreSQL, stop an older Gateway in its terminal
with Ctrl+C before restarting. From a separate PowerShell terminal:

```powershell
Set-Location D:\DACN2\gateway
Remove-Item Env:DACN2_TLS_KEYLOG -ErrorAction SilentlyContinue
go run .
```

Existing ignored `cert.pem`/`key.pem` are required. GET `https://127.0.0.1:8443/health`
from the established lab client. A new HTTP/2 TLS connection produces one
`H2 observation` JSON event with metadata/pseudo-header names; normal HTTP/1.1
requests produce no H2 event. Complete supported metadata includes `akamai` with
`format`, `text` and `md5`. Missing/unsupported observations have `akamai: null`
with `akamai_reason`; `headers_observed` alone does not guarantee a fingerprint.
One isolated Chrome headless session passed independent TShark metadata/Node hash
comparison (35 packets/0 drop, health200); see checkpoint for evidence and limits.
ClientHello logs include JA4, JA4_r, JA4_o and JA4_ro; original variants preserve
wire order and may change across browser sessions. Stop with Ctrl+C.

Gateway-owned `GET /gateway/health` returns `service=dacn2-gateway` without contacting
the backend; `/health` still returns backend health through the proxy. HEAD on local
health returns200 without a body; other methods return405 with Allow GET, HEAD.
After restarting with M1-04 code, each handled HTTP request emits one JSON
`gateway_request` line (stdout) with generated X-Request-ID, connection ID, peer IP,
bounded route, latency_ms, committed status/body bytes and classified errors.
Incoming forwarding/request-ID headers are not trusted; no raw query/body/header
values are recorded in these events. See [API contract](docs/API_CONTRACT.md) for
status/null/error semantics and the difference between liveness and backend health.
No TLS session keys are logged unless DACN2_TLS_KEYLOG is explicitly set.

To verify observer code without the real backend, from gateway:

```powershell
go test -run 'TestLiveH2|TestH2|TestTLSReadWrapperProxy|TestGatewayHealth|TestTelemetry' -v -count=1 -timeout 30s .
```

Tests use temporary loopback servers and clean them up; the silent-peer test takes
about two seconds. See [feature contract](docs/FEATURE_SPEC.md) for limits/evidence.

## Delivery boundaries

Traffic generation is restricted to explicitly authorized isolated lab targets, with bounded load/duration/resources, emergency stop, and cleanup.

The master plan targets a reproducible capstone lab demo. Production deployment and real-user validation remain separate unfulfilled quality goals under CONSTRAINTS.md. Academic acceptance and the mandatory 12-feature scope remain open in tasks/current.md; lab evidence must not be reported as production or real-user validation.
## Chuẩn bị dataset v6 và train trên Colab

### Pilot Normal nhanh trên Windows

Mở hai PowerShell tại thư mục dự án. Trong cửa sổ đầu chạy
`node scripts/pilot-dataset.js start` (thêm `--team-db` nếu dùng DB team).
Chờ dashboard mở rồi thao tác trên Chrome lab khoảng 30–60 giây, gồm vài lượt
xem danh sách hoặc chi tiết môn trong cùng 5 giây. Trong cửa sổ thứ hai chạy
`node scripts/pilot-dataset.js finish` và nhập số thứ tự request của bạn, ví dụ
`1,2,3`. Script chỉ dừng phiên pilot của chính nó, xác nhận cleanup test DB,
rồi tự tạo catalogue, nhãn, CSV và báo cáo trong `.local-backups/dataset-pilots/`.
Giữ cửa sổ đầu mở đến khi `finish` xác nhận đóng capture. Pilot này đo độ phủ
cho Normal, sau đó dùng workflow dưới đây cho catalogue nhiều phiên.
Khi PID trong khóa dashboard đã dừng, `start` tự lưu khóa thành file
`*.stale.lock` rồi tiếp tục. Nếu PID còn chạy, `start` giữ nguyên khóa.

### Chuẩn bị catalogue nhiều phiên

Để tự xuất ZIP **giả lập 100 dòng** kiểm tra notebook, chạy các lệnh PowerShell
dưới đây ở gốc dự án. Bộ fixture chia 80:10:10 theo thứ tự train, validation,
test (80/10/10 dòng cho fixture 100 dòng).
Từng tập có cả bốn nhãn với số lượng lệch nhau.

```powershell
$env:DACN2_PILOT_FIXTURE_ROWS = '100'
$env:DACN2_PILOT_TEST_ZIP = Join-Path $PWD '.local-backups/pilot-100-colab.zip'
New-Item -ItemType Directory -Force .local-backups | Out-Null
node --test scripts/tests/dataset-v6.test.cjs
```

Khi test PASS, nạp `pilot-100-colab.zip` vào notebook với `ALLOW_PILOT = True`.
Đặt `DACN2_PILOT_FIXTURE_ROWS = '1000'` và đặt tên ZIP riêng để tạo 1.000 dòng
theo cùng tỷ lệ. Notebook hiển thị accuracy theo nhãn (đúng trên tổng mẫu thật)
và ghi lại số đúng, số mẫu cùng tỷ lệ trong `metrics.json`.
Nếu chạy lại, chọn tên ZIP mới. File cũ được giữ nguyên. Fixture này dành cho
kiểm tra đường chạy và đọc kết quả khi lệch lớp.

Trong fixture cập nhật, các cửa sổ có nhịp và chuỗi route thay đổi. Một số cửa
sổ khác nhãn cố ý giữ dữ liệu giống nhau để kiểm thử kiểm soát chồng lấn.
`quality-report.json` ghi số vector trùng chính xác 12 feature với lớp khác,
kèm ví dụ session và thời điểm. Nếu toàn bộ một lớp tấn công trong bất kỳ
tập nào trùng với lớp hợp lệ, script giữ CSV kiểm toán và chặn xuất tập train.
Notebook kiểm tra lại để phát hiện ZIP cũ. Đọc số cửa sổ DDoS phát hiện được và số
cảnh báo nhầm trước khi xem accuracy.

Collector v6 và notebook cũng chặn vector giống đủ 12 feature giữa các tập,
kể cả khi nhãn hoặc mã nguồn capture khác nhau. Báo cáo collector giữ ví dụ
partition, session và thời điểm để truy vết. Fixture xuất từ các profile sự kiện
riêng cho từng tập và giữ mẫu khó trong cùng tập. Với đánh giá thật, giữ riêng
cả nhóm Gateway, thiết bị, mạng và họ kịch bản. Nếu dùng biến thể từ một mẫu gốc
để tăng dữ liệu, tất cả biến thể cùng nguồn thuộc train. Tạo biến thể sau khi chia
tập và lưu mã nguồn gốc để đối soát.

Trước khi thu hàng triệu dòng, chạy cổng kiểm tra này trên từng đợt nhỏ. Khi
gộp đợt, kiểm tra lại xung đột trên toàn bộ dữ liệu bằng cách phân bucket theo
hash của bộ 12 giá trị và đối chiếu vector đầy đủ trong cùng bucket. Giữ phép
chia Gateway/thiết bị/mạng toàn cục và fit Markov một lần từ Normal train,
sau đó dùng cùng bảng Markov để tính feature cho mọi shard. Đo độ phủ, số nhóm
và số mẫu theo lớp, kiểm tra phân bố các feature quan trọng bị lệch theo máy
hoặc công cụ, rồi thực hiện một lượt holdout độc lập. Pipeline CSV/ZIP hiện
tại giới hạn 1.000 phiên mỗi catalogue và 256 MiB dữ liệu giải nén trong
notebook. Cần pipeline chia shard, kiểm toán hợp nhất và đo RAM/thời gian
trước khi dùng quy mô hàng triệu dòng.

Ở quy mô một triệu cửa sổ, xây chỉ mục ngoài RAM bằng phân bucket hash hoặc
external sort theo vector chuẩn hóa và đối chiếu giá trị đầy đủ. Lưu manifest
split bất biến theo nhóm nguồn để giữ bản gốc và mọi biến thể trong cùng tập.
Thêm kiểm toán gần trùng theo khoảng cách có scale fit từ train và kiểm tra
theo nhóm thu để phát hiện các cụm gần như bản sao dù đã qua chốt trùng chính xác.
Giữ thống kê độ phủ và sai số theo lớp trên holdout độc lập.

Để chạy thử Colab trước đợt thu lớn, dùng Python 3 trên PATH và chạy từ gốc dự án:

```powershell
node scripts/collect-dataset-v6.cjs .local-backups/pilot-catalogue.json .local-backups/v6-pilot-colab --pilot
```

Catalogue pilot cần đủ bốn nhãn trên các cửa sổ đủ điều kiện của từng tập
`train`, `validation`, `test`, với Gateway, thiết bị và mạng tách biệt giữa
các tập. Giữ phiên máy ngoài dành cho đánh giá mù ngoài catalogue này. Có thể
dùng lại capture Normal đã thu bằng lệnh start/finish. Đường dẫn trong catalogue
gốc của phiên cần được tính lại nếu chuyển catalogue sang thư mục khác.
Khi báo `ready:true`, tải `pilot-colab.zip` lên notebook, bật `ALLOW_PILOT = True`
và giữ `EVALUATE_BLIND_HOLDOUT = False`. Điểm từ lượt này dùng để kiểm tra pipeline.
Lệnh chuẩn bị final vẫn áp dụng các ngưỡng đầy đủ và bỏ cờ `--pilot`.

Chạy `node scripts/collect-dataset-v6.cjs catalogue.json <thu-muc-moi>` sau khi đã
thu các phiên Gateway v2. Script đọc capture offline. Đường dẫn tương đối trong
catalogue được tính từ thư mục chứa catalogue.

```json
{
  "schema": "dacn2-dataset.v6",
  "sessions": [
    {
      "capture": "captures/normal-01/dataset",
      "truth": "labels/normal-01.jsonl",
      "mode": "baseline",
      "partition": "train",
      "gateway_group": "gateway-01",
      "device_group": "device-cohort-01",
      "network_group": "network-01"
    }
  ]
}
```

Mỗi capture cần `manifest.json` đã đóng và `events.jsonl`. Đặt
`fingerprint-profiles.json` của capture cạnh hai file đó nếu có. Một dòng JSONL
ground truth có dạng `{"request_id":"req-01","client_id":"participant-01","ground_truth":"legitimate","source":"human_observed"}`.
Lấy request ID từ phiên đã thu và nối với hồ sơ người tham gia hoặc hồ sơ
capture có nhãn. Các mã nhóm phải nhất quán khi cùng thiết bị hoặc mạng xuất
hiện nhiều phiên. Chọn `baseline`, `crowd` hoặc `challenge` theo hồ sơ thu.
Mỗi crowd cần một baseline cùng nhóm Gateway, thiết bị và mạng.

Catalogue một phiên dùng để kiểm tra pipeline. Khi `ready:false`, mở
`dataset.csv` và `quality-report.json` để xem dữ liệu pilot và lý do thiếu,
kể cả cửa sổ có fingerprint chưa được nhận diện. Khi `ready:true`, nén
`schema.json`, `markov-reference.json`, `dataset-diagnostics.json`,
`quality-report.json` và các bộ `*-X.csv`, `*-y.csv`, `*-groups.jsonl` của
`train`, `validation` và `test`. Gói riêng ba file `holdout-*` cho lượt
đánh giá cuối và thêm vào ZIP khi đã khóa cấu hình. Notebook
`scripts/train-xgboost-colab.ipynb` có biến `EVALUATE_BLIND_HOLDOUT` mặc định
tắt. Nếu bật, notebook đọc holdout và báo điểm, độ phủ, ablation và TreeSHAP
trên tập này. Giữ nguồn capture và ground truth chi tiết trong lab.
