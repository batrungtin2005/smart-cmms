# SV05 — Chốt kiểm thử và bàn giao mobile, 20/12/2026

**Phần kiểm thử/báo cáo mobile đã cập nhật; luồng liên thông Web–Mobile vẫn bị chặn khi Web đăng nhập.** Chưa xác nhận nghiệm thu trọn hệ thống hoặc release.

Trong [kế hoạch tuần 7](../../docs/08_ke_hoach_task_tuan_7_fix_va_tich_hop.md), ngày 20 chỉ có đầu việc riêng của SV06 (báo cáo QA) và SV01 (demo, review/merge, CI/release), không giao task mới cho SV05. Theo yêu cầu của SV05, lượt này hỗ trợ chốt kết quả mobile và bàn giao phần còn chặn; giữ phạm vi trong `mobile/`.

## Source và trạng thái bàn giao

- Develop đã lấy mới nhất: **f2cc0df20c524ceafb769e10d0a853e5c1094b97**, đã có phần SV05 ngày 17 (**PR #75**) và ngày 18 (**PR #79**).
- Phần ngày 19 ở **[PR #81](https://github.com/batrungtin2005/smart-cmms/pull/81)**, trạng thái **Open, chưa merge** lúc kiểm tra. Vì vậy nhánh local `docs/sv05-week7-handoff` kết hợp source develop mới và công cụ/báo cáo PR #81 để chạy; chưa push nhánh bàn giao này.
- Source chạy kiểm tra: **6c586a9891c676452b4b0b3298e166f95b274671**. `mobile/lib`, backend, frontend và workflow giống develop f2cc0df. Hai script kiểm tra được bổ sung tùy chọn lưu kết quả từng lượt; không sửa logic sản phẩm trong lượt ngày 20.
- Tài liệu QA chung, workflow, merge vào develop/main và tag release vẫn thuộc SV06/lead; không sửa hoặc xác nhận thay những phần đó.

## Kết quả chạy lại

| Nội dung | Kết quả ngày 20 |
| --- | --- |
| `flutter analyze --no-pub` | Sạch |
| `flutter test --no-pub` | **304 đạt**, 4 bộ live opt-in bỏ qua |
| Backend build để chạy môi trường LAN | Đạt |
| APK Android debug x64 1.0.0+2 | Build đạt, API LAN 192.168.1.135:3001 |
| Cài APK và đối chiếu hash với APK thực tế trên máy ảo | Đạt |
| Đăng nhập mới từ giao diện Android qua LAN | Đạt |
| Mở lại app, khôi phục phiên, tải công việc qua LAN | Đạt |
| Mất mạng, mở lại app và xem danh sách cached | Đạt; **1 trang/20 công việc**, đúng scope LAN |
| Khôi phục mạng giả lập khi xong | Đạt |
| Admin/kỹ thuật viên đăng nhập API và đọc profile qua LAN | Đạt |
| Chrome thật gửi đăng nhập Web qua LAN | **HTTP 400, vẫn sai DTO** |
| Web tạo/giao phiếu → Mobile/vật tư/offline/sync → Web CLOSED | **Chưa nghiệm thu**, bị chặn từ đăng nhập Web |

304 = 231 test trước tuần 7 + 40 test ngày 17 + 33 test ngày 18, nay cùng nằm trên develop. Các bộ HTTP/SQLite live opt-in không được bật trong lượt `flutter test` mặc định; bốn nhóm native ở bảng trên là kiểm tra APK thực tế riêng.

Đã chạy bằng Chrome profile thử riêng và AVD `smart_cmms_sunday_api_30`, Android 11/API 30, `emulator-5556`. Chưa kiểm tra điện thoại Android thật hoặc iOS/Mac. Các phiếu trong ảnh danh sách là dữ liệu thử có sẵn, không phải phiếu mới được tạo/nghiệm thu qua Web ngày 20.

Dùng lại database mobile riêng cổng 5433 và Redis 6380, không reset: **301 thiết bị, 64 phụ tùng, 1.029 công việc, đủ 1.000 WO-SEED**. IP Wi-Fi hiện tại **192.168.1.135**; IP 192.168.1.111 trong báo cáo ngày 19 là địa chỉ cũ.

SHA-256 APK mới, đã đối chiếu với bản cài trên giả lập:

```text
faf0d2a364a0586d2e631682b7ff52b4e8b95c8fbd264433037a4436c3f17080
```

## Những việc còn cần phối hợp

| Người phụ trách | Việc còn lại và bằng chứng |
| --- | --- |
| **SV04** | Sửa Login Web gửi `username` thay `email`, cập nhật test. Chrome thật vẫn gửi `email,password`; backend trả `property email should not exist, username should not be empty, username must be a string`. API đối chứng cùng tài khoản hợp lệ vẫn đăng nhập được. |
| **SV06/lead** | Source workflow hiện chỉ có backend/frontend checks, chưa có job `mobile-checks` hoặc lệnh Flutter. 304 test local không thay cho CI mobile. |
| **Lead** | Review PR #81. Sau khi các bản sửa liên quan được gộp, phối hợp chạy lại đủ luồng Web–Backend–Mobile rồi mới chốt nghiệm thu/release. |
| **SV05** | Khi Web hết lỗi, chạy tiếp các bước UI thật: Web tạo/giao phiếu, Mobile yêu cầu vật tư, Web duyệt, Mobile hoàn thành offline/giữ UUID/đồng bộ, Web CLOSED; đối chiếu tồn kho chỉ trừ một lần. |

Đã đọc trạng thái CI GitHub trên develop f2cc0df: hai loại job **Backend Lint, Test & Build** và **Frontend Lint & Build** thành công; hai sự kiện push/PR tạo bốn bản ghi check. Không có kết quả CI mobile để xác nhận. Ví dụ: [backend check](https://github.com/batrungtin2005/smart-cmms/actions/runs/50539654095/job/155944356604), [frontend check](https://github.com/batrungtin2005/smart-cmms/actions/runs/50539654095/job/155944356861). Điều này không xác nhận luồng đăng nhập/tạo phiếu Web chạy được.

## Minh chứng và chạy lại

[Tóm tắt JSON: test, native, Web, CI, PR và source](evidence/2026-12-20/summary.json).

![Web thật vẫn bị HTTP 400](evidence/2026-12-20/web-login-http400.png)

![Android đăng nhập mới qua LAN](evidence/2026-12-20/android-lan-home.png)

![Android mở lại danh sách khi mất mạng](evidence/2026-12-20/android-lan-offline.png)

Các giá trị nhập đã được xóa khỏi ảnh Web sau khi ghi nhận request/phản hồi thật. Không đưa mật khẩu/token vào báo cáo. Log, APK và SQLite ở `build/verification/week7-20261220/`, nằm ngoài Git. Hash minh chứng và bản APK đã cài ngày 19 vẫn khớp, không bị ghi đè.

Xem [hướng dẫn LAN](../HUONG_DAN_LAN_TUAN7.md) để mở backend, Web, Chrome và AVD trước khi kiểm tra. Trong terminal chạy công cụ:

```powershell
. ./mobile/tool/week7_lan_environment.ps1 -LanIp 192.168.1.135
$env:MOBILE_LAN_RUN='week7-20261220'
node mobile/tool/verify_web_mobile_lan.mjs
node mobile/tool/verify_android_lan_readiness.mjs
```

`MOBILE_LAN_RUN` chọn thư mục kết quả/ảnh riêng, chỉ chấp nhận tên thư mục đơn giản; bỏ biến này thì giữ mặc định ngày 19 để tương thích lệnh cũ. Web gate trả mã **2** khi chưa nghiệm thu, Android readiness đạt không đổi trạng thái của cả luồng thành hoàn thành. Dữ liệu cache native và ảnh của từng lượt được lưu cùng thư mục đã chọn.

## Ghi chú bàn giao sau khi được phép đẩy

Tiêu đề: `SV05: Chốt kiểm thử mobile tuần 7 và bàn giao phần còn chặn — 20/12`.

```text
Chốt kiểm thử mobile trên develop f2cc0df: analyzer sạch, 304 test đạt, 4 bộ live opt-in bỏ qua.
Build APK mới và chạy lại 4 nhóm Android LAN trên API 30: hash APK, đăng nhập, khôi phục phiên/tải công việc và cache offline qua mở lại đều đạt.
Chạy lại Chrome thật: Web vẫn HTTP 400 do gửi email thay username; chưa nghiệm thu toàn luồng tạo phiếu/vật tư/offline/sync/CLOSED.
Bổ sung lưu minh chứng theo từng lượt, giữ nguyên ảnh/report/APK ngày 19; cập nhật tiến độ và hướng dẫn.
Ghi rõ PR #81 đang chờ merge và CI chưa có mobile-checks để SV04/SV06/lead phối hợp xử lý. Không sửa source Web/backend/workflow, không merge/release thay lead.
```
