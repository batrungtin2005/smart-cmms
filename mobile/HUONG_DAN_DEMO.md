# Demo mobile tuần 1–6 bằng API thật

Dành cho máy Windows hiện tại. Dùng PowerShell trong VS Code; mở Docker Desktop trước.

## APK tuần 6 — nhiệm vụ Thứ Bảy 12/12

Nhánh `docs/sv05-apk-demo`, từ develop `bbba308`. App mới: **Smart CMMS 1.0.0+2**, gồm lịch sử bảo trì và Retry/Discard. [README](README.md) có bảng chọn `API_BASE_URL`; [báo cáo APK](docs/SV05_APK_DEMO_2026-12-12.md) có checklist điện thoại thật.

Build hai APK, **trước khi mở giả lập** trên máy 8 GB RAM:

```powershell
cd D:\Tuan3\mobile
# Sửa IP nếu PC không còn dùng 192.168.1.37.
./tool/build_demo_apks.ps1 -PhoneApiBaseUrl http://192.168.1.37:3000/api/v1
```

- Giả lập: `build/demo/smart-cmms-1.0.0-2-emulator-debug.apk`.
- Điện thoại cùng Wi-Fi PC: `build/demo/smart-cmms-1.0.0-2-android-lan-debug.apk`.
- SHA-256/URL/commit nguồn: `build/demo/manifest.json`. Đổi IP backend thì build lại; `.env` không được đóng gói vào app. Cài bằng `adb -s <device-id> install -r <file-apk>` để giữ dữ liệu app.

Kiểm tra tự động APK trên **giả lập dự án** (backend/DB riêng đang chạy; tài khoản test cấu hình trong `.env`, không chép mật khẩu vào lệnh):

```powershell
cd D:\Tuan3
node mobile/tool/verify_assets_api.mjs
node mobile/tool/verify_asset_history_api.mjs
node mobile/tool/prepare_sync_fixture.mjs
# Mở smart_cmms_api_30_light với camera asset-qr-camera.png như mục 2 bên dưới.
node mobile/tool/verify_android_week6_demo.mjs
```

Script cài APK mới bằng `-r`, giữ hàng đợi cũ, tải dữ liệu online rồi tắt Wi-Fi/data của giả lập: quét QR/lịch sử cached, yêu cầu phụ tùng, đóng/mở app, tạo xung đột phiên bản trên API thật, Retry và Discard. Kiểm tra SQLite/receipt trên backend và vật tư PENDING chưa trừ kho. Tự bật lại mạng khi kết thúc. Không chạy song song công cụ điều khiển giao diện khác.

Báo cáo/ảnh: `build/verification/week6-android-report.json`, `week6-*.png`. Nếu đang dở ở bước khôi phục, xem `stage`/lỗi trong báo cáo và dùng `node mobile/tool/verify_android_week6_demo.mjs --resume` với **cùng APK, fixture và UUID**, không tạo fixture mới. Nếu cần chạy lượt mới, lưu báo cáo cũ riêng trước khi tạo fixture mới. Không dùng `pm clear`/gỡ app để làm mất dữ liệu đang cần kiểm tra.

Lượt nhiệm vụ Thứ Bảy đạt **7/7 nhóm trên Android 11/API 30**, báo cáo `status: passed`, giữ nguyên 7 thao tác cũ. Có tiếp tục từ checkpoint sau khi chỉnh công cụ kiểm tra; xem chi tiết trong báo cáo APK. Analyzer sạch, 231 unit/widget test đạt.

Kết quả giả lập không thay thế checklist trên điện thoại thật. Hiện chưa có thiết bị thật kết nối và chưa có Mac để kiểm thử iOS.

## 1. Bật backend

Nhánh hiện tại `docs/sv05-apk-demo` đã có các PR mobile Thứ Hai–Thứ Sáu được gộp vào develop. Database riêng trên máy này đã được sao lưu và nâng cấp ở đợt trước. Nếu dùng lại database demo cũ ở máy khác: dừng backend, giữ PostgreSQL chạy rồi dùng `node mobile/tool/prepare_sync_backend.mjs` tại thư mục gốc. Công cụ chỉ hỗ trợ `smart_cmms_mobile_dev` trên localhost và sao lưu trước khi nâng cấp; xem thêm [migration của nhóm](../backend/src/database/migrations/README.md).

```powershell
cd D:\Tuan3
$env:NODE_USE_SYSTEM_CA = '1'
npm install --ignore-scripts --package-lock=false
docker start smart_cmms_postgres smart_cmms_redis
npm run dev:backend
```

Lệnh cài thư viện chỉ cần sau khi lấy source mới; dòng `NODE_USE_SYSTEM_CA` dùng kho chứng chỉ Windows trên Node hiện tại. Đây là máy đã cài backend trước đó; `--ignore-scripts` giữ nguyên thư viện native đang có. Nếu backend đã chạy ở cổng 3000 thì bỏ qua lệnh cuối.

Tạo công việc và phụ tùng thử mới (terminal khác, tại thư mục gốc):

```powershell
cd D:\Tuan3
node mobile/tool/verify_work_orders_api.mjs
```

Lệnh này kiểm tra API và tạo 4 công việc `[SV05 DEMO ...]` trong database riêng `smart_cmms_mobile_dev`.

## 2. Mở giả lập

Bỏ qua nếu giả lập đã mở:

```powershell
$qr = 'D:\Tuan3\mobile\build\verification\saturday_20261212\asset-qr-camera.png'
if (!(Test-Path -LiteralPath $qr)) { $qr = 'D:\Tuan3\mobile\build\verification\asset-qr-camera.png' }
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd smart_cmms_api_30_light -memory 1536 -cores 2 -no-snapshot -gpu swiftshader -feature -Vulkan -timezone Asia/Bangkok -camera-back "imagefile:$qr"
```

Chờ Android khởi động xong. Máy 8 GB RAM nên build APK xong rồi mới mở giả lập.

## 3. Chạy source mới gọi API thật

Trong terminal khác, dùng cách này sau khi cập nhật source hoặc đổi nhánh:

```powershell
cd D:\Tuan3\mobile
flutter pub get
flutter run -d emulator-5554
```

APK mới `1.0.0+2` đã thay bản ngày 29/11 để có chức năng tuần 6. Sau khi build bằng helper đầu tài liệu, đường dẫn chuẩn dưới đây là bản **giả lập**:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s emulator-5554 install -r 'D:\Tuan3\mobile\build\app\outputs\flutter-apk\app-debug.apk'
& $adb -s emulator-5554 shell am start -n com.example.smart_cmms_mobile/.MainActivity
```

## 4. Bấm thử trên app

1. Đăng nhập bằng `mobile_tech`; mật khẩu xem `MOBILE_TECH_PASSWORD` trong `.env` ở gốc dự án.
2. **QR:** chọn Quét mã QR thiết bị, cấp quyền camera. Hoặc Nhập mã thủ công → `AST-MOBILE-QR-001` → Tra cứu.
3. **Công việc:** mở Công việc được giao → thử lọc ưu tiên → mở công việc `[SV05 DEMO ...] Kiểm tra CRITICAL` mới nhất → Bắt đầu làm.
4. **Vật tư:** Thêm phụ tùng → tìm mã `partCode` trong `mobile/build/verification/work-orders-live-fixture.json` → chọn Vòng bi thử mobile tuần 3 → số lượng `2` → Gửi yêu cầu vật tư. Trạng thái Chờ duyệt; chưa trừ kho, chưa được hoàn thành.
5. **Giả lập bước thủ kho/Admin:** tại thư mục gốc, terminal khác chạy:

```powershell
node mobile/tool/approve_mobile_material.mjs
```

6. Quay lại app → bấm biểu tượng **Cập nhật công việc** trên thanh trên cùng → thấy Đã cấp vật tư.
7. Nhập **Nguyên nhân**, **Cách xử lý**, ghi chú nếu cần → Hoàn thành → Xác nhận hoàn thành. Kết quả lưu trên backend; máy chủ tự tính giờ sửa và không trừ kho thêm lần nữa.
8. Đóng hẳn rồi mở lại app → vẫn xem được kết quả. Có thể thử Tạm dừng/Tiếp tục trước khi hoàn thành. Đăng xuất → trở về đăng nhập.

## Ghi chú

- Đây là API thật trên **database thử nghiệm riêng**, dữ liệu có nhãn SV05. App kỹ thuật viên không có quyền duyệt kho; lệnh bước 5 dùng tài khoản Admin từ `.env`.
- Đã chạy đạt toàn luồng trên Android 11/API 30 ngày 15/11/2026, gồm đóng/mở lại app và kiểm tra dữ liệu lưu ở backend. Mỗi lần demo mới, chạy lại lệnh tạo công việc ở bước 1.
- APK `app-week3-demo.apk` / cờ `WORK_ORDERS_DEMO=true` chỉ dùng dữ liệu trong bộ nhớ, không có bước thủ kho thật. Dùng `app-debug.apk` để trình bày luồng tích hợp.
- SQLite và hàng đợi đã nối Sync API thật. iOS chưa build/kiểm thử. Chi tiết cài đặt: [README.md](README.md).

## Thứ Hai tuần 6 (07/12): xem lịch sử bảo trì đầy đủ

1. Bật backend ở bước 1. Tại gốc dự án, chạy `node mobile/tool/verify_asset_history_api.mjs` để chuẩn bị 7 bản ghi có nhãn demo trong database riêng và kiểm tra API lịch sử.
2. Chạy source mới ở bước 3, đăng nhập `mobile_tech`, quét QR hoặc nhập mã `AST-MOBILE-QR-001`.
3. Kéo xuống **Lịch sử bảo trì**: xem tổng số sự kiện, giờ sửa/dừng máy và MTTR; bấm một sự kiện để xem người thực hiện, cách xử lý, phiếu công việc và phụ tùng nếu có.
4. Danh sách hiển thị 10 sự kiện mỗi lượt. Bấm **Xem thêm lịch sử** để xem các sự kiện còn lại; **Tải lại lịch sử** để cập nhật.
5. Sau khi đã tải, tắt mạng giả lập và mở lại app: tra cứu cùng mã vẫn xem được lịch sử đã lưu, kèm thời điểm tải. Thiết bị chưa tải lịch sử đầy đủ sẽ có hướng dẫn kết nối mạng; thông tin thiết bị vẫn xem được.

Kiểm tra luồng Flutter + HTTP thật + SQLite từ `mobile/`:

```powershell
flutter test test/asset_history_live_test.dart --dart-define=MOBILE_LIVE_ASSET_HISTORY=true
```

Báo cáo: `mobile/build/verification/asset-history-api-report.json`, `asset-history-live-report.json`. Đây là nhiệm vụ Thứ Hai; kiểm thử 300 thiết bị nằm ở mục dưới. Đóng gói APK trên máy thật theo lịch Thứ Bảy của lead.

## Thứ Ba tuần 6 (08/12): đăng nhập và QR 300 thiết bị

Bật backend ở bước 1. Tại gốc dự án:

```powershell
npm run build:backend
node mobile/tool/prepare_qr_300_fixture.mjs
cd mobile
flutter pub get
flutter test test/qr_300_live_test.dart --dart-define=MOBILE_LIVE_QR_300=true
cd ..
```

Công cụ chỉ dùng database riêng `smart_cmms_mobile_dev` ở localhost: sao lưu trước khi nạp `AST-001` đến `AST-300` bằng hàm seed có sẵn của nhóm; đủ 300 rồi thì dùng lại. Không chạy seed phụ tùng/1.000 Work Order. Flutter kiểm tra đăng nhập thật, dữ liệu của cả 300 mã, mã sai/không tồn tại và đọc lại đủ 300 từ SQLite khi offline.

Muốn xem trên giao diện: chạy source mới ở bước 3, đăng nhập `mobile_tech`, vào QR → **Nhập mã thủ công** → thử `AST-001`, `AST-005`, `AST-006`, `AST-150`, `AST-300`. Ảnh để in/quét thử nằm ở `mobile/build/verification/qr-300-AST-001.png` (và các mã mẫu còn lại).

Kiểm tra tự động bộ giải mã ảnh QR trên Android (cần Flutter/Android SDK và AVD `smart_cmms_api_30_light` của máy này):

```powershell
# Tại gốc dự án; đóng giả lập trước để build nhẹ hơn.
.\mobile\tool\verify_qr_300_android.ps1
```

Script build APK kiểm thử trước, mở giả lập ẩn nếu chưa chạy, dùng `mobile_scanner` đọc đủ 300 ảnh PNG thật từ backend, rồi phục hồi APK demo và giữ dữ liệu app. APK `qr-300-test.apk` chỉ chạy kiểm thử, không dùng để demo giao diện. Nếu build xong và chỉ muốn chạy lại ảnh: thêm `-SkipBuild`.

Kết quả: `mobile/build/verification/qr-300-fixture.json`, `qr-300-live-report.json`, `qr-300-native-report.json`. Dữ liệu thử, APK và báo cáo được Git bỏ qua; không chứa token/mật khẩu. Kiểm tra ảnh trên giả lập chưa thay cho kiểm tra lấy nét/ánh sáng khi quét tem bằng camera điện thoại thật.

## Thứ Tư tuần 6 (09/12): thử Retry / Discard

Chạy source mới theo bước 3; APK demo ngày 29/11 chưa có hai nút mới.

1. Bật backend. Tạo phiếu thử mới tại gốc dự án:

```powershell
node mobile/tool/prepare_sync_fixture.mjs
$demo = Get-Content mobile/build/verification/sync-live-fixture.json -Raw | ConvertFrom-Json
$demo.orders.android
```

2. Đăng nhập app, mở đúng mã phiếu vừa in ra, **Bắt đầu làm** khi còn mạng. Tắt mạng riêng giả lập bằng các lệnh ở mục tuần 4–5 bên dưới, rồi bấm **Tạm dừng** với lý do. Chỉ tạo một thao tác trong lượt demo này.
3. Khi giả lập vẫn offline, dùng terminal tại gốc dự án để thay đổi phiên bản phiếu trên máy chủ:

```powershell
node mobile/tool/change_conflict_demo.mjs android
```

4. Bật lại mạng giả lập, vào **Trạng thái đồng bộ** → **Đồng bộ ngay** nếu app chưa tự gửi. Thao tác báo **Xung đột, cần kiểm tra**.
5. Thử **Thử lại (Retry)** → đọc hộp xác nhận → **Thử lại**: app tải phiếu mới nhất, tạo lần thử mới; bản bị từ chối vẫn giữ trong lịch sử. Khi thành công, bản mới báo **Đã đồng bộ**.
6. Muốn thử **Hủy thao tác (Discard)**: dùng phiếu `$demo.orders.androidConflict`, lặp lại bước 2–4 với lệnh `node mobile/tool/change_conflict_demo.mjs androidConflict`. Chọn Discard → xác nhận: app lấy lại dữ liệu máy chủ, dừng áp dụng thay đổi của phiếu trên máy; giữ nội dung và bản nháp đang có.

Retry sau timeout/mất phản hồi giữ nguyên UUID và nội dung. Retry xung đột đã xác nhận tạo UUID mới sau khi kiểm tra trạng thái. Chuỗi nhiều thao tác liên quan cần Discard và nhập lại theo thứ tự; không tự gửi lại riêng một bước. Discard yêu cầu có mạng và kết quả cũ đã rõ.

Thông báo thiếu kho hiển thị kèm phụ tùng/số lượng và tồn lúc chọn nếu đã lưu. Backend hiện báo thiếu kho tại bước thủ kho duyệt; yêu cầu mobile vẫn là PENDING. Bộ test giao diện dùng phản hồi mẫu để kiểm tra thông báo kho, bộ API thật kiểm tra đúng bước duyệt này.

Kiểm tra tự động (tạo fixture mới trước mỗi lượt API):

```powershell
# Tại gốc dự án
node mobile/tool/prepare_sync_fixture.mjs
cd mobile
flutter analyze
flutter test
flutter test test/conflict_retry_live_test.dart --dart-define=MOBILE_LIVE_CONFLICT=true
```

Kết quả ngày 09/12: **181 unit/widget tests và 4 kịch bản API thật đạt**. Báo cáo `mobile/build/verification/conflict-retry-live-report.json`, log `dec09-*`. Lượt này chưa build APK demo mới hoặc chạy UI native/iOS; dùng source mới để trình diễn.

## Thứ Năm tuần 6 (10/12): chạy widget test lịch sử / CONFLICT

Mở terminal PowerShell, chạy:

```powershell
cd D:\Tuan3\mobile
flutter test test/asset_history_widget_test.dart test/sync_conflict_widget_test.dart test/sync_queue_widget_test.dart
```

Kết quả mong đợi: **58 test đạt** (50 test mới hôm nay + 8 smoke test có sẵn).

| Bộ test | Số test | Kiểm tra chính |
| --- | ---: | --- |
| `asset_history_widget_test.dart` | 17 | Tải/rỗng/lỗi, xem thêm, refresh, offline, 401/403/404, rời màn hình khi đang tải |
| `sync_conflict_widget_test.dart` | 33 | Retry/Discard, đúng tài khoản/phiếu, bấm lặp, lỗi, trạng thái kết nối, phản hồi muộn, chữ lớn |
| `sync_queue_widget_test.dart` | 8 | Luồng đồng bộ và xác nhận cơ bản đã có từ trước |

Kiểm tra toàn bộ mobile:

```powershell
flutter analyze
flutter test
```

Ngày 10/12: analyzer sạch, **231 test đạt**, 4 bộ API thật opt-in được bỏ qua trong lượt mặc định. Test widget dùng repository giả lập, chạy trực tiếp bằng Flutter Test; không cần bật backend hoặc giả lập Android.

Đã sửa hai lỗi được test phát hiện: khóa Discard khi chưa cấu hình Sync API; bỏ qua callback hết phiên từ yêu cầu của màn hình đã đóng. Log `mobile/build/verification/dec10-*`, báo cáo `widget-tests-report.json`. Kiểm thử API thật ngày 09/12 ở mục Thứ Tư; APK/điện thoại thật theo lịch Thứ Bảy.

## Tuần 4–5: thử mất mạng, mở lại app và đồng bộ thật

Phải dùng APK `app-debug.apk` mới build từ source ngày 29/11; APK cũ ngày 18/11 chỉ lưu hàng đợi. Để tạo bộ công việc riêng cho demo đồng bộ, chạy tại thư mục gốc:

```powershell
node mobile/tool/prepare_sync_fixture.mjs
```

Mở công việc `[SV05 SYNC ...] android` ở mức Khẩn cấp. Thông tin bộ dữ liệu ở `mobile/build/verification/sync-live-fixture.json`.

1. Khi còn mạng: đăng nhập, mở công việc mới, Bắt đầu làm → Thêm phụ tùng → tìm/chọn phụ tùng để tải dữ liệu cần dùng về máy.
2. Nhập báo cáo/vật tư đang soạn; chờ dòng **Bản nháp đã lưu trên máy**.
3. Tắt mạng riêng giả lập rồi đóng/mở app bằng PowerShell:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s emulator-5554 shell svc wifi disable
& $adb -s emulator-5554 shell svc data disable
& $adb -s emulator-5554 shell am force-stop com.example.smart_cmms_mobile
& $adb -s emulator-5554 shell am start -n com.example.smart_cmms_mobile/.MainActivity
```

4. Mở lại công việc: vẫn có dữ liệu/bản nháp, app báo đang offline. Thử tạm dừng/tiếp tục hoặc gửi yêu cầu vật tư → chỉ lưu **Chờ đồng bộ**.
5. Quay lại bằng **Giữ bản nháp và quay lại** → trang chủ → **Trạng thái đồng bộ**. Đóng/mở app lần nữa, hàng đợi vẫn còn.
6. Bật lại mạng:

```powershell
& $adb -s emulator-5554 shell svc wifi enable
& $adb -s emulator-5554 shell svc data enable
```

7. Vào **Trạng thái đồng bộ**: app tự gửi khi có mạng trở lại; có thể bấm **Đồng bộ ngay**. Thao tác thành công đổi sang **Đã đồng bộ**, dữ liệu công việc/vật tư được tải lại từ máy chủ.
8. Muốn thử xung đột: khi app đang offline và đã ghi thao tác, dùng Swagger/web bằng tài khoản có quyền đổi trạng thái hoặc phân công công việc đó. Bật mạng lại → kiểm tra **Xung đột, cần kiểm tra** → **Hủy thao tác (Discard)** → xác nhận. Nội dung bị từ chối vẫn còn trong lịch sử để tham khảo. APK cũ dùng nhãn **Lấy dữ liệu máy chủ**; cách thử Retry mới ở mục Thứ Tư.

Chỉ dùng được dữ liệu đã tải trước; đăng nhập lần đầu/token hết hạn cần mạng. Mất phản hồi sẽ thử lại cùng UUID, không tạo thao tác mới. Hàng đợi từ APK cũ thiếu phiên bản sẽ báo cần kiểm tra; lấy dữ liệu máy chủ rồi nhập lại nếu còn phù hợp. Vật tư vẫn cần thủ kho duyệt trước khi hoàn thành.

Kiểm tra tự động trên máy hiện tại (tạo bộ fixture mới trước mỗi lượt):

```powershell
cd D:\Tuan3\mobile
flutter test test/work_order_sync_live_test.dart --dart-define=MOBILE_LIVE_SYNC=true
cd ..
node mobile/tool/verify_android_sync.mjs
```

Kết quả ở `mobile/build/verification/sync-live-report.json` và `sync-android-report.json`. Kịch bản Android chỉ dùng giả lập dự án, tạm tắt mạng giả lập và bật lại khi kết thúc.

## Demo Chủ Nhật 13/12 từ dữ liệu sạch

Xem [HUONG_DAN_CHU_NHAT.md](HUONG_DAN_CHU_NHAT.md) và [báo cáo SV05](docs/SV05_SUNDAY_DEMO_2026-12-13.md). Lượt này dùng API 3001, database cổng 5433 và AVD `emulator-5556` riêng; các bước API 3000 phía trên thuộc môi trường demo trước đó.

## Kiểm thử ngày 18/12 — cache phụ tùng và vật tư

Trong `mobile/`, chạy `flutter test test/offline_parts_materials_test.dart`. Bộ này dùng SQLite thật và repository mạng mô phỏng, không cần Docker/Android. Xem [33 ca kiểm tra và hai lỗi đã sửa](docs/SV05_OFFLINE_PARTS_2026-12-18.md).

## Kiểm tra ngày 19/12 — Web và Android qua LAN

Xem [lệnh chạy LAN tuần 7](HUONG_DAN_LAN_TUAN7.md) và [báo cáo/ảnh thật](docs/SV05_LAN_2026-12-19.md). Bốn nhóm kiểm tra Android LAN đạt; Web hiện bị HTTP 400 ngay khi đăng nhập, nên luồng tạo phiếu/duyệt kho/nghiệm thu Web chưa được xác nhận hoàn thành.

## Chốt bàn giao ngày 20/12

Xem [báo cáo mới nhất và việc còn cần phối hợp](docs/SV05_WEEK7_HANDOFF_2026-12-20.md). Bản gộp trên develop đạt analyzer, **304 test** và **4 nhóm Android LAN**; Web vẫn bị HTTP 400, CI chưa có mobile-checks. Khi chạy lại công cụ, đặt `$env:MOBILE_LAN_RUN='week7-20261220'` để lưu kết quả riêng. IP Wi-Fi lượt này là `192.168.1.135`, thay IP nếu mạng thay đổi.
