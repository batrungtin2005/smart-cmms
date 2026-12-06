# KẾ HOẠCH TASK TUẦN 6 THEO NGÀY — TÍCH HỢP, NÂNG CẤP TÍNH NĂNG & NGHIỆM THU (07/12 – 13/12/2026)

**Dự án:** Smart CMMS (DT05) — Zentech Company  
**Mục tiêu tuần:**
1. **Lấp toàn bộ khoảng trống kỹ thuật trước bảo vệ:** Trọng tâm là ghép nối 100% Frontend Web với Backend thật, hoàn thiện các tính năng còn thiếu theo đề bài, bổ sung Unit Test cho Backend/Frontend, chạy Flutter CI và tổng duyệt E2E trên dữ liệu thật (300 thiết bị & 1.000 Work Orders).
2. **Chuẩn hóa quy trình Git & tăng sản lượng commit thật (Mục tiêu ≥ 60–80+ commits/tuần):** Mọi thành viên chuyển từ làm dồn 1 cục sang mô hình **1 Task nhỏ = 1 Issue = 1 Nhánh ngắn = 2–4 Commit nhỏ có ý nghĩa + 1 Pull Request**.

---

## 0. QUY TẮC GIT BẮT BUỘC CHO TUẦN NÀY (ĐỌC KỸ TRƯỚC KHI CODE)

### 0.1. Sửa ngay cấu hình `git config` (tránh commit bị ghi tên `unknown` hoặc tách 2 nick)
Trước khi code ngày Thứ 2, **tất cả 6 thành viên** chạy lệnh sau tại thư mục `smart-cmms`:
```bash
git config user.name "<Ten-GitHub-Chinh-Thuc>"
git config user.email "<Email-Da-Dang-Ky-GitHub>"
git config -l | grep user
```

### 0.2. Quy trình 5 bước để vừa sạch code, vừa có lịch sử commit dày & đẹp
> **TUYỆT ĐỐI KHÔNG** tạo commit rỗng, sửa khoảng trắng hay spam commit ảo. Thay vào đó, hãy chia nhỏ từng đầu việc thật:

1. **Bước 1 — Kéo `develop` mới nhất & tạo nhánh ngắn theo từng task:**
   ```bash
   git checkout develop
   git pull origin develop
   git checkout -b <loai>/<svXX>-<ten-task-ngan>
   # Ví dụ: feat/sv04-api-client-login, test/sv01-auth-spec, fix/sv03-reports-filter
   ```
2. **Bước 2 — Commit theo từng mốc hoàn thành nhỏ (mỗi ngày 2–4 commits thật):**
   - Ví dụ khi làm 1 màn hình Frontend:
     - Commit 1: `feat(sv04): add service api functions for assets and locations`
     - Commit 2: `feat(sv04): connect Assets page to paginated backend API`
     - Commit 3: `feat(sv04): add asset QR image preview and maintenance history modal`
   - Ví dụ khi viết test Backend:
     - Commit 1: `test(sv02): add unit tests for LocationsService tree and CRUD`
     - Commit 2: `test(sv02): add unit tests for HistoryService metrics calculation`
3. **Bước 3 — Chạy kiểm tra local trước khi push:**
   - Backend: `npm --prefix backend run build` và `npm --prefix backend test`
   - Frontend: `npm --prefix frontend run build`
   - Mobile: `flutter analyze` và `flutter test`
4. **Bước 4 — Push nhánh & mở Pull Request vào `develop` (gắn `Closes #<so_issue>`).**
5. **Bước 5 — Leader (SV01) review và bấm `Create a merge commit`** (giữ nguyên từng commit nhỏ, không squash gộp mất lịch sử).

---

## 1. BẢNG THỐNG KÊ KPI TASK & COMMIT MỚI TRONG TUẦN (07/12 – 13/12)

| Thành viên | Số PR mới dự kiến | Số Commit trực tiếp | Trọng tâm kỹ thuật trong tuần |
|---|:---:|:---:|---|
| **SV01 – Ba Trung Tin (Lead)** | 4 PRs | 8–10 (+20 merge commits) | Xác minh Issue #33, Unit Test `auth` & `guards`, Tài liệu SRS & Runbook Demo, Review & Merge toàn bộ PR của nhóm, Release `main` |
| **SV02 – Lê Đức Thiện (BE Asset)** | 3 PRs | 7–9 | Unit Test `locations` & `history`, tối ưu API filter/pagination & BOM cho Frontend, kiểm tra idempotent seed 300 máy |
| **SV03 – Mai Văn Hào (BE WO/Sync)** | 3 PRs | 8–10 | Unit Test `notifications` & edge-case xung đột `sync`, chuẩn hóa payload `/reports` & `/schedules` cho Frontend, hỗ trợ debug Mobile Sync |
| **SV04 – Nguyễn Hoàng Bảo (FE Web)** | **8 PRs** | **18–22** | **Ưu tiên số 1:** Thay thế 100% Mock Data bằng API thật cho toàn bộ 8 trang Web, bổ sung History/BOM/Material Approval/Notification Bell/Export CSV & Vitest |
| **SV05 – Bùi Trọng Huy (Mobile)** | 4 PRs | 8–10 | Fix `git config`, test QR thật với 300 máy, nâng cấp màn hình xem lịch sử máy & xử lý `CONFLICT` (Retry/Discard), hướng dẫn demo APK |
| **SV06 – Đỗ Hoàng Anh (QA/DevOps)** | 4 PRs | 10–13 | Thêm `flutter test` & `lint` vào CI, viết One-click Demo Script, **Bug Hunt chéo toàn hệ thống** (tạo Issue cho từng lỗi), Báo cáo nghiệm thu 7 tiêu chí |
| **TỔNG CỘNG TOÀN NHÓM** | **26 PRs** | **~59–74 commits code + ~26 merge commits = ~85–100 commits** | **Hệ thống liên thông 100% Web – Backend – Mobile, đủ 7 tiêu chí nghiệm thu** |

---

## 2. LỊCH TASK CHI TIẾT TỪNG NGÀY (THỨ 2 $\to$ CHỦ NHẬT)

### NGÀY 1 — THỨ 2 (07/12/2026): ĐỒNG BỘ GIT, ĐÓNG ISSUE TỒN & KHUNG TÍCH HỢP
*Mục tiêu ngày: Cả nhóm fix Git config, giải quyết nền tảng CI/build và dựng xong cầu nối API cho Web.*

- **SV01 (Leader):**
  - Nhánh `fix/33-verify-prod-build`: Chạy kiểm tra thực tế `npm --prefix backend run build && npm --prefix backend run start:prod` để xác nhận `backend/tsconfig.build.json` hoạt động đúng, cập nhật hướng dẫn chạy production vào `README.md` và **Close Issue #33** *(2 commits)*.
  - Nhánh `docs/sv01-srs-and-git-guide`: Đưa tài liệu đặc tả SRS chuẩn lên `docs/00_srs_dac_ta_yeu_cau.md` *(1–2 commits)*.
- **SV02 (BE Asset):**
  - Nhánh `test/sv02-locations-spec`: Viết bộ unit test `backend/src/modules/locations/locations.service.spec.ts` (test `tree`, CRUD, chặn xóa vị trí đang chứa máy) *(2 commits)*.
- **SV03 (BE WO/Sync):**
  - Nhánh `test/sv03-notifications-spec`: Viết unit test `backend/src/modules/notifications/notifications.service.spec.ts` (test danh sách thông báo quá hạn, đánh dấu đã đọc `read`, lỗi `NotFoundException`) *(2 commits)*.
- **SV04 (FE Web):**
  - Nhánh `feat/sv04-api-client-auth`:
    - Tạo `frontend/src/services/api-client.ts`: Cấu hình `VITE_API_URL` (`http://localhost:3000/api/v1`), tự động gắn `Authorization: Bearer <token>`, tự động mở bọc response `{ success, data }` của `TransformInterceptor`, xử lý `401` redirect về `/login`.
    - Nối API thật `POST /api/v1/auth/login` & `GET /api/v1/auth/me` vào `Login.tsx` + thêm `AuthContext` & `ProtectedRoute` *(3 commits)*.
- **SV05 (Mobile):**
  - Chạy `git config user.name` & `user.email` chuẩn tài khoản GitHub.
  - Nhánh `fix/sv05-asset-history-cache`: Bổ sung hiển thị **Lịch sử bảo trì gần nhất của thiết bị** (`GET /api/v1/assets/:id/history`) ngay trong màn hình tra cứu QR để đúng nghiệp vụ "xem bệnh án máy tại hiện trường" *(2–3 commits)*.
- **SV06 (QA/DevOps):**
  - Nhánh `ci/sv06-flutter-and-lint`: Cập nhật `.github/workflows/ci.yml` bổ sung job `mobile-checks` chạy `flutter analyze` & `flutter test` cho thư mục `mobile/`; thêm script `lint` thật (hoặc `prettier --check` / `tsc --noEmit`) cho Backend & Frontend *(3 commits)*.

---

### NGÀY 2 — THỨ 3 (08/12/2026): TÍCH HỢP PHÂN HỆ TÀI SẢN (300 MÁY), NGƯỜI DÙNG & KHO PHỤ TÙNG
*Mục tiêu ngày: Web Admin hiển thị 100% dữ liệu thật từ PostgreSQL cho Users, Assets, QR Code và Parts.*

- **SV01 (Leader):**
  - Nhánh `test/sv01-auth-guard-spec`: Viết unit test cho `auth.service.spec.ts` (login đúng/sai mật khẩu, bcrypt, khóa user, tạo user) và `roles.guard.spec.ts` *(3 commits)*.
  - Review & merge các PR Ngày 1 vào `develop`.
- **SV02 (BE Asset):**
  - Nhánh `test/sv02-history-spec`: Viết unit test cho `backend/src/modules/history/history.service.spec.ts` (test ghi log sự kiện và tính `cached_mttr_hours`, `cached_mtbf_hours`) *(2 commits)*.
  - Nhánh `fix/sv02-assets-parts-pagination`: Kiểm tra cùng SV04 định dạng trả về của `GET /api/v1/assets`, `GET /api/v1/locations/tree`, `GET /api/v1/parts` để đảm bảo phân trang 300 thiết bị & lọc theo xưởng chạy mượt *(2 commits)*.
- **SV03 (BE WO/Sync):**
  - Nhánh `test/sv03-sync-conflict-edgecases`: Bổ sung test case cho `sync.service` (test trùng `operationUuid` idempotency, test 2 kỹ thuật viên cùng xuất phụ tùng cuối cùng dẫn đến `CONFLICT` không âm kho) *(2–3 commits)*.
- **SV04 (FE Web):**
  - Nhánh `feat/sv04-users-rbac-api`: Nối API thật `GET/POST /api/v1/auth/users`, `PATCH /api/v1/auth/users/:id/status`, `GET /api/v1/auth/roles` vào `Users.tsx`; ẩn/hiện menu trên `Layout.tsx` theo Role (`ADMIN`, `MAINTENANCE_MANAGER`) *(2–3 commits)*.
  - Nhánh `feat/sv04-assets-qr-real-api`: Nối API thật `GET /api/v1/assets`, `GET /api/v1/locations/tree`, `GET /api/v1/assets/:id/qr-image`, `GET /api/v1/assets/:id/history` vào `Assets.tsx` — hiển thị đủ **300 thiết bị thật**, phân trang phía server, xem hồ sơ bệnh án máy và **in nhãn mã QR** *(3 commits)*.
- **SV05 (Mobile):**
  - Nhánh `test/sv05-qr-300-assets`: Test thực tế luồng đăng nhập & quét/tra cứu mã QR của 300 thiết bị thật từ Backend trên máy ảo/máy thật; sửa lỗi parse JSON nếu response wrapper thay đổi và bổ sung test case *(2 commits)*.
- **SV06 (QA/DevOps):**
  - Nhánh `chore/sv06-one-click-demo-setup`: Viết script `devops/setup-demo.ps1` (và `setup-demo.sh`) tự động hóa từ A-Z: khởi động `docker compose up -d` $\to$ chạy migration/backend $\to$ seed 300 máy (`seed:zentech`) $\to$ seed 1.000 WO (`seed_1000_work_orders.sql`) $\to$ verify count trong DB *(2–3 commits)*.

---

### NGÀY 3 — THỨ 4 (09/12/2026): TÍCH HỢP WORK ORDER (1.000 PHIẾU), KHO & 3 KIỂU LỊCH PM
*Mục tiêu ngày: Toàn bộ luồng nghiệp vụ chính (Kho + Work Order + Duyệt vật tư + 3 kiểu Lịch bảo dưỡng) chạy thật trên Web & Mobile.*

- **SV01 (Leader):**
  - Review & merge các PR Ngày 2; kiểm tra phân quyền RBAC trên Swagger giữa `ADMIN`, `MAINTENANCE_MANAGER` và `TECHNICIAN`.
- **SV02 (BE Asset):**
  - Nhánh `chore/sv02-seed-idempotent-verify`: Chạy thử `npm run seed:zentech` 2 lần liên tiếp đảm bảo không lỗi trùng khóa; bổ sung Swagger `@ApiResponse` chi tiết cho `PartsController` & `PartTransactionsController` *(2 commits)*.
- **SV03 (BE WO/Sync):**
  - Nhánh `fix/sv03-wo-pm-fe-contract`: Kiểm tra và điều chỉnh query filter cho `GET /api/v1/work-orders` (lọc theo status, priority, search trên 1.000 WO) và `GET /api/v1/schedules` / `GET /api/v1/schedules/due` khớp UI của SV04 *(2–3 commits)*.
- **SV04 (FE Web):**
  - Nhánh `feat/sv04-parts-transactions-api`: Nối API thật `GET /api/v1/parts`, `GET /api/v1/parts/alerts/low-stock`, `GET /api/v1/parts/:id/transactions`, `POST /api/v1/part-transactions/import`, `POST /api/v1/part-transactions/export` vào `Parts.tsx` — bổ sung modal xem **Lịch sử xuất/nhập kho của từng phụ tùng** và **Định mức BOM theo thiết bị** (`GET /api/v1/parts/bom/asset/:assetId`) *(3 commits)*.
  - Nhánh `feat/sv04-work-orders-real-api`: Nối API thật `/api/v1/work-orders` (phân trang server trên 1.000 phiếu, gán KTV `PATCH /:id/assign`, chuyển trạng thái `PATCH /:id/status`, **nghiệm thu đóng/yêu cầu làm lại** `PATCH /:id/verify`) + tab duyệt yêu cầu vật tư (`GET /api/v1/material-requests`, `approve`/`reject`) *(3–4 commits)*.
- **SV05 (Mobile):**
  - Nhánh `feat/sv05-conflict-retry-ui`: Cải thiện màn hình `sync_queue_page.dart`: hiển thị rõ mã lỗi & thông báo khi server trả về `CONFLICT` (hết tồn kho), hỗ trợ nút **Thử đồng bộ lại** hoặc **Hủy bỏ thao tác xung đột** để KTV xử lý được khi demo *(3 commits)*.
- **SV06 (QA/DevOps):**
  - Nhánh `test/sv06-postman-sync-pm-update`: Chạy lại toàn bộ Postman Collection (81 requests) trên nhánh `develop` mới nhất, bổ sung test cases cho `material-requests` và `reading-imports` *(2–3 commits)*.

---

### NGÀY 4 — THỨ 5 (10/12/2026): HOÀN THIỆN LỊCH 3 KIỂU, DASHBOARD MTTR/MTBF, CẢNH BÁO QUÁ HẠN & XUẤT BÁO CÁO
*Mục tiêu ngày: Hoàn thiện 100% các tính năng ăn điểm cao khi thuyết trình (3 kiểu lịch PM, Notification quá hạn, biểu đồ MTTR/MTBF thật, Export CSV).*

- **SV01 (Leader):**
  - Review & merge các PR Ngày 3; test thử luồng `login` $\to$ `create WO` $\to$ `assign KTV` $\to$ `Mobile sync` $\to$ `verify`.
- **SV02 (BE Asset):**
  - Phối hợp SV04 & SV06 kiểm tra hiệu năng truy vấn trên 300 máy + lịch sử thay thế linh kiện; fix các lỗi validate DTO phát sinh khi nhập liệu từ Web *(2 commits)*.
- **SV03 (BE WO/Sync):**
  - Nhánh `fix/sv03-reports-kpi-polish`: Kiểm tra độ chính xác công thức `GET /api/v1/reports/dashboard` và `GET /api/v1/reports/kpi/mttr-mtbf` trên bộ 1.000 WO seed (`seed_1000_work_orders.sql`), tối ưu tốc độ phản hồi < 200ms *(2 commits)*.
- **SV04 (FE Web):**
  - Nhánh `feat/sv04-schedules-readings-api`: Nối API `/api/v1/schedules` & `/api/v1/schedules/due` vào `Schedules.tsx`; bổ sung modal **Nhập chỉ số giờ chạy máy / Nhiệt độ / Độ rung (`POST /api/v1/readings`)** và **Import file Excel (`POST /api/v1/reading-imports/preview` & `confirm`)** để demo ngay trên Web lúc 2 kiểu lịch Usage-based & Condition-based tự động sinh Work Order *(3 commits)*.
  - Nhánh `feat/sv04-dashboard-reports-notifications`:
    - Nối `Dashboard.tsx` & `Reports.tsx` vào `GET /api/v1/reports/dashboard` và `GET /api/v1/reports/kpi/mttr-mtbf`.
    - Bổ sung nút **Xuất báo cáo CSV** trên `Reports.tsx` (báo cáo danh sách máy kém tin cậy / MTTR & MTBF).
    - Bổ sung **Chuông Thông báo quá hạn** trên `Layout.tsx` gọi `GET /api/v1/notifications` & `PATCH /api/v1/notifications/:id/read` *(3–4 commits)*.
- **SV05 (Mobile):**
  - Nhánh `test/sv05-conflict-widget-tests`: Viết thêm widget test & integration test cho luồng hiển thị `CONFLICT` và xem lịch sử máy *(2 commits)*.
- **SV06 (QA/DevOps):**
  - Khởi động môi trường sạch bằng `setup-demo`, chuẩn bị **Bảng Kịch bản Bug Hunt** cho ngày Thứ 6.

---

### NGÀY 5 — THỨ 6 (11/12/2026): NGÀY BUG HUNT & KIỂM THỬ CHÉO E2E TOÀN HỆ THỐNG
*Mục tiêu ngày: Toàn đội kiểm thử chéo 7 tiêu chí nghiệm thu, log mọi bug nhỏ thành GitHub Issue và sửa ngay trong ngày.*

- **SV06 (QA/DevOps — Điều phối Bug Hunt):**
  - Chạy kiểm thử toàn diện 7 tiêu chí nghiệm thu (300 thiết bị, 1.000 WO, 3 kiểu lịch PM, Offline/Online, Xung đột kho, MTTR/MTBF, CI/CD).
  - Cứ phát hiện 1 lỗi (sai hiển thị, thiếu validate, lỗi 400/500, lệch DTO giữa FE/Mobile và BE) $\to$ **Tạo 1 GitHub Issue riêng** và gán đúng cho `SV02` / `SV03` / `SV04` / `SV05`.
  - Nhánh `test/sv06-bug-hunt-results`: Cập nhật kết quả chạy thực tế vào `devops/test-plans/test_matrix.md` *(2–3 commits)*.
- **SV02, SV03, SV04, SV05:**
  - Mỗi bạn nhận các Issue được SV06 log $\to$ tạo nhánh `fix/<so-issue>-<mo-ta>` $\to$ sửa dứt điểm lỗi + viết test chống lặp lại $\to$ mở PR kèm `Closes #<so-issue>` *(mỗi người ~2–4 commits sửa lỗi thật)*.
- **SV01 (Leader):**
  - Review nhanh và merge các PR fix bug vào `develop`.

---

### NGÀY 6 — THỨ 7 (12/12/2026): ĐÓNG GÓI TEST FRONTEND, HOÀN TẤT BÁO CÁO QA & DIỄN TẬP OFFLINE
*Mục tiêu ngày: Toàn bộ CI (Backend + Frontend + Mobile) xanh 100%, hoàn tất tài liệu nghiệm thu.*

- **SV04 (FE Web):**
  - Nhánh `test/sv04-frontend-vitest`: Cài `vitest`, `@testing-library/react`, `@testing-library/jest-dom`; viết unit test cho `api-client`, `Login` và `Assets`/`WorkOrders` filter; chỉnh sửa script `"test"` trong `frontend/package.json` *(3 commits)*.
- **SV05 (Mobile):**
  - Nhánh `docs/sv05-apk-and-offline-demo`: Build thử file APK release/debug trên máy Android thật, diễn tập kịch bản tắt Wi-Fi/4G $\to$ quét QR `AST-042` $\to$ ghi nhận thay lọc gió $\to$ bật mạng $\to$ đồng bộ xung đột; cập nhật hướng dẫn build & demo vào `mobile/README.md` *(2 commits)*.
- **SV06 (QA/DevOps):**
  - Nhánh `docs/sv06-final-acceptance-report`: Viết báo cáo tổng kết `devops/02_bao_cao_nghiem_thu_cuoi_ky.md` với số liệu test thực tế của 7 tiêu chí nghiệm thu, kết quả Postman 81/81 pass và hướng dẫn kiểm tra *(2–3 commits)*.
- **SV01 (Leader):**
  - Nhánh `docs/sv01-defense-demo-runbook`: Viết tài liệu `docs/07_kich_ban_demo_nghiem_thu.md` (chi tiết từng bước mở Docker, tài khoản demo Admin/Manager/Technician, trình tự bấm nút từ phút 1 đến phút 15 khi bảo vệ trước Hội đồng) *(2 commits)*.

---

### NGÀY 7 — CHỦ NHẬT (13/12/2026): TỔNG DUYỆT, MERGE `DEVELOP` $\to$ `MAIN` & KHÓA PHIÊN BẢN BẢO VỆ
*Mục tiêu ngày: Đóng băng tính năng, merge toàn bộ về `main`, tag phiên bản `v1.0.0` và tổng duyệt thuyết trình.*

- **Cả nhóm (SV01–SV06):**
  - Họp tổng duyệt 1 lượt toàn bộ kịch bản demo 15 phút trên nhánh `develop` (chạy trên 1 máy sạch từ lệnh setup demo).
  - Xử lý nốt các lỗi hiển thị / chính tả cuối cùng (nếu có) qua PR nhỏ vào `develop` *(1–2 commits)*.
- **SV01 (Leader):**
  - Tạo Pull Request tổng hợp từ `develop` $\to$ `main`: `release: v1.0.0 - Smart CMMS Defense Ready`.
  - Xác nhận CI Pipeline (`Backend Lint, Test & Build`, `Frontend Lint & Build`, `Mobile Flutter Test`) đều **xanh (Success)** trên `main`.
  - Tạo Git tag `v1.0.0` đánh dấu mốc nghiệm thu chính thức.

---

## 3. DANH SÁCH TÍNH NĂNG CẦN BỔ SUNG / NÂNG CẤP TRONG TUẦN (TÓM TẮT CHO CẢ NHÓM)

1. **Web Portal (`frontend` - SV04):** Chuyển toàn bộ 8 trang từ Mock Data sang API thật; bổ sung **Lịch sử bảo trì từng máy**, **Lịch sử giao dịch từng phụ tùng**, **Định mức BOM**, **Nghiệm thu Work Order (`verify`) & Duyệt yêu cầu vật tư (`material-requests`)**, **Form nhập/Import Excel chỉ số kích hoạt PM**, **Chuông thông báo quá hạn (`notifications`)**, và **Nút xuất CSV báo cáo MTTR/MTBF**.
2. **Mobile App (`mobile` - SV05):** Bổ sung hiển thị **Lịch sử sửa chữa máy ngay sau khi quét QR** và hoàn thiện giao diện **xử lý khi gặp `CONFLICT`** (Retry / Discard).
3. **Backend (`backend` - SV01, SV02, SV03):** Phủ Unit Test cho 4 module còn trống (`auth`, `locations`, `history`, `notifications`), xác minh đóng **Issue #33** (`start:prod`), tối ưu filter/pagination 1.000 WO và tốc độ API báo cáo.
4. **DevOps & QA (`devops` & `.github` - SV06):** Thêm **Flutter CI** & script **Lint** thật vào GitHub Actions, thêm test **Vitest** cho Frontend, làm **One-click Demo Script** (`setup-demo`) và tổ chức **Bug Hunt** thực tế trước bảo vệ.
