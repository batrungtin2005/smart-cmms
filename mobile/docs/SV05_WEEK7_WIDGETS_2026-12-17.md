# SV05 — Widget test đăng nhập và tra cứu, 17/12/2026

Nhiệm vụ Thứ Năm trong [kế hoạch tuần 7](../../docs/08_ke_hoach_task_tuan_7_fix_va_tich_hop.md). Nhánh `test/sv05-login-lookup-widget-tests` tạo từ develop `e15784e`. Theo yêu cầu SV05, công việc chia hai phần để đẩy hai lần trong ngày.

## Lần đẩy 1 — LoginScreen

- Bổ sung **20 widget test** trong `test/login_screen_widget_test.dart`, chạy qua `SmartCmmsApp` và controller thật; repository hoặc HTTP được mô phỏng có kiểm soát.
- Kiểm tra username trống/toàn khoảng trắng, mật khẩu trống/đủ đúng 6 ký tự, trim username/email và giữ nguyên khoảng trắng mật khẩu, submit từ bàn phím, ẩn/hiện mật khẩu.
- Kiểm tra khóa form khi đang gửi; lỗi 400/403/429/503/mất mạng; giữ dữ liệu để thử lại, xóa lỗi khi sửa trường, lỗi lưu trữ không lộ nội dung nội bộ và bố cục 360×740/chữ 150%.
- Dùng `AuthRepositoryImpl` và HTTP mock trả role mới `WAREHOUSE_KEEPER` để xác nhận app từ chối truy cập Home và không lưu token cho tài khoản đó.
- **20/20 test mới đạt**, analyzer sạch; toàn bộ **251 unit/widget test đạt**, 4 bộ live opt-in được bỏ qua trong lượt mặc định. Log `build/verification/dec17-login-widget.log`, `dec17-part1-analyze.log`, `dec17-part1-tests.log`.

Ảnh dưới đây là **render của Flutter widget test với dữ liệu mô phỏng**, không phải kiểm thử trên điện thoại hoặc API thật:

![Login từ chối role kho](evidence/2026-12-17/login-role-rejected.png)

![Validation màn hình nhỏ, chữ 150%](evidence/2026-12-17/login-validation-large-text.png)

## Phần 2 — AssetLookupPage

- Bổ sung **20 widget test** trong `test/asset_lookup_page_widget_test.dart`, dùng màn hình thật với repository và callback camera mô phỏng.
- Kiểm tra mã trống/sai định dạng, submit từ bàn phím, trim/viết hoa mã, từ chối QR của ứng dụng khác, quét lại sau lỗi, không nhận thêm frame khi đang tra cứu, khóa form khi đang gửi và chuyển giữa camera/nhập tay.
- Kiểm tra lỗi 401/403/404/503/mất mạng, thử lại giữ mã, thông báo lỗi nội bộ an toàn, quay lại xóa mã cũ, bỏ qua phản hồi đến sau khi đóng màn hình và bố cục nhỏ có bàn phím/chữ 150%.
- Phát hiện lỗi thật: `CameraFailureView` tràn **26 px** khi chưa cấp quyền camera ở màn hình **360×740, chữ 150%**. Đổi vùng hướng dẫn thành `SingleChildScrollView` để cuộn tới nút thử lại và vẫn chuyển được sang nhập tay. Test hồi quy thất bại trước sửa, đạt sau sửa.
- **20/20 test tra cứu đạt**, analyzer sạch; toàn bộ **271 unit/widget test đạt**, 4 bộ live opt-in được bỏ qua. Log local: `build/verification/dec17-lookup-before-fix.log`, `dec17-lookup-widget.log`, `dec17-full-analyze.log`, `dec17-full-tests.log`.

Hai ảnh này cũng là **render widget với dữ liệu mô phỏng**. Kiểm tra callback quét không thay thế việc giải mã QR bằng camera thật; lượt này không chạy APK, API thật hoặc iOS.

![Nhập mã sai định dạng](evidence/2026-12-17/lookup-manual-validation.png)

![Hướng dẫn quyền camera cuộn được khi chữ 150%](evidence/2026-12-17/lookup-camera-permission-large-text.png)

## Trạng thái bàn giao hai lần

Đã hoàn thành cả hai phần ở local, tổng cộng **40 test mới**. Lần đẩy đầu chỉ đưa commit `39769ce` (LoginScreen, 20 test và ảnh/ghi chú tương ứng) lên nhánh `test/sv05-login-lookup-widget-tests`. Phần tra cứu, bản sửa camera và nội dung báo cáo đầy đủ này được lưu thành **commit tiếp theo ở local**, dành cho lần đẩy thứ hai; chưa đẩy trong lượt đầu.

Khi đến lần đẩy thứ hai, kiểm tra đúng nhánh và commit đi trước remote bằng `git status` / `git log '@{upstream}..HEAD'`, rồi mới chạy `git push`. Không merge vào `develop` hoặc `main` trong bước này; lead review và merge PR vào `develop` theo kế hoạch.

## Lệnh kiểm tra

Từ `mobile/`:

```powershell
flutter test test/login_screen_widget_test.dart
flutter test test/asset_lookup_page_widget_test.dart
flutter analyze
flutter test
```

Tạo lại ảnh minh chứng trên máy Windows hiện tại (điều chỉnh đường dẫn SDK nếu khác):

```powershell
flutter test test/login_screen_widget_test.dart --dart-define=SV05_WIDGET_EVIDENCE=true --dart-define=SV05_WIDGET_EVIDENCE_FONT_DIR=C:/src/flutter/bin/cache/artifacts/material_fonts
flutter test test/asset_lookup_page_widget_test.dart --dart-define=SV05_WIDGET_EVIDENCE=true --dart-define=SV05_WIDGET_EVIDENCE_FONT_DIR=C:/src/flutter/bin/cache/artifacts/material_fonts
```

Chế độ mặc định/CI không đọc font từ máy và không ghi ảnh. Chế độ chụp dùng font/icon có sẵn trong Flutter SDK, không thêm dependency hay nhúng tài khoản thật.

## Ghi chú PR cho lần đẩy 1

Tiêu đề: `SV05: Bổ sung widget test đăng nhập — tuần 7, đợt 1`

```text
Bổ sung 20 widget test LoginScreen: validation, bàn phím, giữ dữ liệu/thử lại, trạng thái đang gửi, lỗi mạng/máy chủ và role WAREHOUSE_KEEPER.
Kiểm tra màn hình 360×740 với chữ 150%; có ảnh render widget minh chứng.
Analyzer sạch, 251 unit/widget test đạt; 4 bộ live opt-in được bỏ qua.
Đây là phần 1 của nhiệm vụ 17/12. AssetLookupPage được giữ cho lần đẩy thứ hai.
```

## Ghi chú PR sau khi đẩy đủ hai phần

Tiêu đề: `SV05: Bổ sung widget test đăng nhập và tra cứu tài sản — tuần 7`

```text
Hoàn thành nhiệm vụ SV05 ngày 17/12: bổ sung 40 widget test LoginScreen và AssetLookupPage.
Bao phủ validation, lỗi đăng nhập/mạng/quyền, trạng thái đang gửi, quét QR/nhập tay, thử lại và đóng màn hình khi request chưa xong.
Sửa tràn 26 px ở thông báo quyền camera khi màn hình 360×740 và chữ 150%; có test hồi quy và ảnh render widget minh chứng.
Kiểm tra: flutter analyze sạch, flutter test đạt 271 test; 4 bộ live opt-in được bỏ qua. Lượt này dùng repository/camera mô phỏng, không chạy APK/API thật hoặc iOS.
```
