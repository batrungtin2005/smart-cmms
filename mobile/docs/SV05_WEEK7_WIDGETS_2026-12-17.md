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

Bổ sung kiểm tra form nhập mã, callback quét QR, xử lý lỗi, thử lại và vòng đời màn hình. Phần này dành cho lần đẩy thứ hai, chưa có trong nội dung lần đẩy 1.

## Lệnh kiểm tra

Từ `mobile/`:

```powershell
flutter test test/login_screen_widget_test.dart
flutter analyze
flutter test
```

Tạo lại ảnh minh chứng trên máy Windows hiện tại (điều chỉnh đường dẫn SDK nếu khác):

```powershell
flutter test test/login_screen_widget_test.dart --dart-define=SV05_WIDGET_EVIDENCE=true --dart-define=SV05_WIDGET_EVIDENCE_FONT_DIR=C:/src/flutter/bin/cache/artifacts/material_fonts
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
