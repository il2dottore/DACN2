# Architecture and decisions

## Luồng hệ thống

`Chrome/Node → Go Gateway (host) → Service dacn2-app/backend (K3s) → db-bridge → PostgreSQL (Docker)`

| Thành phần | Vai trò |
|---|---|
| `gateway/` | Kết thúc TLS, reverse proxy, JA4, HTTP/2, log request, thực thi luật tường lửa |
| `scripts/lib/feature-window.cjs` | Gộp sự kiện thành cửa sổ 5 giây |
| `models/dacn2-v8-12f` | XGBoost bốn lớp, 12 feature |
| `scripts/defense-controller.py` | Phân loại, quyết định luật, đặt số Pod |
| `backend/` | NestJS: API môn học và đăng ký |
| `monitoring/` | Prometheus, Grafana |
| `dashboard/` | React: đăng ký demo, log, fingerprint |

## Vòng phòng thủ

`scripts/defense-controller.py` là nơi duy nhất ghi luật tường lửa và số replica. Nó chạy trong một phiên live và đọc cửa sổ
do collector ghi mỗi 5 giây.

- **Trạng thái cửa sổ.** Model gán nhãn từng cửa sổ. `idle`: ít hơn 2 request. `unclassified`: thiếu bằng chứng TLS/HTTP2.
  `unknown`: 15 giây không có cửa sổ hoàn tất.
- **Tường lửa.** Nhãn không chọn client; mỗi client cần bằng chứng riêng trong 15 giây: ≥8 request với khoảng nghỉ ≤0,6 giây
  và gap CV ≤0,30, hoặc ≥3 query string đều mới. Ở Pure/Mixed: giới hạn (1 req/s, 30 giây) sau 2 cửa sổ liên tiếp, chặn
  (60 giây) sau 4. Trạng thái khác: giới hạn sau 4, không chặn.
- **Fail-safe.** Luật nằm trong bộ nhớ Gateway và có TTL. Mất bộ điều khiển 15 giây thì Gateway chỉ áp 20 req/s (burst 40)
  mỗi IP. Kubernetes lỗi thì giữ nguyên replica.
- **Autoscaling.** `clamp(ceil(RPS được chuyển tiếp / C), 1, 5)`. Tăng ngay, giảm theo đỉnh 60 giây, không tăng ở Pure, giữ
  nguyên khi `unknown`. Không dùng HPA: CPU dưới 3% một core ở mức tải lab, và một controller tránh hai nơi cùng sở hữu
  `spec.replicas`.
- **Cô lập.** NetworkPolicy: chỉ node này tới được backend, backend chỉ tới được cầu nối database. Token 2 giờ của controller
  chỉ đọc và scale một Deployment.
- **Metrics.** Nhãn lấy từ tập cố định; địa chỉ client chỉ nằm trong `decisions.jsonl` của phiên.

**Tấn công phân tán.** Bằng chứng tính theo từng địa chỉ, nên tải chia nhỏ qua nhiều IP có thể lọt. `--crowd-evidence`
(`scripts/crowd_evidence.py`, mặc định tắt) chặn các địa chỉ cùng một kiểu tự động trong 60 giây khi có ít nhất 5 địa chỉ và
25% số địa chỉ đang hoạt động. Nó không dùng nhãn model và không bắt được bot đi trọn hành trình người dùng.

Capture khi bật tường lửa nằm trong `.local-backups/defense-tests`, không vào tập train hay holdout.

## Traffic từ máy khác

- **Máy host:** `traffic-app → SSH tunnel → relay 127.0.0.1:18447 → Gateway 127.0.0.1:18444`. Relay chỉ chuyển byte và gán nguồn
  `127.0.x.y` cho từng client, nên TLS vẫn kết thúc tại Gateway và JA4/HTTP2 là của máy host. Relay nhận một lượt chạy mỗi lúc và
  bỏ lượt sau 15 giây im lặng.
- **Máy cùng mạng lab:** phiên `--lan-ip` mở thêm một listener trên một IPv4 riêng cụ thể; mỗi client bind một IP alias thật.
- Ranh giới tin cậy: quyền SSH vào máy lab và tiến trình local ở cả hai máy.

- **Địa chỉ trong mạng lab.** Giao diện phát traffic nghe ở IP của dacn2-client (7070); Grafana (hostPort 3300) và Dashboard
  (5173) nghe ở IP của máy lab. Dashboard qua mạng chỉ xem: không gửi token đăng ký. Ai trong 192.168.145.0/24 cũng mở được.

## Model

- XGBoost, 12 feature chọn từ 30 giá trị đo; bộ này khác một phần 12 feature trong `Report.pdf`.
- Train/validation/test tách theo phiên Gateway; Markov chỉ học từ Normal của train.
- Trạng thái toàn cửa sổ và bằng chứng theo client là hai quyết định tách biệt, để một nhãn sai không chặn hàng loạt người dùng.

## Backend

Backend chỉ là API tạo tải đọc/ghi: 5 file nguồn. Đăng ký chạy trong một transaction, khóa dòng môn học bằng `FOR UPDATE`
trước khi kiểm tra trùng và sức chứa. `studentCode` là mã giả lập, không phải danh tính đã xác thực.

## Tài liệu

Kế hoạch: master plan ở gốc; công việc: `tasks/current.md`; quyết định: file này; checkpoint: `docs/PROGRESS.md`.

## Còn phải quyết định

- Yêu cầu nghiệm thu về bộ 12 feature.
- Phạm vi nghiệm thu: lab hay production với người dùng ngoài.
