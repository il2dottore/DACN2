# Công việc hiện tại

Model của hệ thống: `models/dacn2-v8-12f` (12 feature). Đặc tả: [FEATURE_SPEC](../docs/FEATURE_SPEC.md);
số đo và giới hạn: [PROGRESS](../docs/PROGRESS.md).

## Đã có

- Backend NestJS/PostgreSQL, Go Gateway (HTTPS, JA4, HTTP/2, telemetry, tường lửa).
- Thu cửa sổ 5 giây, train XGBoost, suy luận trong `scripts/defense-controller.py`.
- Tường lửa theo IP, tự tăng/giảm 1–5 Pod trên K3s, Prometheus/Grafana.
- Ứng dụng phát traffic (`traffic-app/`) từ máy host và từ máy cùng mạng lab.

## Còn lại

- [ ] Đo với người dùng thật; hiện người và bot đều do bộ sinh tạo ra.
- [ ] Đo với bot chưa thấy và bot đi trọn hành trình người dùng.
- [ ] Đo tấn công phân tán nhiều IP.
- [ ] Đo nhiều seed trên IP thật.
- [ ] Chạy đủ bốn kịch bản bằng giao diện từ Windows.
- [ ] Lỗi `Failed to fetch` vài giây sau khi tăng Pod.
- [ ] Người dùng chung IP (NAT), tự khởi động lại bộ điều khiển.
- [ ] Chạy thử cài đặt trên máy trắng; CI trên GitHub.

## Câu hỏi mở

- Giảng viên có yêu cầu đúng 12 feature liệt kê trong `Report.pdf` không? Model dùng 12 feature khác bộ đó một phần.
- Phạm vi nghiệm thu: demo lab, hay cần triển khai production và người dùng thật.
