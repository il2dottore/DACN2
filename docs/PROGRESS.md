# DACN2 — checkpoint

## Trạng thái

`models/dacn2-v8-12f` chạy trong `scripts/dashboard-live.cjs` và `scripts/defense-lab.sh`. Mọi số dưới đây đo trong lab có
kiểm soát, traffic do bộ sinh tạo ra. Đơn vị đánh giá là cửa sổ 5 giây, không phải client.

## Độ chính xác phân loại

| Tập đo | Cửa sổ | Accuracy | Recall tấn công | FPR hợp lệ | Recall Mixed |
|---|---|---|---|---|---|
| Test offline, tách theo phiên | 735 | 94,8% | – | 1,1% | 83,2% |
| 24 phiên chụp mới | 1151 | 93,9% | 91,7% | 1,74% | 83,7% |
| 57 capture holdout | 2730 | 88,8% | 82,3% | 1,0% | 70,8% |

- Test offline: Macro F1 0,947. Nhầm lẫn chủ yếu ở Mixed (184 cửa sổ: 15 thành Flash_Crowd, 16 thành Pure_L7_DDoS).
- Với họ bot không có trong train, kết quả giảm mạnh: nhóm thấp nhất đạt accuracy 56,8%, recall tấn công 20,8%.
- FPR của hai đợt 12 phiên là 2,78% và 0,70%; mục tiêu ≤2% chưa đạt ổn định.

## Chạy phòng thủ

Demo bốn kịch bản `--profile=hard --seed=781001`, một lượt: người bị từ chối 0/972 request, bot bị bắt Mixed 1/1 và
DDoS 4/4, Pod lên 2 rồi về 1.

## Giới hạn

- Chưa có người dùng thật.
- Bằng chứng của tường lửa tính theo từng IP, nên tải chia nhỏ qua nhiều IP hoặc bot đi trọn hành trình người dùng có thể lọt.
- Người dùng chung một IP bị tính là một client.
- Demo có thể dừng vì `Failed to fetch` vài giây sau khi tăng Pod.

## Việc tiếp theo

Xem [tracker](../tasks/current.md).
