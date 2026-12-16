# Hướng dẫn chạy và demo

Hệ thống gồm Gateway (Go), backend NestJS trên K3s, model AI phân loại traffic, tường lửa theo từng IP, tự tăng/giảm Pod và Grafana.
Mọi lệnh chạy trong máy ảo, tại thư mục `~/DACN2`, trừ phần [demo từ Windows](#4-demo-từ-windows-bằng-giao-diện).

> Chỉ phát traffic vào lab này. Bộ sinh bị giới hạn 20 thao tác/giây, 300 giây mỗi kịch bản, và chỉ gửi tới `127.0.0.1`.

Model mặc định là `models/dacn2-v8-12f` (12 feature). Muốn dùng lại model 30 feature, thêm `--model=models/dacn2-v6-client` vào `node scripts/dashboard-live.cjs`; hoặc đổi dòng `modelDir` trong file đó.

## 1. Chạy nhanh

```bash
cd ~/DACN2
scripts/defense-lab.sh up       # bật database, backend, Prometheus, Grafana
scripts/defense-lab.sh status   # kiểm tra
scripts/monitoring.sh open      # terminal riêng, giữ mở: Grafana tại http://127.0.0.1:3300
scripts/defense-lab.sh demo     # terminal khác: demo đủ 4 kịch bản, khoảng 6 phút
```

Cần chạy lại `up` sau mỗi lần khởi động lại máy ảo, vì PostgreSQL không tự bật.
Khi chưa có phiên demo, `status` báo `dacn2-controller down` và Grafana hiện "Đã dừng": đó là bình thường.

Nếu trình duyệt nằm trên máy khác, mở tunnel từ máy đó rồi vào cùng địa chỉ:

```bash
ssh -L 3300:127.0.0.1:3300 -L 5173:127.0.0.1:5173 USER@ĐỊA_CHỈ_MÁY_ẢO
```

| Địa chỉ | Nội dung | Có khi nào |
|---|---|---|
| http://127.0.0.1:3300 | Grafana, xem không cần đăng nhập | đang chạy `monitoring.sh open` hoặc `defense-lab.sh host` |
| http://127.0.0.1:5173/dashboard | Dashboard của dự án | đang có phiên (`demo`, `start`, `host`) |
| http://127.0.0.1:9090 | Prometheus | đang chạy `monitoring.sh open` |

## 2. Kịch bản demo chính

`scripts/defense-lab.sh demo` tự mở phiên, phát lần lượt 4 kịch bản, chờ hạ nhiệt, dọn dẹp rồi in bảng kết quả.

| Kịch bản | Ai gửi | Nên thấy gì trên Grafana |
|---|---|---|
| Normal | Ít người đăng ký học phần | Nhãn Normal, ít Pod, không có luật |
| Flash Crowd | Đông người thật cùng đăng ký | Tải tăng, **số Pod tăng**, không người nào bị từ chối |
| Mixed | Người và bot lẫn nhau | Chỉ bot bị giới hạn hoặc chặn, người vẫn dùng được |
| L7 DDoS | Toàn bot | Nhiều request bị từ chối, tải tới backend giảm |
| Hạ nhiệt | Không ai | Sau khoảng 1 phút, **số Pod giảm** dần về 1 |

Nên mở các hàng **Tổng quan**, **Tường lửa theo client** và **Auto-scale in/out**.

### Đọc bảng kết quả

| Cột | Ý nghĩa |
|---|---|
| `Human refused` | Request của người bị tường lửa từ chối. Càng gần 0 càng tốt |
| `Bot refused` | Request của bot bị từ chối, và số bot bị bắt |
| `1st bot refusal` | Bao lâu sau khi bắt đầu thì bot đầu tiên bị từ chối |
| `human p95` | 95% request của người nhanh hơn mức này |
| `Pods` | Số Pod sẵn sàng cao nhất |
| `AI states` | Số lần hệ thống ở từng trạng thái |

Ví dụ lượt chạy mặc định ngày 13/12/2026 (`--seed=1`):

```
Scenario        Human refused            Bot refused              1st bot refusal  human p95  Pods
Normal          0/173 (0/3 clients)      -                        -                5.3 ms     1
Flash_Crowd     0/460 (0/4 clients)      -                        -                4.4 ms     2
Mixed_Traffic   0/444 (0/2 clients)      158/226 (1/1 clients)    15.9 s           3.5 ms     3
Pure_L7_DDoS    -                        184/474 (2/4 clients)    9.6 s            -          3
```

Ở seed này 2 trong 4 bot DDoS không bị bắt. Muốn thấy chặn mạnh hơn, dùng `--seed=11` (lượt đo trước: từ chối 467/588 request bot DDoS).

Người và bot được chấm theo vai trò thật do bộ sinh ghi lại, không theo nhãn của AI.
Báo cáo đầy đủ nằm ở `.local-backups/ui-live/<mã phiên>/defense-report.json`; đường dẫn in ở dòng cuối.

### Tuỳ chọn

```bash
scripts/defense-lab.sh demo --seconds=30 --seed=11      # bản ngắn
scripts/defense-lab.sh demo --profile=hard --seed=21    # bot bắt chước hành trình của người
```

| Tuỳ chọn | Giá trị | Mặc định |
|---|---|---|
| `--seconds` | 20–300 giây mỗi kịch bản | 60 |
| `--seed` | số nguyên dương; cùng seed thì cùng cấu hình client | 1 |
| `--profile` | `standard` (cơ bản), `hard` (bắt chước người), `blind` (kiểu bot model chưa học) | `standard` |
| `--capacity` | số req/s mỗi Pod được nhận trước khi tăng Pod | 3 |
| `--clients` | 10–100 IP; bỏ trống thì có 3–4 IP | bỏ trống |
| `--crowd-evidence` | bật dấu hiệu "nhiều IP cùng một kiểu" | **tắt** |

## 3. Demo tấn công phân tán

Cùng một lượng tải nhưng chia cho 50 IP. Chạy hai lượt với cùng seed, lần lượt, không song song:

```bash
# Trước: chưa bật, bot lọt
scripts/defense-lab.sh demo --clients=50 --seconds=120 --seed=5001

# Sau: đã bật, bot bị chặn
scripts/defense-lab.sh demo --clients=50 --seconds=120 --seed=5001 --crowd-evidence
```

Kết quả đo ngày 13/12/2026, mỗi cấu hình một lượt, cùng seed 5001:

| | Chưa bật | Đã bật |
|---|---|---|
| Người bị từ chối (cả lượt) | 0/4595 request | 0/4695 request |
| Bot bị bắt, Mixed | 0/25 | 24/25 |
| Bot bị bắt, L7 DDoS | 0/50 | 48/50 |
| Request bot bị từ chối, L7 DDoS | 0/1908 | 1273/1929 |
| Bot đầu tiên bị từ chối, Mixed / DDoS | không có | 56 giây / 23 giây |

Hệ thống cần gom chứng cứ nên không chặn ngay. Giữ `--seconds=120` để kịp thấy.

Trên Grafana, xem đường **"Chặn do nhiều IP cùng kiểu"** ở biểu đồ "Client hoạt động và client có dấu hiệu bot".
Ở chế độ này nhãn AI thường vẫn là Normal, vì model chỉ học với 3–4 IP; việc chặn dựa trên hành vi lặp lại ở nhiều IP, không dựa trên nhãn.
Chỉ bật tuỳ chọn này khi demo tấn công phân tán; nó chưa được thử với người dùng thật.

## 4. Demo từ Windows bằng giao diện

Cần Node.js 22 trở lên, Google Chrome và OpenSSH (có sẵn trên Windows 10/11).

1. Trong máy ảo: `scripts/defense-lab.sh up`, rồi `traffic-app/pack.sh` để tạo `traffic-app/dist/DACN2-Traffic.zip`.
2. Chép file zip sang Windows và giải nén.
3. Nếu địa chỉ máy ảo khác mặc định trong `start.cmd`, mở Command Prompt tại thư mục `traffic-app` và chạy
   `set DACN2_VM=USER@ĐỊA_CHỈ_MÁY_ẢO` trước, rồi gọi `start.cmd` trong cùng cửa sổ. Nếu không thì nhấp đúp `start.cmd`.
4. Nhập mật khẩu máy ảo ở cửa sổ "DACN2 - may lab", chờ khoảng 30 giây đến khi ứng dụng báo "Đã nối máy lab".
5. Chọn kịch bản và bấm **Chạy**. Liên kết Grafana và Dashboard có ngay trong ứng dụng.

Để tắt, bấm Ctrl+C ở cửa sổ "DACN2 - may lab" rồi đóng cửa sổ còn lại.
`start.cmd` tự mở phiên trong máy ảo, nên không chạy `demo` hay `start` cùng lúc. Giao diện luôn dùng 3–4 IP.
Từ Windows mới chạy đủ kịch bản L7 DDoS; ba kịch bản còn lại chưa được chạy trọn 60 giây, nên thử trước buổi demo.

## 4b. Demo từ máy dacn2-client (IP thật trên mạng NAT)

`dacn2-client` (192.168.145.20) cùng mạng VMware NAT 192.168.145.0/24 với máy lab (192.168.145.10). Mỗi client bot/người bind một **IP alias thật**
trong dải 192.168.145.28–127 (100 địa chỉ, mỗi seed bắt đầu ở chỗ khác), Gateway nghe thêm ở 192.168.145.10:18444 nên firewall, AI và Grafana thấy IP thật
thay vì 127.0.x.y. Kênh điều khiển và chấm điểm vẫn đi qua relay và SSH tunnel như mục 4.

Trên dacn2-client (cần đăng nhập SSH bằng khóa tới máy lab, `ssh-copy-id dacn2-target@192.168.145.10`):

```bash
cd ~/DACN2-Traffic/traffic-app
./start-lan.sh                                         # thêm alias IP, mở phiên lab, GUI tại http://127.0.0.1:7070
./start-lan.sh cli all --seconds=60 --seed=11          # hoặc chạy không GUI
```

GUI từ Windows: `ssh -L 7070:127.0.0.1:7070 dacn2-client@192.168.145.20`, rồi mở http://127.0.0.1:7070. Ctrl+C trong `start-lan.sh` đóng phiên lab.
Cập nhật bản mới: `traffic-app/pack.sh` ở máy lab, chép `dist/DACN2-Traffic.zip` sang dacn2-client và giải nén. Gỡ alias: `sudo scripts/lan-aliases.sh down`.
Mặc định 3–4 IP mỗi kịch bản, đúng điều kiện model đã học; các seed khác nhau cho IP khác nhau. Phân tán 10–100 IP vẫn là giới hạn đã đo (mục 3).

## 5. Tự phát từng kịch bản

```bash
CAPACITY=3 scripts/defense-lab.sh start      # terminal 1, giữ mở; chờ dòng "Dashboard: http://..."

# terminal 2
node scripts/generate-traffic.cjs Normal --seconds=60 --seed=1
node scripts/generate-traffic.cjs Flash_Crowd --seconds=60 --seed=2
node scripts/generate-traffic.cjs Mixed_Traffic --seconds=60 --seed=3
node scripts/generate-traffic.cjs Pure_L7_DDoS --seconds=60 --seed=4
```

Mỗi lượt dùng một seed khác. Seed cũ dùng lại IP cũ, có thể còn đang bị chặn (tối đa 60 giây).
Với `--profile=blind` phải thêm `--holdout`.

## 6. Dừng

```bash
node scripts/generate-traffic.cjs stop   # dừng phát traffic ngay, phiên vẫn mở
scripts/defense-lab.sh stop              # kết thúc phiên: xoá luật, backend về 1 Pod
```

Ctrl+C trong cửa sổ `demo` hoặc `start` cũng dọn sạch. Database, Pod và Grafana vẫn chạy để dùng lần sau.
`scripts/monitoring.sh down` xoá hẳn Prometheus và Grafana **cùng toàn bộ số liệu đã lưu**.

## 7. Xử lý sự cố

| Hiện tượng | Cách xử lý |
|---|---|
| `A live session is already running` | `scripts/defense-lab.sh stop`, rồi chạy lại |
| Cổng 5173 đang bận | Dừng dashboard Compose: `docker compose --env-file .env.team -f compose.team.yaml stop dashboard` |
| Backend `CrashLoopBackOff` | Database chưa chạy: `scripts/defense-lab.sh up` |
| Grafana không mở được | `scripts/monitoring.sh open` phải đang chạy |
| Grafana hiện "Đã dừng" | Chưa có phiên: chạy `demo` hoặc `start` |
| Demo dừng giữa chừng, báo `Failed to fetch` | Chrome mất kết nối vài giây sau khi tăng Pod, lỗi đã biết và chưa sửa. Chạy lại; khi phát bằng tay chỉ cần chạy lại kịch bản đó |
| Pod bị `Evicted` | Ổ đĩa gần đầy: giải phóng chỗ rồi chạy `up` |
| Phiên bị tắt đột ngột, còn nhiều Pod | `kubectl -n dacn2-app scale deployment/backend --replicas=1` |
| Lỗi chứng chỉ TLS | Chứng chỉ lab có hạn 3 tháng: `openssl x509 -enddate -noout -in gateway/.team-tls/cert.pem` |

Log của phiên nằm trong `.local-backups/ui-live/<mã phiên>/`, quan trọng nhất là `controller.log`. Chi tiết hơn: [DEPLOYMENT](docs/DEPLOYMENT.md).

## 8. Cài trên máy Linux mới

Phần này viết theo mã nguồn, **chưa chạy thử trên máy trắng**. Cần Docker, K3s kèm `kubectl` dùng được không cần `sudo`,
Node.js ≥ 22.19, Go ≥ 1.27.3, Google Chrome và Python 3.

```bash
npm --prefix backend ci && npm --prefix backend run build
npm --prefix dashboard ci
python3 -m venv ~/.dacn2-ml && ~/.dacn2-ml/bin/pip install -r scripts/requirements-training.txt

cp .env.team.example .env.team      # rồi thay hai mật khẩu CHANGE_ME; không commit file này
mkdir -p -m 700 gateway/.team-tls && go run scripts/team-cert/main.go -out gateway/.team-tls

scripts/defense-lab.sh up
```

- Nếu repo không nằm ở `/home/dacn2-target/DACN2`, sửa `hostPath` trong `kubernetes/app.yaml`.
- Cấu hình giả định dải mạng Pod mặc định của K3s, có địa chỉ `10.42.0.1` trên máy chủ.

## 9. Giới hạn cần nói khi trình bày

- Người và bot đều do bộ sinh tạo ra; chưa thử với người dùng thật.
- Nhiều người dùng chung một IP (chung Wi-Fi, NAT) bị tính là một client.
- Mức 3 req/s mỗi Pod là con số đặt ra để thấy được cơ chế tăng Pod. Một Pod đo thực tế chịu khoảng 570 req/s với p95 1,5 ms.
- Tấn công chia ra nhiều IP lọt qua cấu hình mặc định; bot bắt chước trọn hành trình người dùng vẫn lọt kể cả khi bật `--crowd-evidence`.
- Nếu bộ điều khiển chết giữa phiên, luật tự hết hạn trong khoảng 1 phút và phải mở lại phiên bằng tay.

Số liệu và cách đo: [PROGRESS](docs/PROGRESS.md). Thiết kế: [ARCHITECTURE](docs/ARCHITECTURE.md).
