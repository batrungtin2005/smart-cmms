# KẾ HOẠCH CÔNG VIỆC TUẦN 7 — VÁ LỖI TÍCH HỢP FRONTEND, BỔ SUNG TEST & HOÀN THIỆN (17/12 – 20/12/2026)

Dự án: Smart CMMS (DT05)  
Mục tiêu tuần tới Chủ Nhật (20/12/2026): Hoàn tất vá toàn bộ lỗi tích hợp Web–Backend, bổ sung unit test còn thiếu và đạt tối thiểu 70 commits hợp lệ trên GitHub.

---

## Quy tắc Git tuần này

1. Mọi đầu việc tách thành **1 nhánh riêng** từ `develop` (`fix/...`, `feat/...`, `test/...`, `ci/...`, `chore/...`).
2. Chia nhỏ mỗi nhánh thành **2–4 commit theo từng bước** (viết/sửa code $\to$ viết/cập nhật test $\to$ chạy build pass).
3. Chạy kiểm tra trước khi mở PR vào `develop`:
   - Backend: `npm --prefix backend run build` và `npm --prefix backend test`
   - Frontend: `npm --prefix frontend run build` và `npm --prefix frontend test`
   - Mobile: `cd mobile && flutter analyze && flutter test`
4. Leader review và merge bằng **Create a merge commit** (không squash).

---

## Bảng thống kê task & mục tiêu commit (17/12 – 20/12/2026)

| Thành viên | Số PR mới | Mục tiêu Commit | Đầu việc cần thực hiện |
|---|:---:|:---:|---|
| **SV01 – Ba Trung Tin (Lead)** | 3 PRs | 6–8 *(+23 merge PR)* | Thêm `vitest` vào CI; Unit test `AuthController` & `HttpExceptionFilter`; Cập nhật tài liệu demo; Review & merge toàn bộ PR lên `develop` / `main` |
| **SV02 – Lê Đức Thiện (BE Asset)** | 3 PRs | 8–10 | Unit test `AssetsController` & `LocationsController`; Unit test `PartTransactionsService`; Kiểm tra `getQrCodeData` / `scan-qr` và hỗ trợ fix DTO |
| **SV03 – Mai Văn Hào (BE WO/Sync)** | 3 PRs | 8–10 | Unit test `MaterialRequestsService`; Unit test `ReadingsService` & `SchedulesController`; Hỗ trợ kiểm thử tích hợp `Login`, `WorkOrders`, `Reports` |
| **SV04 – Nguyễn Hoàng Bảo (FE Web)** | **8 PRs** | **20–24** | **Vá 7 lỗi tích hợp API thật ở Frontend** (`Login.tsx`, `Users.tsx`, `Layout.tsx`, `Dashboard.tsx`, `Reports.tsx`, `WorkOrders.tsx`, `Schedules.tsx`), sửa mock `Filters.test.tsx`, thêm unit test các trang còn thiếu & hoàn thiện CRUD trạng thái |
| **SV05 – Bùi Trọng Huy (Mobile)** | 3 PRs | 6–8 | Bổ sung widget test `LoginScreen` & `AssetLookupPage`; Bổ sung test offline cache phụ tùng & `material-requests`; Test liên thông Web Admin $\leftrightarrow$ Backend $\leftrightarrow$ Mobile qua LAN & cập nhật báo cáo |
| **SV06 – Đỗ Hoàng Anh (QA/DevOps)** | 3 PRs | 8–10 | Thêm job `mobile-checks` (`flutter test`) vào CI; Tạo script `setup-demo.ps1` / `.sh`; Chạy kiểm thử toàn bộ Web–Backend sau khi SV04 vá lỗi và cập nhật `03_test_report.md` |
| **TỔNG TOÀN NHÓM** | **23 PRs** | **~56–70 code + ~23 merge (~79–93 commits)** | **Đạt chỉ tiêu >= 70 commits trước 23:59 Chủ Nhật 20/12** |

---

## Chi tiết các lỗi Frontend cần SV04 xử lý ngay

1. **`frontend/src/pages/Login.tsx` (dòng 17–20) — Chặn hoàn toàn đăng nhập Web:**
   - Hiện trạng: Gửi `{ email, password }` tới `POST /auth/login`.
   - Backend (`backend/src/modules/auth/dto/login.dto.ts` + `ValidationPipe` với `forbidNonWhitelisted: true`): Chỉ nhận `{ username, password }` nên trả lỗi `400 Bad Request`.
   - Yêu cầu sửa: Đổi payload thành `{ username: email.trim(), password }`; cập nhật lại assertion trong `frontend/src/pages/Login.test.tsx`.

2. **`frontend/src/pages/Users.tsx` (dòng 101, 353) — Lỗi `roleId` khi tạo tài khoản mới:**
   - Hiện trạng: `onChange={(e) => setRoleId(e.target.value)}` lưu `roleId` dạng chuỗi (`string`), sau đó gửi thẳng lên `POST /auth/users`.
   - Backend (`backend/src/modules/auth/dto/create-user.dto.ts`): Yêu cầu `@IsInt() roleId: number` nên trả lỗi `400`.
   - Yêu cầu sửa: Ép kiểu `Number(roleId)` trong payload gửi lên và ở `onChange`; đồng thời bổ sung giao diện chỉnh sửa thông tin user (`PATCH /auth/users/:id`).

3. **Lỗi đọc thừa `.data` sau `apiClient` interceptor ở 5 file Frontend:**
   - Hiện trạng: `frontend/src/services/api-client.ts` đã tự động mở bọc `response.data.data ?? response.data`. Các file sau vẫn đọc `res.data?.data ?? res.data` nên nhận `undefined`:
     - `frontend/src/components/Layout.tsx` (dòng 80–85): Chuông `/notifications` luôn hiển thị `0`.
     - `frontend/src/pages/Dashboard.tsx` (dòng 135–167): Dữ liệu `/work-orders`, `/reports/dashboard`, `/reports/kpi/mttr-mtbf` bị trống.
     - `frontend/src/pages/Reports.tsx` (dòng 103–111, 145–149): Bảng KPI và dữ liệu xuất CSV bị trống.
     - `frontend/src/pages/WorkOrders.tsx` (dòng 286–597): 12 lệnh gọi `apiClient` đều đọc `res.data`.
     - `frontend/src/pages/Schedules.tsx` (dòng 296–564): Danh sách lịch, readings, import Excel đọc `res.data`; hàm `handleDownloadTemplate` (dòng 507–512) gọi `new Blob([res.data])` từ `undefined` khiến file mẫu `.xlsx` tải về bị hỏng.
   - Yêu cầu sửa: Bỏ lớp đọc `.data` thừa ở tất cả các file trên; với `handleDownloadTemplate`, truyền thẳng `res as BlobPart` vào `new Blob([res as any], ...)`.

4. **`frontend/src/pages/WorkOrders.tsx` (dòng 316–340) & `frontend/src/pages/Schedules.tsx` (dòng 264–269) — Sai endpoint và sai tên trường dữ liệu:**
   - Lỗi 1 (`WorkOrders.tsx` dòng 333): Gọi `GET /users` (404 Not Found). Phải đổi sang `GET /auth/users` (endpoint này trả về mảng user trực tiếp, không bọc `{ items }`).
   - Lỗi 2 (`WorkOrders.tsx` dòng 317, 328 & `Schedules.tsx` dòng 268): Đọc `.items` khi gọi `/assets` và `/parts`. Hai endpoint Backend này trả về `{ success: true, data: [...], meta }`, nên phải đọc `.data` thay vì `.items`.
   - Lỗi 3 (`WorkOrders.tsx` dòng 154 & `Schedules.tsx` dòng 142): Đọc `localStorage.getItem("user")`, trong khi `Login.tsx` lưu key `"user_info"`. Cần kiểm tra `"user_info"` trước rồi mới fallback sang `"user"` và JWT.

5. **`frontend/src/pages/Reports.tsx` (dòng 87–102) — Thiếu kiểm tra ngày trùng nhau:**
   - Hiện trạng: Backend (`backend/src/modules/reports/reports.service.ts`) kiểm tra `to <= from` và trả lỗi `400` nếu chọn `fromDate === toDate`.
   - Yêu cầu sửa: Validate trên giao diện không cho `toDate <= fromDate` trước khi gửi request.

6. **`frontend/src/pages/Filters.test.tsx` (dòng 99–120) — Mock sai format thật của `apiClient`:**
   - Hiện trạng: Test `WorkOrders` mock `apiClient.get` trả `{ data: { items: [...] } }` giống Axios thô nên test pass dù code thật bị lỗi unwrap.
   - Yêu cầu sửa: Cập nhật mock trả thẳng `{ items: [...], meta: {...} }` và thêm mock `/assets`, `/parts`, `/auth/users` đúng thực tế Backend.

---

## Lịch công việc chi tiết (Thứ 5 17/12 $\to$ Chủ Nhật 20/12/2026)

### Thứ 5 (17/12/2026)

- **SV04 (Frontend):**
  - Nhánh `fix/sv04-login-users-dto`: Sửa lỗi `Login.tsx` (`username`), `Users.tsx` (`Number(roleId)`), cập nhật `Login.test.tsx`.
  - Nhánh `fix/sv04-layout-notifications`: Sửa unwrap `/notifications` trong `Layout.tsx`, bổ sung `Layout.test.tsx`.
  - Nhánh `fix/sv04-dashboard-unwrap`: Sửa unwrap `/work-orders`, `/reports/dashboard`, `/reports/kpi/mttr-mtbf` trong `Dashboard.tsx`, bổ sung `Dashboard.test.tsx`.
- **SV01 (Leader):**
  - Nhánh `ci/sv01-frontend-test-job`: Thêm bước `Run Frontend Unit Tests` (`npm --prefix frontend test`) vào `.github/workflows/ci.yml`.
- **SV02 (BE Asset):**
  - Nhánh `test/sv02-assets-locations-controller-spec`: Viết `assets.controller.spec.ts` và `locations.controller.spec.ts` kiểm tra route, query và phân quyền `@Roles`.
- **SV03 (BE WO/Sync):**
  - Nhánh `test/sv03-material-requests-spec`: Viết `material-requests.service.spec.ts` (tạo phiếu yêu cầu, `approve` trừ kho, `reject`, `cancel`).
- **SV05 (Mobile):**
  - Nhánh `test/sv05-login-lookup-widget-tests`: Bổ sung widget test cho `LoginScreen` và `AssetLookupPage` (validation form, thông báo lỗi đăng nhập, quét/nhập mã thủ công).
- **SV06 (QA/DevOps):**
  - Nhánh `ci/sv06-add-flutter-ci-job`: Thêm job `mobile-checks` (`flutter analyze`, `flutter test`) vào `.github/workflows/ci.yml`.

---

### Thứ 6 (18/12/2026)

- **SV04 (Frontend):**
  - Nhánh `fix/sv04-reports-unwrap-csv`: Sửa unwrap ở `Reports.tsx` & `handleExportCsv`, thêm validate `toDate > fromDate`, viết `Reports.test.tsx`.
  - Nhánh `fix/sv04-workorders-api-contract`: Sửa 12 chỗ đọc thừa `.data`, đổi `/users` $\to$ `/auth/users`, đọc `.data` cho `/assets`/`/parts` và ưu tiên `user_info` trong `WorkOrders.tsx`.
  - Nhánh `fix/sv04-schedules-unwrap-excel`: Sửa unwrap, sửa tải Blob template `.xlsx`, sửa dropdown `/assets` và `user_info` trong `Schedules.tsx`.
- **SV01 (Leader):**
  - Nhánh `test/sv01-auth-controller-spec`: Viết `auth.controller.spec.ts` và `http-exception.filter.spec.ts`.
  - Review và merge toàn bộ PR ngày Thứ 5 vào `develop`.
- **SV02 (BE Asset):**
  - Nhánh `test/sv02-part-transactions-spec`: Viết `part-transactions.service.spec.ts` (nhập kho, xuất kho, xuất cho Work Order, khóa giao dịch chống âm kho).
- **SV03 (BE WO/Sync):**
  - Nhánh `test/sv03-readings-schedules-spec`: Viết `readings.service.spec.ts` (`manual`, `preview`, `confirm`, `correct`) và `schedules.controller.spec.ts` (hoặc bổ sung test `create`/`update`/`activation` vào `schedules.service.spec.ts`).
- **SV05 (Mobile):**
  - Nhánh `test/sv05-offline-parts-cache`: Viết thêm unit test cho offline cache phụ tùng và luồng tạo/hủy `material-requests`.
- **SV06 (QA/DevOps):**
  - Nhánh `chore/sv06-one-click-setup-scripts`: Thêm script `devops/setup-demo.ps1` và `devops/setup-demo.sh` tự động khởi chạy Docker, seed 300 thiết bị và 1.000 Work Orders.

---

### Thứ 7 (19/12/2026)

- **SV04 (Frontend):**
  - Nhánh `test/sv04-fix-filters-and-pages-tests`: Sửa lại mock trong `Filters.test.tsx` theo đúng format `apiClient`, viết thêm unit test cho `Parts.tsx` và `Schedules.tsx`.
  - Nhánh `feat/sv04-assets-status-and-user-edit`: Bổ sung thao tác cập nhật trạng thái thiết bị (`PATCH /assets/:id/status`) trên `Assets.tsx` và sửa thông tin user (`PATCH /auth/users/:id`) trên `Users.tsx`.
- **SV02 (BE Asset):**
  - Nhánh `fix/sv02-qr-inspect-edge-tests`: Bổ sung test case cho `getQrCodeData` và `scanQrAndGetInspectionDetails` trong `assets.service.spec.ts`; hỗ trợ fix nếu Web/Mobile phát hiện lỗi khi chạy thật.
- **SV03 (BE WO/Sync):**
  - Nhánh `fix/sv03-e2e-integration-fixes`: Kiểm thử luồng tạo phiếu $\to$ giao việc $\to$ Mobile sync $\to$ nghiệm thu $\to$ cập nhật MTTR/MTBF; bổ sung test case hoặc fix lỗi phát sinh từ QA.
- **SV05 (Mobile):**
  - Nhánh `test/sv05-web-mobile-e2e-demo`: Chạy kiểm thử liên thông thực tế luồng Web Admin (đã sửa lỗi SV04) $\leftrightarrow$ Backend $\leftrightarrow$ Mobile APK qua LAN (Web tạo & giao phiếu $\to$ Mobile nhận/yêu cầu vật tư/hoàn thành offline $\to$ Web duyệt kho & nghiệm thu `CLOSED`); cập nhật báo cáo kết quả vào `mobile/docs/`.
- **SV06 (QA/DevOps):**
  - Chạy kiểm thử toàn diện Web + Backend + Mobile trên dữ liệu 300 máy & 1.000 Work Orders sau khi SV04 merge xong các PR sửa lỗi; tạo GitHub Issue cho từng lỗi phát sinh (nếu có).
- **SV01 (Leader):**
  - Review và merge các PR ngày Thứ 6 vào `develop`.

---

### Chủ Nhật (20/12/2026)

- **SV06 (QA/DevOps):**
  - Nhánh `docs/sv06-final-qa-report`: Cập nhật kết quả chạy lại Newman/Postman, Vitest, Jest, Flutter test và kết quả test Web–Backend thật vào `devops/test-plans/03_test_report.md` và `devops/test-plans/test_matrix.md`.
- **SV01 (Leader):**
  - Nhánh `docs/sv01-defense-checklist-update`: Cập nhật lại các ghi chú chạy thực tế (tài khoản đăng nhập bằng `username` hoặc `email`, luồng test Web–Mobile) vào `docs/07_kich_ban_demo_nghiem_thu.md`.
  - Review và merge toàn bộ PR ngày Thứ 7–Chủ Nhật vào `develop`.
  - Tạo PR từ `develop` sang `main`, xác nhận CI xanh toàn bộ job (`backend-checks`, `frontend-checks`, `mobile-checks`) và cập nhật tag release.

