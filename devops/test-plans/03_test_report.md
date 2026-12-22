# BÁO CÁO KIỂM THỬ NGHIỆM THU – SMART CMMS (SV06)

- **Ngày kiểm thử:** 22/12/2026, nhánh `develop` commit `b3c0077`
- **Môi trường:** Docker Compose (PostgreSQL 16, Redis 7), schema `smart_cmms_db.sql`, `DB_SYNCHRONIZE=false`
- **Dữ liệu:** 300 thiết bị (`seed:zentech`) + 1.000 phiếu trong 6 tháng (`seed_1000_work_orders.sql`) + tài khoản `qa_*`
- **Backend khi kiểm thử** có thêm bản sửa BUG-06 (nhánh `fix/sv06-asset-enum-restart`)

## 1. Kết luận

**API đạt 7 tiêu chí, nhưng Web chưa sẵn sàng để demo.** Không đăng nhập được Web, và 4 trang (Dashboard, Báo cáo, Work Orders, Lịch bảo dưỡng) hiển thị 0 dù API trả đủ dữ liệu. Cần SV04 sửa WEB-01 và WEB-02 trước buổi nghiệm thu.

## 2. Kết quả các bộ test

| Bộ test | Kết quả | Ghi chú |
|---|---|---|
| Newman / Postman (178 request) | **624/624** đạt | [log](evidence/newman-summary.txt); collection ở nhánh `test/sv06-postman-update` |
| Kiểm thử xung đột (6 tình huống) | **19/19** đạt | [log](evidence/conflict-test-output.txt) |
| Backend Jest + PostgreSQL | **348/348** đạt | Phải chạy `--runInBand` như CI |
| Frontend Vitest | **9/9** đạt | Node 20. Node 26 trượt cả 9 do `localStorage`, không phải lỗi code |
| Mobile `flutter analyze` / `flutter test` | Không cảnh báo / **304** đạt, 4 bỏ qua | Flutter 3.47.9; 4 test live cần backend thật |

Vitest và Jest dùng API giả hoặc không mở giao diện, nên không phát hiện được các lỗi Web ở mục 4.

## 3. Kết quả theo 7 tiêu chí nghiệm thu

| Mã | Tiêu chí | API | Web | Bằng chứng |
|---|---|---|---|---|
| TC-01 | 300 thiết bị | ✅ | ✅ | Trang Tài sản hiện danh sách và cây vị trí. Danh sách 7 ms, tìm `AST-150` 10 ms, ảnh QR 23 ms |
| TC-02 | 1.000 Work Orders | ✅ | ❌ WEB-02 | API trả đủ phiếu, lọc `CLOSED` 100 dòng 11 ms. Trang Work Orders hiện "0 phiếu" |
| TC-03 | 3 kiểu lịch bảo dưỡng | ✅ | ❌ WEB-02 | Lịch theo ngày vào danh sách đến hạn; 505 h (mốc 500) và 88 °C (ngưỡng 85) đều tự sinh 1 phiếu. Trang Lịch hiện "0" |
| TC-04 | Đồng bộ Offline/Online | ✅ | – | `SYNCED`, gửi lại trả `replayed`. Chưa chạy trên điện thoại thật trong đợt này |
| TC-05 | Xử lý xung đột | ✅ | – | CF-01…CF-06 đạt, không có phụ tùng tồn âm |
| TC-06 | MTTR & MTBF | ✅ | ❌ WEB-02 | API: 488 lần hỏng, MTTR 4,27 h, MTBF 5.750,95 h. Dashboard hiện "N/A" |
| TC-07 | CI/CD | ✅ | – | CI xanh tại `b3c0077` |

## 4. Lỗi đang mở

| Mã | Mức | Mô tả | Cách sửa | Phụ trách |
|---|---|---|---|---|
| WEB-01 | **Chặn demo** | Đăng nhập Web luôn lỗi 400: `Login.tsx` gửi `email`, API cần `username` | Gửi `{ username, password }` (`username` nhận cả email) | SV04 |
| WEB-02 | **Chặn demo** | Dashboard, Reports, WorkOrders, Schedules hiện 0: `apiClient` đã bóc lớp `data`, các trang đọc `.data` thêm lần nữa | Đọc `res.items`, `res.summary` trực tiếp | SV04 |
| WEB-03 | Cao | `WorkOrders.tsx:333` gọi `/users` → 404, không tải được danh sách KTV | Đổi thành `/auth/users` | SV04 |
| WEB-04 | Cao | Trang Yêu cầu Vật tư hiện `-` ở cột phụ tùng, số lượng 0: trang đọc `item.part`, API trả mảng `items` | Đọc `items[].part` | SV04 |
| WEB-05 | Trung bình | `api-client.ts` đọc `VITE_API_URL`, `.env.example` đặt `VITE_API_BASE_URL` nên không đổi được địa chỉ API | Thống nhất một tên biến | SV04 |
| BUG-06 | Cao | `DB_SYNCHRONIZE=true`: backend không khởi động được từ lần thứ hai (`cannot drop type assets_status_enum_old`) | Đã sửa ở `fix/sv06-asset-enum-restart`, chờ merge | SV06 / SV02 |
| BUG-07 | Cao | Bảng do TypeORM tự tạo thiếu `notifications` và tài khoản hệ thống PM: lịch không sinh phiếu, `GET /notifications` lỗi 500 | Nạp `smart_cmms_db.sql`, `DB_SYNCHRONIZE=false`; đã làm trong `chore/sv06-one-click-setup-scripts`, chờ merge | SV06 |

Các lỗi BUG-01 đến BUG-05 (#17, #18, #19, #20, #33) đã sửa và đóng; chi tiết ở [02_api_test_cases.md](02_api_test_cases.md).

## 5. Chưa kiểm thử

- App mobile trên điện thoại Android thật (TC-04), do SV05 thực hiện.
- `setup-demo.ps1` mới kiểm tra cú pháp, chưa chạy trên Windows.
- Ảnh chụp giao diện: chụp lại sau khi WEB-01 và WEB-02 được sửa.
