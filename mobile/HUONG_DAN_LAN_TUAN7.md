# Chạy kiểm tra LAN tuần 7 — SV05

**Hiện chưa nghiệm thu trọn luồng ngày 19:** Web thật bị HTTP 400 khi đăng nhập do gửi `email` thay cho `username`. Xem [báo cáo ngày 19](docs/SV05_LAN_2026-12-19.md). Công cụ dưới đây ghi lỗi thật, không tự sửa request hoặc dùng API thay thao tác Web.

Các lệnh PowerShell chạy từ thư mục gốc `D:\Tuan3`. Dùng `.env` riêng đã có; không đưa mật khẩu/token vào lệnh hoặc Git. IP `192.168.1.111` là IP lúc kiểm tra, đổi `-LanIp` nếu Wi-Fi đổi địa chỉ.

## 1. Chuẩn bị

Mở Docker Desktop. Cài dependency bằng lockfile của nhóm nếu máy chưa có; trên máy hiện tại các dependency đã sẵn sàng.

```powershell
. ./mobile/tool/week7_lan_environment.ps1 -LanIp 192.168.1.111
docker compose --env-file .env -f mobile/tool/sunday-demo.compose.yml -p smart-cmms-sv05-sunday up -d --wait
npm --prefix backend run build
node backend/dist/main.js
```

Database mobile riêng cổng 5433 và Redis 6380 giữ nguyên dữ liệu thử cũ. Không chạy lại seed/reset. Nếu dựng máy mới, chuẩn bị dữ liệu theo [hướng dẫn môi trường riêng](HUONG_DAN_CHU_NHAT.md) trước.

## 2. Chạy Web — terminal khác

```powershell
. ./mobile/tool/week7_lan_environment.ps1 -LanIp 192.168.1.111
npm --prefix frontend run dev -- --host 0.0.0.0 --port 5179 --strictPort
```

Mở `http://192.168.1.111:5179/login`. Bấm đăng nhập bằng tài khoản thử trong `.env`. Khi backend báo lỗi DTO hiện tại, dừng luồng và gửi lỗi cho SV04; không sửa source Web trong nhánh SV05.

## 3. Kiểm tra Web tự động bằng Chrome thật

Terminal khác, dùng profile Chrome riêng:

```powershell
. ./mobile/tool/week7_lan_environment.ps1 -LanIp 192.168.1.111
$profilePath = Join-Path $PWD 'mobile/build/verification/week7-20261219/chrome-profile'
Start-Process -FilePath 'C:\Program Files\Google\Chrome\Application\chrome.exe' -WindowStyle Hidden -ArgumentList @('--headless=new','--remote-debugging-address=127.0.0.1','--remote-debugging-port=9227',"--user-data-dir=$profilePath",'--no-first-run','--no-default-browser-check','about:blank')
node mobile/tool/verify_web_mobile_lan.mjs
```

Kết quả `blocked`, mã thoát **2** nghĩa là chưa đạt nghiệm thu, không phải test xanh. Nếu đăng nhập được sau khi SV04 sửa, công cụ chỉ báo preflight đạt; vẫn cần chạy đủ luồng bên dưới. Script không tự tạo PR, Issue hoặc gửi tin cho người khác.

## 4. Build và kiểm tra Android qua LAN

Mở AVD dự án `smart_cmms_sunday_api_30` với serial `emulator-5556` trước. Script từ chối serial khác và không xóa dữ liệu app.

```powershell
. ./mobile/tool/week7_lan_environment.ps1 -LanIp 192.168.1.111
Push-Location mobile
flutter build apk --debug --target-platform=android-x64 "--dart-define=API_BASE_URL=$env:MOBILE_API_BASE_URL"
Pop-Location
node mobile/tool/verify_android_lan_readiness.mjs
```

Kiểm tra này xác nhận cài đúng APK, đăng nhập mới, khôi phục phiên, tải danh sách công việc qua LAN và mở lại cache sau mất mạng. Không tự tạo phiếu, hủy phiếu hoặc duyệt kho. Mạng giả lập được bật lại trong khối kết thúc. Kết quả chỉ áp dụng cho giả lập, chưa phải điện thoại thật/iOS.

## 5. Chạy đủ luồng sau khi Web được sửa

1. Web Admin tạo phiếu thử có tiền tố `[SV05 LAN]`, chọn máy và giao đúng kỹ thuật viên. Ghi lại ID/mã phiếu.
2. Mobile cùng backend qua LAN nhận đúng phiếu, bắt đầu làm và gửi yêu cầu vật tư thử. Ghi ID phiếu vật tư, phụ tùng, số lượng và tồn trước khi duyệt.
3. Web tài khoản được phân quyền kho duyệt yêu cầu. Xác nhận một lần trừ kho, Mobile tải được vật tư đã cấp.
4. Mobile tải đủ chi tiết rồi tắt Wi-Fi/data **trên giả lập**, nhập nguyên nhân/cách xử lý và hoàn thành offline. Chụp PENDING/UUID; đóng/mở app, đối chiếu vẫn UUID và nội dung đó.
5. Bật mạng, đồng bộ. Mobile và Web cùng thấy COMPLETED, không có phiếu vật tư hoặc lần trừ kho trùng.
6. Web Admin nghiệm thu CLOSED. Mobile cập nhật chỉ đọc, đúng báo cáo/vật tư; tồn giữ nguyên sau nghiệm thu. Lưu ID, ảnh, timestamp và kết quả từng bước trong báo cáo.

Nếu cần gửi vật tư khi mất mạng, thử thêm biến thể: tạo yêu cầu offline → mở lại giữ UUID → có mạng gửi một lần → Web duyệt → tải vật tư → tiếp tục hoàn thành offline. Không dùng kết quả gọi API trực tiếp để đánh dấu các bước Web đã đạt.

Minh chứng máy đọc được, ảnh, database và APK nằm trong `mobile/build/verification/week7-20261219/` (đã bỏ qua Git). Chỉ đưa báo cáo/ảnh đã kiểm tra vào `mobile/docs/` khi bàn giao. Chưa chạy lệnh push; chờ hướng dẫn của bạn.

## Lưu riêng lượt kiểm tra mới

Các IP/lệnh phía trên ghi lại lượt ngày 19. [Kết quả mới ngày 20](docs/SV05_WEEK7_HANDOFF_2026-12-20.md) dùng IP `192.168.1.135`. Đổi `-LanIp` theo Wi-Fi hiện tại và đặt biến này trong terminal chạy công cụ để giữ nguyên minh chứng cũ:

```powershell
$env:MOBILE_LAN_RUN='week7-20261220'
```

Hai công cụ Web/Android sẽ ghi JSON, ảnh và snapshot vào `mobile/build/verification/<MOBILE_LAN_RUN>/`. Bỏ biến thì giữ thư mục mặc định ngày 19. Với Chrome, cũng đổi `--user-data-dir` sang profile thử riêng cho lượt mới; không dùng profile cá nhân.
