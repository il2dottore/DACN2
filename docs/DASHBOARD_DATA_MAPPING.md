# Dashboard data mapping

## Nguồn dữ liệu

`dashboard/server/live-adapter.cjs` đọc log Gateway của phiên, lọc theo danh sách trường cho phép, nối request với TLS/H2 qua
`connection_id` và phát snapshot qua SSE. Trình duyệt demo gọi thẳng Gateway nên fingerprint là của chính trình duyệt đó.

| Màn hình | Dữ liệu |
|---|---|
| `/demo` | Danh sách môn, đăng ký thật qua Gateway |
| `/dashboard` | Số request, nhật ký, JA4, HTTP/2 của phiên live |
| Dấu vân tay | Tín hiệu kết nối và danh mục 12 feature của model (`dashboard/src/features/model-features.ts`) |

Giá trị 12 feature và quyết định của bộ điều khiển chưa hiển thị trên dashboard; theo dõi nhãn AI, luật và số Pod trên Grafana.

## Quy tắc

- Dữ liệu thiếu hiển thị là không có (`null`), khác với 0.
- Dữ liệu mẫu phải ghi rõ là mẫu; không tự chuyển từ Live sang mẫu.
- `database` là `dacn2` (giữ lại) hoặc `dacn2_test` (dùng một lần); `persistent` tương ứng.
