# DACN2 Dashboard

Một ứng dụng React với `/dashboard`, `/demo`, `/dashboard/simulation`.

## Demo trực tiếp

Từ thư mục gốc chạy `node scripts/dashboard-live.cjs`. Script mở Chrome lab riêng (chấp nhận certificate lab); luồng là
Chrome → Gateway 18444 → NestJS 13001 → PostgreSQL `dacn2`, Vite 5173 chỉ phục vụ giao diện và log. Máy Windows mới dùng
`scripts/team-live.ps1` (xem [triển khai](../docs/DEPLOYMENT.md)).

`/demo` đăng ký vào các môn CS101, NET301, SEC401, AI402, WEB201; dữ liệu được giữ sau khi dừng. `/dashboard` hiển thị request,
JA4, HTTP/2 và danh mục 12 feature của model.

## Kiểm thử

```bash
node scripts/dashboard-live.cjs --test-db --no-browser   # từ thư mục gốc
npm run test:live                                        # từ dashboard/, chỉ ghi dacn2_test
npm run lint && npm run build && npm test && npm run test:e2e   # test:e2e cần cổng 5173 trống
```

## Chỉ giao diện

`npm ci && npm run dev`, mở http://127.0.0.1:5173/dashboard. Chế độ Mock Design dùng dữ liệu mẫu có nhãn và không gửi request.
Không mở Vite ra mạng LAN. Dữ liệu hiển thị: [mapping](../docs/DASHBOARD_DATA_MAPPING.md).
