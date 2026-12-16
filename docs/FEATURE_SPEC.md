# Gateway feature specification

## Sự kiện

Gateway ghi JSON cho mỗi request (`gateway_request`, xem [API_CONTRACT](API_CONTRACT.md)), mỗi ClientHello (`gateway_tls`),
quan sát HTTP/2 (`gateway_h2`) và mỗi stream mới (`gateway_h2_stream`). Không ghi body, cookie, header hay query thô;
query được thay bằng HMAC theo khóa ngẫu nhiên của tiến trình.

Cửa sổ dài 5 giây, schema `traffic-window.v2`. Request xếp theo thời điểm bắt đầu rồi theo ID. Thiếu dữ liệu thì để trống
kèm lý do, không điền 0. Cửa sổ rỗng, dở dang hoặc thiếu feature không được train hay phân loại.

## 12 đầu vào của model

Thứ tự cố định: `r_no_grease`, `h_query`, `r_ip`, `l_markov`, `t_up`, `client_min_rest`, `client_min_gap_cv`,
`client_min_unique_query_per_query`, `client_min_repeat_route`, `client_max_pause_fraction`,
`client_max_unique_query_per_request`, `client_max_repeat_route`.

| Feature | Công thức / đơn vị |
|---|---|
| `r_no_grease` | request trên kết nối TLS không có GREASE / request ghép được TLS |
| `h_query` | entropy Shannon (bit) của HMAC query trong cửa sổ, gồm lớp "không query" |
| `r_ip` | số request / số IP / 5 giây |
| `l_markov` | trung bình ln xác suất chuyển route theo từng IP, so với bảng học từ Normal của train (Laplace) |
| `t_up` | trung bình thời gian upstream đến hết body, giây; bỏ lỗi truyền và body dở |

### Feature theo client

Tính cho từng IP trên tối đa 3 cửa sổ gần nhất (15 giây), chỉ IP có từ 3 request. `min`/`max` là giá trị nhỏ/lớn nhất giữa các IP.

| Số đo mỗi IP | Định nghĩa | Đầu vào dùng |
|---|---|---|
| `rest` | khoảng nghỉ dài nhất (giây), kể cả từ request cuối đến hết cửa sổ | `client_min_rest` |
| `gap_cv` | độ lệch chuẩn / trung bình của khoảng cách request | `client_min_gap_cv` |
| `unique_query_per_query` | query khác nhau / request có query (0 nếu không có) | `client_min_unique_query_per_query` |
| `repeat_route` | tỷ lệ request liền nhau trùng route | `client_min_repeat_route`, `client_max_repeat_route` |
| `pause_fraction` | tỷ lệ khoảng cách dài hơn 0,5 giây | `client_max_pause_fraction` |
| `unique_query_per_request` | query khác nhau / số request | `client_max_unique_query_per_request` |

Collector còn ghi các giá trị đo khác (`rho_ja4`, `m_cross`, `s_mux`, `h_ip`, `h_uri`, `r_static`, `iat` và các `client_*` còn
lại), tổng cộng 30. Chúng không vào model.

## Mức đóng góp

Gain của model: `r_ip` 24,0%, `client_min_repeat_route` 19,1%, `client_min_rest` 12,1%, `client_max_pause_fraction` 10,8%,
`client_max_unique_query_per_request` 10,0%, `client_max_repeat_route` 7,5%, `client_min_gap_cv` 5,4%, `l_markov` 4,1%,
`h_query` 3,1%, `t_up` 2,3%, `r_no_grease` 0,9%, `client_min_unique_query_per_query` 0,6%. Gain không phải quan hệ nhân quả.

## Trung vị trên tập train

| Feature | Normal | Flash | DDoS | Mixed |
|---|---|---|---|---|
| `r_no_grease` | 0,30 | 0,29 | 0,31 | 0,30 |
| `h_query` | 0,32 | 0,32 | 2,03 | 0,57 |
| `r_ip` | 0,75 | 2,60 | 3,07 | 2,87 |
| `l_markov` | −0,36 | −0,35 | −2,49 | −0,98 |
| `t_up` | 0,004 | 0,005 | 0,003 | 0,004 |
| `client_min_rest` | 2,62 | 0,72 | 0,42 | 0,47 |
| `client_min_gap_cv` | 0,58 | 0,50 | 0,16 | 0,26 |
| `client_min_unique_query_per_query` | 0 | 0,14 | 0 | 0 |
| `client_min_repeat_route` | 0 | 0 | 0,53 | 0 |
| `client_max_pause_fraction` | 1,00 | 0,27 | 0,05 | 0,25 |
| `client_max_unique_query_per_request` | 0,10 | 0,03 | 1,00 | 0,15 |
| `client_max_repeat_route` | 0 | 0 | 0,85 | 0,76 |

`r_no_grease` gần như giống nhau giữa bốn lớp.

## Nhãn và chia tập

| Nhãn | Điều kiện trong cửa sổ (theo ground truth của bộ sinh) |
|---|---|
| 0 `Normal` | chỉ request hợp lệ |
| 1 `Flash_Crowd` | chỉ request hợp lệ, ít nhất 2 client, tải cao hơn Normal |
| 2 `Pure_L7_DDoS` | chỉ request tấn công |
| 3 `Mixed_Traffic` | có cả hai vai trò, mỗi vai trò ≥2 request và ≥10% |

Ground truth lưu riêng theo request ID; ID, nhãn và tên công cụ không bao giờ vào đầu vào model. Train/validation/test tách theo
phiên Gateway trước khi học Markov. Cỡ tập: train 3501, validation 920, test 735 cửa sổ (40/12/12 phiên).

## Fingerprint

- **JA4:** tính từ ClientHello, đủ bốn dạng `ja4`, `ja4_r`, `ja4_o`, `ja4_ro`; bỏ GREASE, giữ thứ tự signature algorithm.
- **HTTP/2 (Akamai):** `SETTINGS|WINDOW_UPDATE|PRIORITY|thứ tự pseudo-header` và MD5. Thiếu trường bắt buộc thì `akamai=null`
  kèm lý do.
- **Giới hạn observer:** 64 KiB, 32 frame, 2 giây mỗi kết nối, 128 kết nối cùng lúc, block HPACK 16 KiB. Vượt giới hạn chỉ
  dừng quan sát, không ảnh hưởng proxy.

## Giới hạn thu thập

100.000 sự kiện, đoạn input 1 MiB, phiên 1 giờ. `dataset/windows.csv` được ghi lại mỗi 5 giây; phát lại bằng
`node scripts/replay-features.cjs DATASET_DIR END_UTC [MARKOV_JSON]`. IP là endpoint quan sát được, không phải người dùng đã
xác thực; `X-Forwarded-For` không được tin.
