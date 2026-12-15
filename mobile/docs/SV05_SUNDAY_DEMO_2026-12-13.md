# SV05 — Chạy demo từ dữ liệu sạch, Chủ Nhật 13/12/2026

Theo [kế hoạch tuần 6](../../docs/06_ke_hoach_task_tuan_6_theo_ngay.md), cả nhóm chạy toàn bộ demo trên develop với dữ liệu sạch, sửa lỗi hiển thị nếu phát hiện; SV01 tổng hợp PR sang main, kiểm tra CI và tạo tag v1.0.0.

Báo cáo này ghi nhận phần mobile SV05. Nhánh `test/sv05-sunday-demo` từ `origin/develop` **bbba3080645431a6016164055798c61f7a12ae5e**. Khi bắt đầu kiểm tra, [PR APK Thứ Bảy #71](https://github.com/batrungtin2005/smart-cmms/pull/71) vẫn mở. APK thử Chủ Nhật dùng mã app trên develop, **1.0.0+1/versionCode 1**, API 3001; hai APK Thứ Bảy 1.0.0+2 vẫn giữ riêng ở `build/demo/`.

## Dữ liệu sạch và phạm vi

- Tạo PostgreSQL riêng `smart_cmms_sv05_sunday_postgres` cổng 5433, volume `smart_cmms_sv05_sunday_pg_20261213`, Redis riêng cổng 6380 và backend cổng 3001. Hướng dẫn: [HUONG_DAN_CHU_NHAT.md](../HUONG_DAN_CHU_NHAT.md).
- Trước seed: **0 assets, 0 work_orders, 0 sync_operations**. Áp dụng SQL schema hiện có của nhóm, rồi `seed-zentech` và `devops/seed/seed_1000_work_orders.sql`: **300 thiết bị, 60 phụ tùng, 1.000 WO-SEED, 871 lịch sử** tại thời điểm seed.
- Fixture mobile được tạo thêm sau mốc seed để các thay đổi vật tư và trạng thái có UUID riêng, không tác động bộ máy/phụ tùng seed của nhóm. Mã/hàm băm SQL, thời điểm và số lượng trước/sau trong `build/verification/sunday-environment.json`.
- AVD mới `smart_cmms_sunday_api_30`, Android 11/API 30, serial `emulator-5556`, 720×1280. **Hàng đợi ban đầu bằng 0**, đăng nhập mới; không dùng token/cache của AVD Thứ Bảy.
- PostgreSQL/Redis/API cũ cổng 5432/6379/3000 và AVD cũ được giữ riêng. Báo cáo/ảnh trước lượt này được sao lưu vào `build/verification/saturday_20261212/`.
- Nghiệp vụ kho và quản lý được gọi qua API Admin thật để kiểm tra liên thông với app kỹ thuật viên; lượt này không điều khiển giao diện Web.

Schema, seed và API đều lấy từ source hiện có. Script `setup-demo.ps1` và runbook cuối kỳ chưa có trên develop bbba308 lúc kiểm tra; môi trường thử riêng được bổ sung trong `mobile/tool/`.

## Kết quả đã xác nhận

- `flutter analyze`: sạch. **231 unit/widget test đạt**; 4 bộ live opt-in bỏ qua trong lượt mặc định.
- Backend build thành công; API đăng nhập/phân quyền, QR/inspect, lịch sử và luồng công việc/vật tư/hoàn thành/nghiệm thu đều đạt kiểm tra riêng.
- **12 test Flutter HTTP + SQLite thật đạt**: 1 luồng đọc đủ 300 QR và mở lại cache offline; 1 luồng lịch sử đầy đủ so với preview 5; 6 kịch bản Sync; 4 kịch bản CONFLICT/Retry/Discard, mất phản hồi và thiếu kho khi duyệt.
- Chuẩn bị tài khoản bằng `verify_auth_api.mjs` trước khi kiểm tra đăng nhập. Snapshot lịch sử được tải lại sau test hoàn thành Work Order vì thao tác đó bổ sung sự kiện; các lệnh trong hướng dẫn tuân theo thứ tự này.
- **9/9 nhóm APK native Android 11/API 30 đạt**, kết thúc lúc **21:24 ngày 13/12 (UTC+7)**. Kiểm tra thêm sau khi đóng phiếu xác nhận đủ ba bản ghi hàng đợi vẫn còn.

| Nhóm native | Kết quả |
| --- | --- |
| Cài APK, đăng nhập mới | Hash APK đúng, versionCode 1, hàng đợi ban đầu 0 |
| Chuẩn bị online | Quét QR, tải lịch sử đầy đủ, hai công việc và phụ tùng |
| Offline, khởi động lại | QR/lịch sử cached; yêu cầu 6 phụ tùng giữ UUID sau force-stop; backend chưa có yêu cầu |
| CONFLICT | Đổi sequence 3 → 5 từ phiên khác; máy chủ từ chối ý định cũ |
| Retry | UUID mới SYNCED, receipt cũ giữ nguyên; chỉ một yêu cầu vật tư |
| Discard | Phiếu thứ hai bỏ ý định tạm dừng bị xung đột, giữ receipt và trạng thái máy chủ |
| Chờ duyệt kho | Một yêu cầu PENDING, đúng phụ tùng/số lượng 6; tồn vẫn 10 |
| Hoàn thành trên app | Chặn hoàn thành khi chờ kho; sau duyệt hiển thị vật tư đã cấp, giữ báo cáo, hoàn thành và mở lại đúng COMPLETED; tồn 4 |
| Nghiệm thu | Admin API ACCEPT → CLOSED; app cập nhật chỉ đọc, đủ nguyên nhân/cách xử lý/6 phụ tùng; tồn vẫn 4 |

Hàng đợi sau khi CLOSED: **3 bản ghi** (CONFLICT đã tạo lần thử mới, SYNCED và CONFLICT đã Discard). Giữ đủ cả ba UUID; không tạo thêm yêu cầu hoặc trừ kho khi hoàn thành/nghiệm thu. Hai APK Thứ Bảy được đối chiếu hash và giữ nguyên.

Minh chứng: `build/verification/sunday-summary.json`, `sunday-environment.json`, `sunday-android-report.json`, `sunday-closed-final.db` và **10 ảnh** `sunday-*.png`; log `dec13-native.log`. Các báo cáo máy đọc được, ảnh, database và APK nằm ngoài Git. Chưa phát hiện lỗi chức năng/giao diện cần sửa trong những luồng này; `mobile/lib` và `backend/src` giữ nguyên so với develop đã kiểm tra.

APK **x64 dành cho giả lập**: `build/sunday/smart-cmms-develop-bbba308-api3001-debug.apk`, **94.307.953 byte**, SHA-256 `a847609746e0a39be8f6a7c417c718a40c5c6f76707e97e38e8a69a692923aa6`. Build trực tiếp từ source app develop, chỉ gắn `API_BASE_URL=http://10.0.2.2:3001/api/v1`. Bản Android LAN của nhiệm vụ Thứ Bảy vẫn nằm trong `build/demo/`.

## Phần còn cần xác nhận cùng nhóm

- Điện thoại Android thật và iOS chưa được kiểm thử; hiện chưa có điện thoại kết nối hoặc Mac/Xcode. Kết quả giả lập không thay thế các phần này.
- Buổi demo chung với Web và báo cáo nghiệm thu toàn hệ thống thuộc phần phối hợp SV01/SV06. Báo cáo SV05 không xác nhận thay các nhóm đó.
- Tại develop bbba308, `.github/workflows/ci.yml` có hai job backend/frontend, **chưa có job Flutter**. Kết quả mobile ở trên chạy trên máy SV05; SV06/lead cần kiểm tra phần CI mobile đã giao trong kế hoạch trước khi chốt release.
- Lead kiểm tra/gộp PR cần thiết vào develop, chạy CI đầy đủ, tạo PR sang main và tag v1.0.0 theo kế hoạch.

## Ghi chú PR vào develop

Tiêu đề: `SV05: Kiểm tra demo Chủ Nhật từ dữ liệu sạch`

```text
Chuẩn bị môi trường mobile riêng từ bảng rỗng, seed 300 thiết bị, 60 phụ tùng và 1.000 WO bằng source hiện có của nhóm.
Kiểm tra develop bbba308: analyzer sạch, 231 unit/widget test, 12 test HTTP/SQLite thật và 9 nhóm Android trên giả lập đều đạt.
Xác nhận QR/lịch sử offline, mở lại app giữ UUID, CONFLICT, Retry/Discard, duyệt 6 phụ tùng, hoàn thành và nghiệm thu CLOSED; tồn chỉ trừ một lần 10 → 4.
Bổ sung công cụ, hướng dẫn và báo cáo; giữ riêng dữ liệu/APK Thứ Bảy. Thay đổi giới hạn trong mobile.
Điện thoại thật/iOS và CI Flutter cần SV06/lead xác nhận trước khi chốt release chung.
```
