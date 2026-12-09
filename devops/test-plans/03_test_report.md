# BÁO CÁO KIỂM THỬ NGHIỆM THU – SMART CMMS (SV06)

- **Phiên bản kiểm thử:** nhánh `develop`, commit `cd76110` (09/12/2026)
- **Môi trường:** macOS, Docker Compose (PostgreSQL 16, Redis 7), Node 20, backend chạy bằng `npm run start:prod` trên database mới
- **Dữ liệu:** `npm run seed:zentech` (300 thiết bị) + `devops/seed/seed_1000_work_orders.sql` (1.000 phiếu, 6 tháng) + `devops/postman/seed-test-users.sql`
- **Người thực hiện:** SV06 (QA & DevOps)

## 1. Tổng hợp

| Hạng mục | Kết quả |
|---|---|
| Bộ API Postman/Newman (82 request) | **289/289** assertion đạt – [evidence/newman-summary.txt](evidence/newman-summary.txt) |
| Kiểm thử xung đột (6 tình huống) | **19/19** kiểm tra đạt, lặp 6 lần ổn định – [evidence/conflict-test-output.txt](evidence/conflict-test-output.txt) |
| Seed 300 thiết bị + 1.000 phiếu | Chạy thành công trên schema hiện tại |
| Build `start:prod` | Đạt (sau khi sửa #33) |
| CI GitHub Actions trên `develop` | Xanh tại `cd76110` |

## 2. Kết quả theo 7 tiêu chí nghiệm thu

Cột **Ảnh minh chứng** là ảnh giao diện cần chụp lúc demo, lưu vào thư mục `evidence/` theo đúng tên file.

| Mã | Tiêu chí | Kết quả phía server (SV06 đã kiểm tra) | Trạng thái | Ảnh minh chứng |
|---|---|---|---|---|
| TC-01 | 300 thiết bị | `seed:zentech` chèn 300 thiết bị. `GET /assets?page=1&limit=20` 12 ms, tìm `AST-150` 6 ms, ảnh QR `AST-150` 20 ms | ✅ Đạt (API) | `tc01-danh-sach-thiet-bi.png`, `tc01-qr-ast-150.png` |
| TC-02 | 1.000 Work Orders | Seed sinh đủ 1.000 phiếu (CLOSED 806, CANCELLED 65, COMPLETED 61, OPEN 27…). Lọc `status=CLOSED&limit=100` 21 ms, lọc theo khoảng ngày 12 ms | ✅ Đạt (API) | `tc02-danh-sach-phieu.png`, `tc02-loc-trang-thai.png` |
| TC-03 | 3 kiểu lịch bảo dưỡng | Không thuộc phạm vi kiểm thử tự động của SV06; chờ demo của SV03/SV04 | ⏳ Chờ demo | `tc03-lich-thoi-gian.png`, `tc03-lich-gio-chay.png`, `tc03-lich-nguong.png` |
| TC-04 | Đồng bộ Offline/Online | API `POST /sync/batch` nhận lô thao tác offline, trả `SYNCED`; gửi lại không xử lý lặp (CF-03) | ✅ Đạt (API), chờ demo app SV05 | `tc04-offline-pending.png`, `tc04-online-synced.png` |
| TC-05 | Xử lý xung đột | CF-01…CF-06: phụ tùng cuối cùng chỉ xuất 1 lần, tồn = 0 không âm; người sau nhận 409 rõ ràng; phiếu giao lại → KTV cũ `CONFLICT` | ✅ Đạt | `tc05-thong-bao-xung-dot.png`, `tc05-log-giao-dich-kho.png` |
| TC-06 | MTTR & MTBF | Seed 489 lần hỏng, MTTR toàn hệ thống 4,29 h; API `/history` khớp số liệu tính bằng SQL (kiểm tra ở tuần 4) | ✅ Đạt (API), chờ ảnh Dashboard SV04 | `tc06-dashboard-kpi.png` |
| TC-07 | CI/CD tự động | Mỗi PR vào `develop` chạy `ci.yml` (lint, test, build). 20 lượt gần nhất: 17 xanh, 3 đỏ (đã sửa trên PR) | ✅ Đạt | `tc07-github-actions.png` |

## 3. Lỗi phát hiện trong quá trình kiểm thử

| Mã | Mô tả | Issue | Trạng thái |
|---|---|---|---|
| BUG-01 | API SV02 không yêu cầu đăng nhập | #17 | Đã sửa, đã kiểm tra lại |
| BUG-02 | WorkOrder entity chưa đăng ký, backend không khởi động | #18 | Đã sửa |
| BUG-03 | Seed lỗi kiểu enum, không chèn được 300 thiết bị | #19 | Đã sửa, đã kiểm tra lại |
| BUG-04 | Chưa có seed roles/users, hệ thống mới không đăng nhập được | #20 | Đã sửa |
| BUG-05 | `start:prod` lỗi `Cannot find module dist/main` | #33 | Đã sửa, đã kiểm tra lại 09/12 |

Ghi chú 09/12: test "Cập nhật thông tin thiết bị" trượt 409 vì backend mới cấm sửa `operatingHours` trực tiếp (phải qua chỉ số đồng hồ, commit `6473c0a`). Đây là quy tắc nghiệp vụ mới, không phải lỗi: đã sửa test và thêm test kiểm tra quy tắc này.

## 4. Kết luận

Phía server đáp ứng các tiêu chí TC-01, 02, 05, 07 và phần API của TC-04, 06. Còn lại cần ảnh giao diện Web/Mobile lúc demo (TC-03, TC-04, TC-06) do SV03, SV04, SV05 phụ trách.

## 5. Cách chạy lại toàn bộ

```bash
docker compose up -d
cd backend && npm run build && npm run start:prod   # cửa sổ riêng
npm run seed:zentech
docker exec -i smart_cmms_postgres psql -U postgres -d smart_cmms_db < devops/seed/seed_1000_work_orders.sql
docker exec -i smart_cmms_postgres psql -U postgres -d smart_cmms_db < devops/postman/seed-test-users.sql
npx newman@6 run devops/postman/smart-cmms.postman_collection.json -e devops/postman/local.postman_environment.json
node devops/conflict-tests/conflict-test.mjs
```
