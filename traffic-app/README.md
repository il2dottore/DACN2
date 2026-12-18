# DACN2 – Phát traffic

Windows chỉ hiển thị giao diện. App (`server.cjs`) và traffic chạy trên `dacn2-client`, máy cùng mạng NAT với máy lab.

## Chạy từ Windows

1. Sau khi bật máy ảo: chạy `~/DACN2/start-target.sh` trên dacn2-target, rồi `~/DACN2-Traffic/start-client.sh` trên dacn2-client.
2. Nhấp đúp `start.cmd` và nhập mật khẩu `dacn2-client` nếu được hỏi (cài khóa SSH: xem [hướng dẫn](../USAGE.md)).
3. Trình duyệt tự mở http://192.168.145.20:7070. Chọn kịch bản, bấm **Chạy**.

Địa chỉ mặc định là `dacn2-client@192.168.145.20`; đổi bằng `set DACN2_CLIENT=user@địa-chỉ`. Tắt bằng Ctrl+C trong cửa sổ đó.

## Hoạt động

`start.cmd` chạy `start-lan.sh` trên `dacn2-client` qua SSH rồi mở trình duyệt, không chuyển tiếp cổng nào về Windows:

| Địa chỉ | Chạy trên |
|---|---|
| http://192.168.145.20:7070 (giao diện) | dacn2-client |
| http://192.168.145.10:3300 (Grafana) | dacn2-target |
| http://192.168.145.10:5173/dashboard (chỉ xem) | dacn2-target |

Script thêm IP alias 192.168.145.28–127, mở phiên lab (backend về 1 Pod khi kết thúc) rồi chạy GUI. Mỗi client bind một alias
và nối thẳng tới Gateway ở `192.168.145.10:18444`. Kênh điều khiển, hiệu chuẩn và chấm điểm đi qua SSH từ dacn2-client tới
relay `127.0.0.1:18447` trên máy lab. Giới hạn: tối đa 20 thao tác/giây, 300 giây, mỗi lúc một lượt chạy.

Số IP cố định 3–4 (tuỳ seed), đúng điều kiện model đã học. Tấn công chia ra nhiều IP có thể lọt;
thử trong máy lab bằng `scripts/defense-lab.sh demo --clients=N`, thêm `--crowd-evidence` để bật dấu hiệu liên IP.

Dừng khẩn cấp: nút **Dừng**, hoặc `node scripts/generate-traffic.cjs stop` trong máy lab. Mất kết nối thì relay tự cắt sau 15 giây.
Bằng chứng mỗi lượt nằm trong máy lab: `.local-backups/defense-tests/traffic/traffic-*/`.

## Phát triển

`node --test test/server.test.cjs` · đóng gói: `./pack.sh` → `dist/DACN2-Traffic.zip` (cho dacn2-client) và `dist/start.cmd` (cho Windows).
