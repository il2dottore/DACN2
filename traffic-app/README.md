# DACN2 – Phát traffic (GUI cho máy host)

Ứng dụng chạy trên Windows, chọn kịch bản và phát traffic vào lab trong máy ảo.

## Chạy

1. Cần có: Node.js 22 trở lên, Google Chrome, OpenSSH (Windows 10/11 có sẵn).
2. Trong máy ảo, nếu chưa chạy sau khi khởi động máy: `scripts/defense-lab.sh up`.
3. Nhấp đúp `start.cmd`. Nhập mật khẩu máy ảo trong cửa sổ "DACN2 - may lab", chờ khoảng 30 giây đến khi ứng dụng báo "Đã nối máy lab".
4. Chọn kịch bản, bấm **Chạy**. Cửa sổ cũng có liên kết tới Grafana và Dashboard.

Địa chỉ máy ảo mặc định là `dacn2-target@100.109.115.56`; đổi bằng `set DACN2_VM=user@địa-chỉ` trước khi chạy.
Tắt: Ctrl+C trong cửa sổ "DACN2 - may lab" (dọn phiên, backend về 1 Pod), rồi đóng cửa sổ còn lại.

## Hoạt động

Chrome và Node chạy trên máy host. Traffic đi qua SSH tunnel tới relay (`scripts/lib/traffic-relay.cjs`) trong máy ảo; relay chỉ chuyển tiếp byte
và gán cho mỗi client một địa chỉ nguồn `127.0.x.y`. TLS không bị giải mã giữa đường, nên JA4 và HTTP/2 là của máy host.
Không cổng nào mở ra mạng LAN. Các giới hạn cũ được giữ: tối đa 20 thao tác/giây, 300 giây, mỗi lúc một lượt chạy.

Số IP cố định 3–4 (tuỳ seed), đúng điều kiện mô hình đã học. Tấn công chia ra 10–100 IP là giới hạn đã đo của hệ thống (`docs/PROGRESS.md`);
đo lại trong máy ảo bằng `scripts/defense-lab.sh demo --clients=N`, thêm `--crowd-evidence` để bật dấu hiệu liên IP.

Dừng khẩn cấp: nút **Dừng**, hoặc `node scripts/generate-traffic.cjs stop` trong máy ảo. Mất kết nối thì relay tự cắt sau 15 giây.
Bằng chứng mỗi lượt nằm trong máy ảo: `.local-backups/defense-tests/traffic/traffic-*/`.

## Phát triển

`node --test test/server.test.cjs` · đóng gói cho Windows: `./pack.sh` → `dist/DACN2-Traffic.zip`.

## Chạy từ máy cùng mạng lab (dacn2-client)

`./start-lan.sh` (Linux): thêm IP alias 192.168.145.28–127 (`scripts/lan-aliases.sh`), mở phiên lab với `--lan-ip`, rồi chạy GUI hoặc `cli.cjs`.
Khi phiên báo `lan` trong `/session`, `runner.cjs` bỏ đường relay cho dữ liệu: mỗi client bind một alias và nối thẳng tới Gateway ở `192.168.145.10:18444`.
Relay chỉ còn nhận điều khiển, hiệu chuẩn và chấm điểm. Thiếu alias thì chạy báo lỗi ngay, không gửi gì.
