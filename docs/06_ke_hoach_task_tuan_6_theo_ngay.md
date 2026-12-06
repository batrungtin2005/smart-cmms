# KẾ HOẠCH CÔNG VIỆC TUẦN 6 (07/12 – 13/12/2026)

Dự án: Smart CMMS (DT05)

---

## Quy định Git chung

1. Kiểm tra lại cấu hình tác giả Git trước khi làm việc:
```bash
git config user.name "<Ten-GitHub>"
git config user.email "<Email-GitHub>"
```

2. Tạo nhánh mới từ `develop` cho từng đầu việc (không làm chung nhiều chức năng vào 1 nhánh):
```bash
git checkout develop
git pull origin develop
git checkout -b <loai>/<svXX>-<ten-task>
```

3. Chia nhỏ commit theo từng phần hoàn thành (API service, UI, test, fix lỗi). Chạy build/test trước khi mở Pull Request về `develop`:
- Backend: `npm --prefix backend run build` và `npm --prefix backend test`
- Frontend: `npm --prefix frontend run build`
- Mobile: `flutter analyze` và `flutter test`

4. Gắn mã Issue (nếu có) vào mô tả PR (`Closes #<id>`). Leader review và merge bằng `Create a merge commit`.

---

## Bảng phân công tổng hợp

| Thành viên | Số PR | Đầu việc chính |
|---|:---:|---|
| **SV01 – Ba Trung Tin (Leader)** | 4 | Kiểm tra `start:prod` & đóng Issue #33; Unit test `auth` & `roles.guard`; Cập nhật SRS & kịch bản demo; Review/merge PR & release `main` |
| **SV02 – Lê Đức Thiện (BE Asset)** | 3 | Unit test `locations` & `history`; Chỉnh API filter/pagination cho Web; Kiểm tra chạy lại `seed:zentech` |
| **SV03 – Mai Văn Hào (BE WO/Sync)** | 3 | Unit test `notifications` & conflict `sync`; Chỉnh filter/response `/work-orders`, `/schedules`, `/reports`; Hỗ trợ tích hợp Web/Mobile |
| **SV04 – Nguyễn Hoàng Bảo (FE Web)** | 8 | Nối API thật cho toàn bộ 8 trang Web (thay Mock Data); Bổ sung xem lịch sử máy, lịch sử phụ tùng, BOM, duyệt vật tư, nghiệm thu WO, nhập chỉ số PM, thông báo quá hạn, xuất CSV & test Vitest |
| **SV05 – Bùi Trọng Huy (Mobile)** | 4 | Chỉnh `git config`; Xem lịch sử bảo trì sau khi quét QR; Cải thiện màn hình xử lý `CONFLICT` (Retry/Discard); Test QR 300 máy & đóng gói APK |
| **SV06 – Đỗ Hoàng Anh (QA/DevOps)** | 4 | Thêm `flutter test` & `lint` vào CI; Script dựng nhanh Docker + seed dữ liệu; Kiểm thử E2E & log Issues; Báo cáo kiểm thử nghiệm thu |

---

## Lịch công việc theo ngày

### Thứ 2 (07/12/2026)

- **SV01:**
  - Nhánh `fix/33-verify-prod-build`: Chạy kiểm tra `npm --prefix backend run build && npm --prefix backend run start:prod`, cập nhật hướng dẫn chạy production ở `README.md`, đóng Issue #33.
  - Nhánh `docs/sv01-srs`: Đưa file `docs/00_srs_dac_ta_yeu_cau.md` lên repo.
- **SV02:**
  - Nhánh `test/sv02-locations-spec`: Viết `backend/src/modules/locations/locations.service.spec.ts` (`tree`, CRUD, ràng buộc xóa vị trí đang có thiết bị).
- **SV03:**
  - Nhánh `test/sv03-notifications-spec`: Viết `backend/src/modules/notifications/notifications.service.spec.ts` (`list`, `read`, `NotFoundException`).
- **SV04:**
  - Nhánh `feat/sv04-api-client-auth`:
    - Tạo `frontend/src/services/api-client.ts` (cấu hình `VITE_API_URL`, gắn Bearer token, unwrap `{ success, data }`, xử lý `401`).
    - Nối `Login.tsx` với `POST /api/v1/auth/login` và `GET /api/v1/auth/me`, thêm `ProtectedRoute`.
- **SV05:**
  - Chỉnh lại `git config user.name` và `user.email`.
  - Nhánh `feat/sv05-asset-history`: Hiển thị lịch sử bảo trì thiết bị (`GET /api/v1/assets/:id/history`) trong màn hình tra cứu QR.
- **SV06:**
  - Nhánh `ci/sv06-flutter-and-lint`: Thêm job `flutter analyze` và `flutter test` vào `.github/workflows/ci.yml`; thêm script `lint` cho `backend/package.json` và `frontend/package.json`.

---

### Thứ 3 (08/12/2026)

- **SV01:**
  - Nhánh `test/sv01-auth-guard-spec`: Viết `auth.service.spec.ts` và `roles.guard.spec.ts`.
  - Review và merge các PR ngày Thứ 2 vào `develop`.
- **SV02:**
  - Nhánh `test/sv02-history-spec`: Viết `backend/src/modules/history/history.service.spec.ts` (ghi log sự kiện và tính `cached_mttr_hours`, `cached_mtbf_hours`).
  - Nhánh `fix/sv02-assets-parts-pagination`: Kiểm tra và chỉnh lại query phân trang/lọc của `GET /api/v1/assets`, `GET /api/v1/locations/tree`, `GET /api/v1/parts` theo yêu cầu Frontend.
- **SV03:**
  - Nhánh `test/sv03-sync-conflict-spec`: Bổ sung test case cho `sync.service` (trùng `operationUuid` idempotency, 2 kỹ thuật viên xuất cùng phụ tùng cuối dẫn đến `CONFLICT` không âm kho).
- **SV04:**
  - Nhánh `feat/sv04-users-rbac-api`: Nối `Users.tsx` với `GET/POST /api/v1/auth/users`, `PATCH /api/v1/auth/users/:id/status`, `GET /api/v1/auth/roles`; phân quyền menu trên `Layout.tsx` theo role.
  - Nhánh `feat/sv04-assets-qr-api`: Nối `Assets.tsx` với `GET /api/v1/assets`, `GET /api/v1/locations/tree`, `GET /api/v1/assets/:id/qr-image`, `GET /api/v1/assets/:id/history` (phân trang server 300 thiết bị, xem chi tiết, lịch sử máy và in QR).
- **SV05:**
  - Nhánh `test/sv05-qr-300-assets`: Kiểm thử đăng nhập và quét QR với dữ liệu 300 thiết bị từ Backend, sửa lỗi parse JSON nếu phát sinh.
- **SV06:**
  - Nhánh `chore/sv06-demo-setup-script`: Viết script `devops/setup-demo.ps1` và `devops/setup-demo.sh` chạy `docker compose up -d`, seed 300 thiết bị (`seed:zentech`) và 1.000 Work Order (`seed_1000_work_orders.sql`).

---

### Thứ 4 (09/12/2026)

- **SV01:**
  - Review và merge các PR ngày Thứ 3; kiểm tra phân quyền RBAC các endpoint trên Swagger.
- **SV02:**
  - Nhánh `chore/sv02-seed-idempotent`: Kiểm tra chạy lại `npm run seed:zentech` nhiều lần không lỗi trùng khóa; bổ sung Swagger `@ApiResponse` cho `PartsController` và `PartTransactionsController`.
- **SV03:**
  - Nhánh `fix/sv03-wo-pm-filter`: Kiểm tra filter/pagination cho `GET /api/v1/work-orders` (trên 1.000 WO) và `GET /api/v1/schedules`, `GET /api/v1/schedules/due` khớp Frontend.
- **SV04:**
  - Nhánh `feat/sv04-parts-transactions-api`: Nối `Parts.tsx` với `GET /api/v1/parts`, `GET /api/v1/parts/alerts/low-stock`, `GET /api/v1/parts/:id/transactions`, `POST /api/v1/part-transactions/import`, `POST /api/v1/part-transactions/export`; thêm modal xem lịch sử giao dịch từng phụ tùng và định mức BOM theo máy (`GET /api/v1/parts/bom/asset/:assetId`).
  - Nhánh `feat/sv04-work-orders-api`: Nối `WorkOrders.tsx` với `/api/v1/work-orders` (phân trang server 1.000 phiếu, gán KTV `PATCH /:id/assign`, đổi trạng thái `PATCH /:id/status`, nghiệm thu `PATCH /:id/verify`) và tab duyệt yêu cầu vật tư (`GET /api/v1/material-requests`, `approve`/`reject`).
- **SV05:**
  - Nhánh `feat/sv05-conflict-retry-ui`: Cập nhật `sync_queue_page.dart` hiển thị chi tiết lỗi `CONFLICT` khi thiếu tồn kho, thêm nút thử lại (Retry) và hủy thao tác (Discard).
- **SV06:**
  - Nhánh `test/sv06-postman-update`: Chạy lại Postman Collection (81 requests) trên `develop` và bổ sung test cases cho `material-requests`, `reading-imports`.

---

### Thứ 5 (10/12/2026)

- **SV01:**
  - Review và merge các PR ngày Thứ 4.
- **SV02:**
  - Phối hợp SV04, SV06 sửa các lỗi validate DTO khi nhập liệu tài sản/phụ tùng từ Web.
- **SV03:**
  - Nhánh `fix/sv03-reports-kpi`: Kiểm tra công thức và dữ liệu trả về của `GET /api/v1/reports/dashboard` và `GET /api/v1/reports/kpi/mttr-mtbf` trên bộ 1.000 WO seed.
- **SV04:**
  - Nhánh `feat/sv04-schedules-readings-api`: Nối `Schedules.tsx` với `/api/v1/schedules` và `/api/v1/schedules/due`; thêm form nhập chỉ số (`POST /api/v1/readings`) và import Excel (`POST /api/v1/reading-imports/preview`, `confirm`).
  - Nhánh `feat/sv04-dashboard-reports-notifications`:
    - Nối `Dashboard.tsx` và `Reports.tsx` với `GET /api/v1/reports/dashboard` và `GET /api/v1/reports/kpi/mttr-mtbf`.
    - Thêm nút xuất file CSV báo cáo trên `Reports.tsx`.
    - Thêm mục thông báo quá hạn trên `Layout.tsx` (`GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`).
- **SV05:**
  - Nhánh `test/sv05-conflict-widget-tests`: Viết widget test cho màn hình lịch sử bảo trì và trạng thái `CONFLICT`.
- **SV06:**
  - Chạy `setup-demo` dựng dữ liệu chuẩn bị kiểm thử chéo toàn hệ thống ngày Thứ 6.

---

### Thứ 6 (11/12/2026)

- **SV06:**
  - Chạy kiểm thử toàn bộ 7 tiêu chí nghiệm thu (300 thiết bị, 1.000 WO, 3 kiểu lịch PM, đồng bộ offline/online, xung đột kho, MTTR/MTBF, CI/CD).
  - Tạo GitHub Issue cho từng lỗi phát hiện và gán cho thành viên phụ trách.
  - Nhánh `test/sv06-bug-hunt`: Cập nhật kết quả kiểm thử vào `devops/test-plans/test_matrix.md`.
- **SV02, SV03, SV04, SV05:**
  - Nhận Issue được gán, tạo nhánh `fix/<so-issue>-<mo-ta>` sửa lỗi kèm test, mở PR `Closes #<so-issue>`.
- **SV01:**
  - Review và merge các PR sửa lỗi vào `develop`.

---

### Thứ 7 (12/12/2026)

- **SV04:**
  - Nhánh `test/sv04-frontend-vitest`: Cài `vitest`, `@testing-library/react`, `@testing-library/jest-dom`; viết test cho `api-client`, `Login` và bộ lọc `Assets`/`WorkOrders`; cập nhật script `test` trong `frontend/package.json`.
- **SV05:**
  - Nhánh `docs/sv05-apk-demo`: Build APK kiểm thử trên máy Android thật (tắt mạng -> quét QR -> đổi phụ tùng -> bật mạng -> đồng bộ xung đột), cập nhật hướng dẫn build và biến `API_BASE_URL` vào `mobile/README.md`.
- **SV06:**
  - Nhánh `docs/sv06-acceptance-report`: Lập báo cáo `devops/02_bao_cao_nghiem_thu_cuoi_ky.md` kèm kết quả chạy 7 tiêu chí nghiệm thu và Postman.
- **SV01:**
  - Nhánh `docs/sv01-demo-runbook`: Viết `docs/07_kich_ban_demo_nghiem_thu.md` (các bước khởi chạy Docker, tài khoản test theo từng role và luồng thao tác demo).

---

### Chủ Nhật (13/12/2026)

- **Cả nhóm:**
  - Chạy thử toàn bộ luồng demo trên nhánh `develop` từ dữ liệu sạch.
  - Sửa các lỗi giao diện/hiển thị còn sót (nếu có) qua PR vào `develop`.
- **SV01:**
  - Tạo PR tổng hợp từ `develop` sang `main`, xác nhận CI Pipeline pass toàn bộ các job và tạo tag `v1.0.0`.
