# BÁO CÁO TIẾN ĐỘ & ĐÁNH GIÁ THÀNH VIÊN TUẦN 7 (17/12 – 25/12/2026)

**Dự án:** Smart CMMS (DT05)  
**Đối chiếu kế hoạch:** [08_ke_hoach_task_tuan_7_fix_va_tich_hop.md](08_ke_hoach_task_tuan_7_fix_va_tich_hop.md)  
**Mốc rà soát:** 25/12/2026 (dựa trên lịch sử commit, PR và CI trên `origin/develop`, `origin/main` và PR mở)

---

## 1. Tổng quan số liệu GitHub trong tuần

| Chỉ tiêu | Kết quả đạt được | Đánh giá |
|---|---|:---:|
| **Tổng commit mới (17/12 – 25/12)** | **83 commits** (`develop` + `main` + PR #95): gồm **62 commits code/test/docs** + **21 merge commits** | Vượt chỉ tiêu (>= 70 commits) |
| **Số Pull Requests mới** | **25 PRs** (`#74` – `#98`): **23 đã merge**, **1 đang mở (`#95`)**, **1 đóng chưa merge (`#98`)** | Đạt sản lượng (23 PR kế hoạch) |
| **Định danh tài khoản Git** | 6/6 thành viên dùng đúng 1 tài khoản GitHub (`0` commit `unknown`) | Đạt |
| **Trạng thái CI trên `main` (`90283bd`)** | `Backend Lint, Test & Build`: Pass · `Frontend Lint & Build`: Pass | Xanh |
| **Trạng thái CI trên `develop` (`4253d34`)** | `Backend Lint, Test & Build`: Pass · `Frontend Lint & Build`: **Failed** (`Users.tsx:134`) | Cần sửa ngay |

---

## 2. Đánh giá chi tiết từng thành viên

| Thành viên | Commits (code / tổng) | PRs đã thực hiện | Đánh giá mức độ hoàn thành |
|---|:---:|---|---|
| **SV01 – Ba Trung Tin (Leader)** | **7 / 27** *(gồm 20 merge)* | PR #80 + review/merge ~19 PRs; thêm `WAREHOUSE_KEEPER` & cập nhật SRS (`9b1cf54`, `e15784e`) | **Đạt ~65%:** Làm tốt vai trò điều phối, duyệt merge và đồng bộ role `WAREHOUSE_KEEPER` + SRS. **Còn thiếu:** chưa thêm `vitest` vào `ci.yml`, chưa viết `auth.controller.spec.ts` & `http-exception.filter.spec.ts`, chưa cập nhật `07_kich_ban_demo_nghiem_thu.md`, và chưa merge `develop` mới nhất sang `main` (PR #98 đóng chưa merge). |
| **SV02 – Lê Đức Thiện (BE Asset)** | **5 / 5** | **3 PRs:** `#83` (`assets` & `locations` controller spec), `#84` (`part-transactions.service.spec.ts`), `#90` (`getQrCodeData` / `scanQrAndGetInspectionDetails` fix + edge tests) | **Hoàn thành 100% task, sai quy trình nhánh:** Làm đủ 3/3 đầu việc chất lượng tốt. **Lưu ý:** Cả 3 PR đều tạo thẳng vào `main` thay vì `develop`; nên gom thành 2–3 commit nhỏ mỗi PR thay vì 1 commit lớn. |
| **SV03 – Mai Văn Hào (BE WO/Sync)** | **9 / 9** | **3 PRs:** `#74` (`material-requests` tests), `#77` (`readings` & `schedules` controller/service tests), `#78` (E2E integration từ login/sync tới MTTR/MTBF) | **Hoàn thành xuất sắc (100%):** Đúng nhánh `develop`, chia 3 commit/PR đều đặn, test phủ sâu cả unit lẫn HTTP integration. |
| **SV04 – Nguyễn Hoàng Bảo (FE Web)** | **16 / 16** | **8 PRs đã merge:** `#76` (`WAREHOUSE_KEEPER` & `MaterialRequests`), `#89` (`Login`/`Users`), `#91` (`Layout`), `#92` (`Dashboard`), `#93` (`Reports`), `#94` (`WorkOrders`), `#96` (`Filters.test` + `Schedules.test`), `#97` (Asset status & User edit)<br>**1 PR còn mở:** `#95` (`fix/sv04-schedules-unwrap-excel`, đang conflict) | **Nỗ lực rất cao nhưng còn 2 lỗi chặn:** Đã làm đủ khối lượng lớn (9 PRs). Tuy nhiên: (1) PR `#97` gây lỗi TypeScript trên `develop` tại `frontend/src/pages/Users.tsx:134` (`string \| number` gán vào `SetStateAction<string>`); (2) PR `#95` (sửa `Schedules.tsx` & Excel blob) chưa xử lý conflict nên chưa merge vào `develop`. |
| **SV05 – Bùi Trọng Huy (Mobile)** | **8 / 9** | **4 PRs:** `#75` (`LoginScreen` & `AssetLookupPage` widget tests), `#79` (offline parts cache & material requests), `#81` (test liên thông LAN), `#82` (báo cáo chốt tuần 7 `SV05_WEEK7_HANDOFF_2026-12-20.md`) | **Hoàn thành xuất sắc (100%):** Vượt chỉ tiêu (4/3 PRs), giữ kỷ luật Git tốt, 304 unit/widget test & `flutter analyze` sạch, chạy kiểm thử APK qua LAN và báo cáo rõ điểm chặn từ Web trước khi SV04 vá. |
| **SV06 – Đỗ Hoàng Anh (QA/DevOps)** | **17 / 17** | **4 PRs:** `#85` (fix `DB_SYNCHRONIZE=true` enum restart), `#86` (`setup-demo.ps1`/`.sh`), `#87` (Postman 178 requests / 624 assertions), `#88` (`03_test_report.md`) | **Hoàn thành tốt (~90%):** Tự phát hiện và sửa được lỗi khởi động lại Backend (`BUG-06`), nâng bộ Postman lên 624/624 pass, làm xong script demo 1 lệnh. **Còn thiếu:** chưa thêm job `mobile-checks` (`flutter test`) vào `.github/workflows/ci.yml`; báo cáo `03_test_report.md` chạy ngày 22/12 (trước khi SV04 merge loạt PR sửa Web ngày 25/12) nên cần chạy kiểm thử Web lại 1 lượt sau khi fix `Users.tsx` và PR `#95`. |

---

## 3. Các điểm tồn đọng cần xử lý ngay trước khi chốt bản bảo vệ

1. **Sửa lỗi gãy build `develop` (`frontend/src/pages/Users.tsx:134`):**
   - Sửa `setEditRoleId(String(user.role?.id ?? rolesList[0]?.id ?? ""))` (và ép `Number(editRoleId)` khi `PATCH /auth/users/:id`) để `Frontend Lint & Build` trên `develop` xanh trở lại.
2. **Giải quyết conflict và merge PR `#95` (`fix/sv04-schedules-unwrap-excel`):**
   - Kéo `develop` mới nhất về `fix/sv04-schedules-unwrap-excel`, xử lý conflict, kiểm tra `npm --prefix frontend test && npm --prefix frontend run build` rồi merge vào `develop`.
3. **Bổ sung CI còn thiếu (`.github/workflows/ci.yml`):**
   - Thêm bước `npm test` (Vitest) vào job `frontend-checks` (SV01).
   - Thêm job `mobile-checks` chạy `flutter analyze` & `flutter test` (SV06).
4. **Kiểm thử lại luồng Web–Backend–Mobile & chốt nhánh `main`:**
   - SV06 + SV05 chạy kiểm thử lại 7 tiêu chí nghiệm thu trên `develop` sau khi `Users.tsx` và `Schedules.tsx` (#95) đã vào `develop`, cập nhật lại [03_test_report.md](../devops/test-plans/03_test_report.md).
   - SV01 hoàn thành `auth.controller.spec.ts`, `http-exception.filter.spec.ts`, cập nhật [07_kich_ban_demo_nghiem_thu.md](07_kich_ban_demo_nghiem_thu.md), merge `develop` $\to$ `main` và dọn các nhánh cũ đã merge.
