# Deployment and recovery

## Defence lab trên K3s

Cần K3s với `kubectl`, Docker, `.env.team`, Go, Node, Chrome và `~/.dacn2-ml` (xgboost). Lệnh: `scripts/defense-lab.sh` và
`scripts/monitoring.sh` (chạy không tham số để xem trợ giúp). Cách demo: [USAGE](../USAGE.md).

| Hiện tượng | Kiểm tra / phục hồi |
|---|---|
| Backend CrashLoopBackOff | PostgreSQL chưa chạy (không tự khởi động lại): `scripts/defense-lab.sh up` |
| Grafana báo "Đã dừng" | Chưa có phiên: `scripts/defense-lab.sh start` |
| "Bộ điều khiển đã dừng" | Luật tự hết hạn trong 60 giây; đọc `controller.log`, rồi dừng và mở lại phiên |
| Phiên chết, còn nhiều Pod | `kubectl -n dacn2-app scale deployment/backend --replicas=1` |
| Pod bị Evicted | Ổ đĩa gần đầy; giải phóng rồi chạy `up` |
| traffic-app: "Chưa nối máy lab" | Xem cửa sổ `start.cmd`: sai mật khẩu, lab chưa `up`, hoặc đã có phiên |

Dừng khẩn cấp: `node scripts/generate-traffic.cjs stop`, rồi `scripts/defense-lab.sh stop`. Prometheus giữ 15 ngày hoặc 1,5 GB.
Prometheus chỉ là ClusterIP, Grafana mở thêm ở `192.168.145.10:3300` bằng hostPort; nguồn dashboard là `monitoring/make-dashboard.py`. Secret `backend-db` lấy từ
`.env.team`; mật khẩu admin Grafana là ngẫu nhiên, giữ trong cluster.

### Quyền đọc certificate

Gateway container chạy uid 65534. Nếu log báo `open cert.pem: permission denied`, giữ `gateway/.team-tls` ở 0700, chạy
`chmod 644 gateway/.team-tls/*.pem`, rồi `up -d gateway`.

## Live trên Windows

Cần Git, Node ≥22.19, Go ≥1.27.3, Chrome trong Program Files, Docker Desktop (Linux containers) và mạng cho lần cài đầu.

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\team-live.ps1 -CheckOnly   # chỉ kiểm tra
powershell -ExecutionPolicy Bypass -File .\scripts\team-live.ps1              # cài và chạy
```

Script cài thư viện, tạo `.env.team` và certificate riêng nếu chưa có, chỉ khởi động PostgreSQL (15433), rồi chạy Vite, NestJS
và Gateway native. Ctrl+C dừng Live, database vẫn giữ. `team.ps1 stop` dừng database, không xoá volume. Không dùng `down -v`
trừ khi muốn xoá dữ liệu. Đổi mật khẩu trong env không đổi role trong volume. Quy trình trên máy trắng chưa được chạy thử.

Chạy toàn bộ bằng Docker: `scripts/team.ps1 start|status|logs|stop` (dashboard 5173, backend 13002, Gateway 18445).

## Phiên live và dữ liệu

`node scripts/dashboard-live.cjs` mở phiên; `node scripts/dashboard-live.cjs stop` dừng. Mỗi phiên ghi
`.local-backups/ui-live/SESSION/` gồm log, `dataset/windows.csv`, `events.jsonl`, `manifest.json`. Phát lại sau khi dừng:

```bash
node scripts/replay-features.cjs DATASET_DIR END_UTC
```

So `csv_sha256` trước và sau; cùng nguồn và cùng END_UTC phải cho kết quả giống nhau.

## Backend riêng

- Chạy local: xem [backend](../backend/README.md).
- K3s một Pod cho kiểm thử: `node scripts/backend-lab.cjs verify|start|stop`; tích hợp Gateway→Pod→DB:
  `node scripts/m1-integration.cjs`; đo tải đọc có giới hạn: `node scripts/benchmark-m1.cjs`.
- Một Pod đo thực tế chịu khoảng 570 req/s với p95 1,5 ms. Mức 3 req/s mỗi Pod trong demo là con số đặt ra để thấy cơ chế scale.
