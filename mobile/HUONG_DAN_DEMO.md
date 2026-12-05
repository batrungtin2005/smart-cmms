# Demo mobile tuần 1–5 bằng API thật

Dành cho máy Windows hiện tại. Dùng PowerShell trong VS Code; mở Docker Desktop trước.

## 1. Bật backend

Đã lấy develop `847a63c` có Sync API ngày 29/11/2026. Database riêng trên máy này đã được sao lưu và nâng cấp. Nếu dùng lại database demo cũ ở máy khác: dừng backend, giữ PostgreSQL chạy rồi dùng `node mobile/tool/prepare_sync_backend.mjs` tại thư mục gốc. Công cụ chỉ hỗ trợ `smart_cmms_mobile_dev` trên localhost và sao lưu trước khi nâng cấp; xem thêm [migration của nhóm](../backend/src/database/migrations/README.md).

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
$qr = 'D:\Tuan3\mobile\build\verification\asset-qr-camera.png'
& "$env:LOCALAPPDATA\Android\Sdk\emulator\emulator.exe" -avd smart_cmms_api_30_light -memory 1536 -cores 2 -no-snapshot -gpu swiftshader -feature -Vulkan -timezone Asia/Bangkok -camera-back "imagefile:$qr"
```

Chờ Android khởi động xong. Máy 8 GB RAM nên build APK xong rồi mới mở giả lập.

## 3. Cài APK gọi API thật

Trong terminal khác:

```powershell
$adb = "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe"
& $adb -s emulator-5554 install -r 'D:\Tuan3\mobile\build\app\outputs\flutter-apk\app-debug.apk'
& $adb -s emulator-5554 shell am start -n com.example.smart_cmms_mobile/.MainActivity
```

Nếu sửa code và cần chạy bản mới, thay bước cài APK bằng:

```powershell
cd D:\Tuan3\mobile
flutter pub get
flutter run -d emulator-5554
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
8. Muốn thử xung đột: khi app đang offline và đã ghi thao tác, dùng Swagger/web bằng tài khoản có quyền đổi trạng thái hoặc phân công công việc đó. Bật mạng lại → kiểm tra **Xung đột, cần kiểm tra** → **Lấy dữ liệu máy chủ** → xác nhận. Nội dung bị từ chối vẫn còn trong lịch sử để tham khảo.

Chỉ dùng được dữ liệu đã tải trước; đăng nhập lần đầu/token hết hạn cần mạng. Mất phản hồi sẽ thử lại cùng UUID, không tạo thao tác mới. Hàng đợi từ APK cũ thiếu phiên bản sẽ báo cần kiểm tra; lấy dữ liệu máy chủ rồi nhập lại nếu còn phù hợp. Vật tư vẫn cần thủ kho duyệt trước khi hoàn thành.

Kiểm tra tự động trên máy hiện tại (tạo bộ fixture mới trước mỗi lượt):

```powershell
cd D:\Tuan3\mobile
flutter test test/work_order_sync_live_test.dart --dart-define=MOBILE_LIVE_SYNC=true
cd ..
node mobile/tool/verify_android_sync.mjs
```

Kết quả ở `mobile/build/verification/sync-live-report.json` và `sync-android-report.json`. Kịch bản Android chỉ dùng giả lập dự án, tạm tắt mạng giả lập và bật lại khi kết thúc.
