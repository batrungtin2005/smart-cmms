# SV05 — Cache phụ tùng ngày 18/12, đợt 1

Nhánh `test/sv05-offline-parts-cache`, bắt đầu từ develop `e15784e`. Đây là phần đầu của nhiệm vụ ngày 18 trong [kế hoạch tuần 7](../../docs/08_ke_hoach_task_tuan_7_fix_va_tich_hop.md).

## Đã có trong đợt 1

Bổ sung **14 test cache phụ tùng** trong `test/offline_parts_materials_test.dart`. Mỗi test dùng file SQLite tạm thật; repository mạng được mô phỏng.

- Đóng/mở database vẫn giữ tên tiếng Việt, đơn vị, tồn kho, phân trang và thời điểm tải.
- Chỉ dùng cache khi lỗi kết nối; không che lỗi HTTP 401/403/404/429/500 hoặc tạo tồn kho giả khi chưa tải.
- Tìm kiếm trên nhiều trang đã tải, loại trùng, phân trang và trường hợp không có kết quả.
- Không đọc chéo tài khoản/API; từ chối phiên hết hạn; làm mới tồn kho sau kết nối lại.

Kiểm tra riêng phần này: analyzer sạch, **245 test đạt**, 4 bộ live opt-in bỏ qua. Log local: `build/verification/dec18-batch1-analyze.log`, `dec18-batch1-tests.log`.

## Giữ cho đợt 2

**19 test tạo/hủy yêu cầu vật tư**, bản sửa hủy trùng/sai tổng số và báo cáo đầy đủ vẫn ở local. Nhiệm vụ ngày 19 cũng giữ ở local, chưa push trong đợt này.

## Chạy lại

Trong `mobile/`:

```powershell
flutter test test/offline_parts_materials_test.dart
flutter analyze
flutter test
```

## Ghi chú PR đợt 1 vào develop

Tiêu đề: `SV05: Kiểm tra cache phụ tùng offline — 18/12, đợt 1`.

```text
Bổ sung 14 test cache phụ tùng dùng SQLite thật: giữ dữ liệu qua mở lại, tìm kiếm/phân trang, mất mạng và phân tách tài khoản/API.
Analyzer sạch, 245 test đạt; 4 bộ live opt-in bỏ qua.
Đây là đợt 1 của ngày 18. Test tạo/hủy vật tư và các bản sửa tương ứng giữ cho đợt 2; chưa đưa nhiệm vụ ngày 19 lên GitHub.
```
