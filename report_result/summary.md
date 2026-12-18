# Kết quả train `dacn2-v8-12f`

| Tập | Cửa sổ | Accuracy | Macro-F1 | FPR cửa sổ hợp lệ |
|---|---|---|---|---|
| train | 3501 | 0.9997 | 0.9997 | 0.0000 |
| validation | 920 | 0.9880 | 0.9880 | 0.0043 |
| test | 735 | 0.9483 | 0.9474 | 0.0109 |

| Lớp (test) | Precision | Recall | F1 |
|---|---|---|---|
| Normal | 1.0000 | 1.0000 | 1.0000 |
| Flash_Crowd | 0.9231 | 0.9783 | 0.9499 |
| Pure_L7_DDoS | 0.9188 | 0.9837 | 0.9501 |
| Mixed_Traffic | 0.9563 | 0.8315 | 0.8895 |

- Best iteration: 365; mlogloss validation: 0.0898
- Cảnh báo tấn công (test): ngưỡng 0.315, FPR 0.0245, recall 0.9755, AUC 0.9988
- Giới hạn: traffic do bộ sinh tạo trong lab; chưa đo với người dùng thật hay bot chưa thấy.
