# Demo mobile Chủ Nhật 13/12/2026

Kiểm tra phần SV05 theo kế hoạch của lead: chạy demo từ `develop` với dữ liệu sạch. Nhánh `test/sv05-sunday-demo` xuất phát từ develop `bbba308`. Kết quả trong [báo cáo Chủ Nhật](docs/SV05_SUNDAY_DEMO_2026-12-13.md).

## Môi trường riêng đã chuẩn bị

| Thành phần | Giá trị |
| --- | --- |
| Backend cho PC | `http://127.0.0.1:3001/api/v1` |
| Backend cho app giả lập | `http://10.0.2.2:3001/api/v1` |
| PostgreSQL / Redis | `127.0.0.1:5433` / `127.0.0.1:6380` |
| Giả lập mới | `smart_cmms_sunday_api_30`, serial `emulator-5556`, 720×1280 |
| APK kiểm tra develop bbba308 | `build/sunday/smart-cmms-develop-bbba308-api3001-debug.apk` |

Database Chủ Nhật bắt đầu từ bảng rỗng, dùng schema và seed của nhóm: 300 thiết bị, 60 phụ tùng, 1.000 WO. Các fixture mobile được tạo thêm sau đó. Database/AVD Thứ Bảy giữ riêng; báo cáo và ảnh cũ đã được sao lưu vào `build/verification/saturday_20261212/`.

Đã đạt **231 unit/widget, 12 test HTTP/SQLite thật và 9 nhóm APK trên giả lập**; phiếu kết thúc CLOSED, tồn kho 10 → 4 sau khi cấp 6 phụ tùng và không trừ lần nữa. Các file fixture/QR chung hiện thuộc môi trường Chủ Nhật; hướng dẫn API 3000 đã trỏ camera tới ảnh Thứ Bảy được lưu riêng.

## Bật lại môi trường trên máy hiện tại

Mở Docker Desktop, dùng **terminal PowerShell riêng** tại gốc dự án:

```powershell
cd D:\Tuan3
. ./mobile/tool/sunday_environment.ps1
npm run build:backend
node mobile/tool/prepare_sunday_demo.mjs
node --env-file=.env backend/dist/main.js
```

Nếu backend cổng 3001 đang chạy thì bỏ qua lệnh cuối. Profile dùng đúng biến backend `APP_PORT`. Mật khẩu tiếp tục lấy từ `.env` riêng trên máy. Công cụ chuẩn bị giữ volume đã seed khi chạy lại; không coi lượt dùng lại là một lần khởi tạo sạch mới.

Mở giả lập đã tạo ở terminal thứ hai (đợi Android khởi động xong):

```powershell
cd D:\Tuan3
. ./mobile/tool/sunday_environment.ps1
$emulator = "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe"
& $emulator -avd smart_cmms_sunday_api_30 -port 5556 -memory 1536 -cores 2 -no-snapshot -gpu swiftshader -feature -Vulkan -timezone Asia/Bangkok -camera-back imagefile:D:\Tuan3\mobile\build\verification\asset-qr-camera.png
```

Đăng nhập `mobile_tech` bằng mật khẩu `MOBILE_TECH_PASSWORD` trong `.env`. Dữ liệu của môi trường này khác database Thứ Bảy; dùng các mã trong fixture Chủ Nhật.

## Thứ tự chạy kiểm tra

Trong terminal riêng đã nạp profile, tại thư mục gốc:

```powershell
node mobile/tool/verify_auth_api.mjs
node mobile/tool/verify_assets_api.mjs
node mobile/tool/prepare_qr_300_fixture.mjs
node mobile/tool/verify_work_orders_api.mjs
node mobile/tool/verify_asset_history_api.mjs
node mobile/tool/prepare_sync_fixture.mjs
```

Tạo snapshot lịch sử **sau** bước kiểm tra Work Order vì hoàn thành công việc sẽ thêm sự kiện lịch sử. Tài khoản kỹ thuật viên được chuẩn bị bằng `verify_auth_api.mjs` trước các bước khác.

Tại `mobile/`, dùng Flutter đã cài:

```powershell
cd D:\Tuan3\mobile
flutter analyze
flutter test
flutter test test/qr_300_live_test.dart test/asset_history_live_test.dart --dart-define=MOBILE_LIVE_QR_300=true --dart-define=MOBILE_LIVE_ASSET_HISTORY=true
flutter test test/work_order_sync_live_test.dart --dart-define=MOBILE_LIVE_SYNC=true
node tool/prepare_sync_fixture.mjs
flutter test test/conflict_retry_live_test.dart --dart-define=MOBILE_LIVE_CONFLICT=true
```

Mỗi bộ Sync/Conflict dùng fixture mới; báo cáo của lượt đã chạy vẫn giữ UUID riêng. APK của lượt đã kiểm tra nằm tại đường dẫn trong bảng. Nếu build lại source sau này, dùng đúng API dành cho giả lập; build trước khi mở giả lập trên máy 8 GB RAM:

```powershell
flutter build apk --debug --target-platform=android-x64 --dart-define=API_BASE_URL=http://10.0.2.2:3001/api/v1
```

Công cụ native `node mobile/tool/verify_android_sunday_demo.mjs` tại gốc chỉ dành cho lượt nghiệm thu trên AVD mới với hàng đợi ban đầu rỗng, đúng APK develop bbba308/versionCode 1 và fixture mới. Lượt đang dở dùng `--resume` với cùng APK/UUID; đây không phải cách tạo một lượt sạch mới. Không cần xóa dữ liệu AVD để xem lại kết quả đã ghi nhận.

Luồng kiểm tra: đăng nhập → QR/lịch sử online → tắt mạng → QR cached, yêu cầu phụ tùng và mở lại app → bật mạng nhận CONFLICT → Retry/Discard → thủ kho duyệt qua API → app hoàn thành → quản lý nghiệm thu qua API → app cập nhật kết quả chỉ đọc.

Ảnh và báo cáo: `build/verification/sunday-*.png`, `sunday-android-report.json`, `sunday-environment.json`. Việc kiểm thử điện thoại Android thật/iOS và buổi demo cả nhóm cần xác nhận riêng.
