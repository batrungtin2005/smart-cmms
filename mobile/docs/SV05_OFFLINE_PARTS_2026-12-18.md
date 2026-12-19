# SV05 — Cache phụ tùng và yêu cầu vật tư, 18/12/2026

Theo [kế hoạch tuần 7](../../docs/08_ke_hoach_task_tuan_7_fix_va_tich_hop.md), nhánh local `test/sv05-offline-parts-cache` bắt đầu từ `develop` **e15784e**. Công việc được giữ tại máy theo yêu cầu, chưa push hoặc mở PR.

## Đã thực hiện

Bổ sung **33 test** trong `test/offline_parts_materials_test.dart`. Mỗi test dùng file SQLite tạm riêng qua `sqflite_common_ffi`; các ca khởi động lại đóng/mở database thật. Repository mạng được mô phỏng, không gọi backend thật trong bộ test này.

- Cache phụ tùng: giữ Unicode/đơn vị/tồn kho/phân trang và thời điểm tải qua mở lại; tìm kiếm trên nhiều trang đã tải, loại trùng; tìm không có kết quả; cập nhật tồn khi có mạng lại.
- Mất mạng: chỉ dùng cache khi lỗi kết nối; không che lỗi HTTP 401/403/404/429/500; không tự tạo dữ liệu khi chưa tải.
- Phân tách cache: tài khoản khác, API khác và phiên hết hạn không đọc được dữ liệu đã tải.
- Tạo phiếu offline: giữ UUID, mã/tên/số lượng phụ tùng, phiên bản công việc, ghi chú và trạng thái PENDING qua khởi động lại; không gọi API hoặc tự trừ tồn kho.
- Hủy phiếu offline: giữ UUID/thứ tự phụ thuộc, lý do, chi tiết và bộ lọc sau mở lại; kiểm tra hủy trùng/hủy đồng thời, hủy phiếu của người khác và dữ liệu không hợp lệ.
- Thao tác online chưa rõ kết quả không tự biến thành một thao tác chờ mới.

## Lỗi phát hiện và sửa

**Hủy trùng:** hai lần hủy có thể cùng mang object PENDING cũ, tạo hai thao tác CANCEL. Đã đọc lại trạng thái bền vững trong khối ghi tuần tự và chỉ nhận phiếu còn PENDING, đúng người, đúng công việc. Lần hủy sau bị từ chối, giữ thao tác/lý do đầu.

**Tổng số theo bộ lọc:** hủy offline một phiếu đã tải từ server làm danh sách “Đã hủy” có một dòng nhưng tổng số bằng 0. Đã điều chỉnh tổng số/tổng trang theo trạng thái trước và sau; khi trang server đã cập nhật thì không tính trùng lớp dữ liệu local.

Trước sửa: **30 đạt, 3 thất bại** (hủy trùng, hủy đồng thời, tổng bộ lọc). Sau sửa: **33/33 đạt**. Chỉ sửa logic mobile tại `OfflineWorkOrderRepository`.

## Kết quả kiểm tra

- `flutter analyze --no-pub`: không có vấn đề.
- `flutter test --no-pub test/offline_parts_materials_test.dart`: **33 đạt**.
- `flutter test --no-pub`: **264 đạt**, 4 bộ live opt-in được bỏ qua.
- Log local, không đưa vào Git: `build/verification/dec18-before-fix.log`, `dec18-focused.log`, `dec18-analyze.log`, `dec18-all-tests.log`.

Số 264 = 231 test có trên develop + 33 test ngày 18. PR #75 có 40 test ngày 17 chưa được merge vào develop tại thời điểm lấy code, nên không cộng 40 test đó vào kết quả nhánh này. Kết quả unit/SQLite này không thay thế kiểm thử APK/Web/API thật của nhiệm vụ ngày 19.

## Chạy lại

Từ thư mục `mobile/`:

```powershell
flutter test test/offline_parts_materials_test.dart
flutter analyze
flutter test
```

## Ghi chú khi được phép đẩy

Base PR: `develop`. Tiêu đề: `SV05: Kiểm tra cache phụ tùng, tạo/hủy vật tư offline — 18/12`.

```text
Bổ sung 33 test SQLite thật cho cache phụ tùng và tạo/hủy yêu cầu vật tư offline.
Sửa lỗi tạo thao tác hủy trùng khi dùng dữ liệu PENDING cũ và sai tổng số/tổng trang sau hủy offline.
Xác nhận giữ UUID/dữ liệu qua khởi động lại, không tự trừ tồn, không che lỗi quyền/HTTP và không đọc chéo tài khoản/API.
Analyzer sạch, 264 test đạt; 4 bộ live opt-in bỏ qua trên develop e15784e + thay đổi ngày 18.
```
