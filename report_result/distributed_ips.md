# Thử tăng số IP (dacn2-v8-12f, 2026-12-18)

`node scripts/defense-demo.cjs --seconds=60 --seed=5001 [--clients=N]`, loopback trên dacn2-target, profile `standard`,
`--crowd-evidence` tắt, không train lại. Mỗi cấu hình chạy một lượt. Kịch bản tấn công = Mixed_Traffic + Pure_L7_DDoS;
hợp lệ = Normal + Flash_Crowd; không tính cửa sổ unclassified.

| Số IP | Cửa sổ tấn công nhận ra | Request bot bị chặn | Cửa sổ hợp lệ báo nhầm tấn công | Request người bị chặn |
|---|---|---|---|---|
| 3–4 (mặc định) | 23/26 | 592/1070 | 1/25 | 0 |
| 10 | 7/26 | 138/1318 | 0/26 | 0 |
| 50 | 0/26 | 0/1412 | 1/25 | 0 |
| 100 | 0/26 | 0/1430 | 6/24 | 0 |

Ở 10/50/100 IP tổng tải đặt 20 req/s; lượt 3–4 IP dùng tải thấp hơn và nhịp bot khác (chế độ nhiều IP chia cùng tải cho
mọi client), nên chênh lệch không chỉ do số IP.
