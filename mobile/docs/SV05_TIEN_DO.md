# SV05 — Tiến độ mobile tuần 1–7

**Cập nhật mới nhất:** Chốt mobile ngày 20/12/2026, nhánh local `docs/sv05-week7-handoff`. [Báo cáo bàn giao tuần 7](SV05_WEEK7_HANDOFF_2026-12-20.md).

## Tuần 7 — Chốt kiểm thử/bàn giao 20/12/2026

- Đã có phần ngày 17 (PR #75) và ngày 18 (PR #79) trên develop `f2cc0df`. Analyzer sạch, **304 test đạt**, 4 bộ live opt-in bỏ qua.
- APK debug 1.0.0+2 mới qua IP LAN `192.168.1.135:3001`: **4/4 nhóm Android API 30 đạt**, gồm đối chiếu APK, đăng nhập mới, khôi phục phiên/tải công việc và cache offline qua mở lại.
- Chrome thật vẫn bị HTTP 400 khi Web gửi `email` thay `username`. Luồng Web tạo/giao phiếu, duyệt kho và CLOSED chưa nghiệm thu; cần SV04 sửa rồi SV05 kiểm tra tiếp.
- PR #81 ngày 19 còn Open; workflow develop chưa có `mobile-checks`. Phần QA/CI/release của ngày 20 thuộc SV06/lead, không xác nhận thay bằng test mobile local.
- Minh chứng ngày 20 lưu riêng, giữ nguyên kết quả ngày 19; nhánh bàn giao ngày 20 chưa push. Điện thoại thật/iOS vẫn chưa kiểm thử.

**Mốc lịch sử bên dưới:** Thứ Bảy 12/12/2026, nhánh `docs/sv05-apk-demo` và các đợt trước.

## Tuần 6 — Thứ Bảy 12/12/2026

- Nhánh mới từ develop `bbba308`, đã gộp widget test Thứ Năm và báo cáo QA Thứ Sáu. Chỉ thay mobile, không sửa backend/API của SV03.
- App Android **Smart CMMS 1.0.0+2**. Đã build APK debug riêng cho giả lập (Flutter engine x64, API `10.0.2.2`) và điện thoại LAN (ARM/ARM64/x64, API `192.168.1.37` hiện tại). Cả hai qua kiểm tra chữ ký; commit nguồn và SHA-256 trong [báo cáo APK](SV05_APK_DEMO_2026-12-12.md).
- Bổ sung helper build hai bản, manifest URL/phiên bản/hash, lệnh build/cài và giải thích `API_BASE_URL` trong README. Không truyền credential vào APK, không đưa `.env`/APK/database lên Git.
- Analyzer không có vấn đề; **231 unit/widget test đạt**, 4 bộ live opt-in được bỏ qua. Backend build đạt. Kịch bản APK trên giả lập dùng API thật về QR offline/vật tư/Retry/Discard được chạy và ghi báo cáo riêng, không tính widget test là kiểm thử thiết bị.
- **7/7 nhóm native Android 11/API 30 đạt**, tiếp tục cùng APK/UUID sau khi chỉnh công cụ chọn nút/form và chờ lưu SQLite. Yêu cầu offline 6 phụ tùng giữ UUID sau khi đóng/mở app; đổi sequence 3 → 5 tạo CONFLICT thật; Retry bằng UUID mới SYNCED và một yêu cầu PENDING; Discard giữ receipt cũ và trạng thái máy chủ. Tồn kho 10, giữ đủ 7 UUID cũ, tổng 10 bản ghi. Báo cáo `build/verification/week6-android-report.json` (`passed`, `resumed: true`), ảnh `week6-*.png`.
- **Điện thoại Android thật chưa kiểm thử** do không có thiết bị kết nối; checklist và cách build/cài LAN đã sẵn sàng. iOS chưa có Mac/Xcode để build/kiểm thử. Phần nghiệm thu thiết bị thật của nhiệm vụ Thứ Bảy vẫn chờ xác nhận.

## Tuần 6 — Thứ Sáu 11/12/2026

- Nhánh `test/sv05-friday-qa`, báo cáo [SV05_QA_2026-12-11.md](SV05_QA_2026-12-11.md). Không có Issue mobile được giao trên GitHub hoặc qua kênh ngoài theo xác nhận của SV05.
- Đợt QA dùng develop trước khi PR widget Thứ Năm được gộp: **181 test đạt**, analyzer sạch, backend build đạt và **12 kịch bản Flutter HTTP/SQLite thật đạt**. Không có lỗi mobile được tái hiện để sửa; kết quả này là mốc riêng, không thay cho lượt APK Thứ Bảy.

## Tuần 6 — Thứ Năm 10/12/2026

- Tạo nhánh task mới từ develop `1510f33`, đã gộp bốn commit Thứ Tư. Chỉ thay đổi mobile, không cần bổ sung API cho nhiệm vụ kiểm thử widget hôm nay.
- **17 widget test lịch sử**: loading/rỗng, chi tiết sự kiện/phụ tùng, trường thiếu, nhãn offline/thời điểm lưu, xem thêm 23 sự kiện, refresh/chống bấm lặp, 503 giữ dữ liệu cũ, lỗi mạng/generic, 401/403/404 xóa nội dung cũ, bỏ màn hình khi đang tải, màn hình nhỏ/chữ lớn.
- **33 widget test CONFLICT**: đọc hàng đợi loading/lỗi/rỗng, thiếu cấu hình API, phân biệt 409 và thiếu kho, không bịa số tồn, UUID va chạm/lỗi validate, kết quả chưa rõ/chuỗi phụ thuộc, đúng tài khoản/UUID/phiếu, giữ lịch sử, xác nhận/hủy/bấm lặp, khóa nút khi đang xử lý, 503/401/403, thay đổi kết nối, callback sau dispose và chữ lớn.
- Giữ **8 smoke test cũ**, tách fixture đồng bộ dùng chung để ghi nhận chính xác user/UUID/workOrderId. Fixture Discard chỉ thay đổi các thao tác thuộc phiếu được chọn, giữ receipt/envelope/nội dung cũ để kiểm tra.
- Test mới tái hiện hai lỗi trên code cũ: Discard vẫn được bật khi `syncAvailable=false`; Retry/Discard/Sync nhận 401 sau khi màn hình đã đóng vẫn gọi callback hết phiên. Đã sửa hai điều kiện tại `sync_queue_page.dart`; các test tương ứng đều đạt sau sửa.
- Kết quả **58/58 widget test liên quan đạt** (50 mới), `flutter analyze` sạch; toàn bộ **231 unit/widget tests đạt**, 4 bộ live opt-in được bỏ qua trong lượt mặc định. Báo cáo máy đọc được: `build/verification/widget-tests-report.json`; log `dec10-widgets.log`, `dec10-analyze.log`, `dec10-tests-machine.log`.
- Lượt hôm nay chạy trong Flutter Test bằng repository giả lập; không chạy lại API thật, không thay dữ liệu database/backend, không build APK mới hoặc kiểm thử thiết bị native. Các kết quả thật ngày 08–09/12 bên dưới thuộc những lượt trước. Màn hình 360×740/chữ 150% là mô phỏng bố cục trong widget test.
- Đã cập nhật lệnh chạy trong hướng dẫn demo. Tiếp theo theo lịch lead: Thứ Sáu nhận/sửa Issue QA; Thứ Bảy APK và kiểm thử trên máy Android thật. iOS vẫn cần máy Mac để build/kiểm thử.

## Tuần 6 — Thứ Tư 09/12/2026

- Tạo nhánh mới từ develop `99e47f8`, đã gộp nhiệm vụ Thứ Ba (PR #53). Chỉ sửa mobile, dùng nguyên API/backend của nhóm.
- `sync_queue_page.dart`: thông báo lỗi/hướng xử lý, phụ tùng/số lượng, tồn khi chọn; nút Retry và Discard có xác nhận. Khóa thao tác khi offline/đang gửi; giữ lịch sử đã retry/discard để đối chiếu.
- Lỗi mạng/kết quả chưa rõ: Retry cùng UUID và envelope. Xung đột đã xác nhận: tải phiếu và vật tư mới, kiểm tra trạng thái/người nhận/bản nháp/vật tư rồi tạo một intent mới liên kết `retryOf`. Ghi cũ đã xử lý + bản mới + projection trong cùng transaction SQLite, không đổi schema 2.
- Kiểm tra đủ sáu loại thao tác, gồm chặn hoàn thành khi còn PENDING và ánh xạ hủy yêu cầu offline sang request ID thật. Không rebase một bước khi còn thao tác phụ thuộc; Discard cả chuỗi đã rõ kết quả rồi nhập lại. Không tạo intent mới từ UUID va chạm hoặc lỗi validate.
- Discard dùng dữ liệu server vừa đọc; giữ nguyên receipt/nội dung cũ và bản nháp đang có. Lỗi đọc/quyền không biến thành báo thành công; thao tác có kết quả chưa rõ chưa được discard.
- Backend kiểm tra tồn kho khi thủ kho duyệt, Sync REQUEST_MATERIALS vẫn chỉ tạo PENDING. Không gán nhầm 409 duyệt kho thành CONFLICT đồng bộ. Smoke test UI dùng mẫu `Part is inactive or stock is insufficient` để kiểm tra thông báo kho và số lượng.
- `flutter analyze` sạch; **181 unit/widget tests đạt**, bốn bộ live opt-in được bỏ qua trong lượt mặc định. Có thêm 15 test Retry/SQLite và 4 smoke test UI; bộ widget mở rộng Thứ Năm vẫn theo kế hoạch riêng.
- **4 kịch bản API thật đạt**: Retry CONFLICT bằng UUID/sequence mới, giữ receipt cũ; mất phản hồi sau commit + mở lại SQLite thì Retry đúng UUID và không tạo trùng; Discard giữ bản nháp/lịch sử; hai yêu cầu vật tư 6 đơn vị, tồn 10 → 4, lần duyệt sau trả 409 và tồn vẫn 4.
- Backend build đạt; kiểm tra lệnh demo đổi phiên bản bằng `change_conflict_demo.mjs` đạt trên phiếu SV05 riêng. Các fixture chỉ ghi `smart_cmms_mobile_dev` ở localhost. Báo cáo `build/verification/conflict-retry-live-report.json`, log `dec09-*`; `.env`, credential, fixture, report và APK không đưa vào Git.
- Hôm nay chưa build APK demo mới hoặc chạy UI Android native; các kết quả Android 300 ảnh bên dưới thuộc ngày 08/12. iOS/điện thoại thật còn chờ môi trường/thiết bị. Tiếp theo: Thứ Năm kiểm thử widget lịch sử và CONFLICT mở rộng.

## Tuần 6 — Thứ Ba 08/12/2026

- Tạo nhánh mới từ develop `85d9b9b`, xác nhận cả ba commit lịch sử Thứ Hai đã được lead gộp. Giữ đúng Git author `Thanhhuy2005` / email đã cấu hình cục bộ.
- Dùng nguyên backend/seed của nhóm; sao lưu database riêng `smart_cmms_mobile_dev` trước khi nạp `AST-001` đến `AST-300` bằng `seedAssets`. Giữ dữ liệu demo có sẵn và không chạy seed kho/1.000 Work Order. Tool dùng lại dữ liệu nếu đã đủ 300 máy.
- Backend build đạt. Fixture kiểm tra đăng nhập TECHNICIAN, `/auth/me`, chặn chưa xác thực, danh sách 13 trang không thiếu/trùng 300 mã và đủ 300 QR JSON/PNG khớp UUID/mã/tên trong database.
- Bộ Flutter API thật đạt **1 luồng/5 nhóm kiểm tra**: repository đăng nhập sai/đúng và khôi phục phiên; đủ 300 QR/thông số/tiếng Việt; tra cứu thủ công/đọc lặp/lịch sử ở 5 máy đại diện; 404 và QR lệch UUID; mở lại SQLite rồi đọc đủ 300 thiết bị offline với **0 HTTP**.
- Chưa phát hiện lỗi parse JSON với bộ 300 thiết bị hiện tại; giữ nguyên parser đang dùng. `flutter analyze` không có vấn đề; **162 unit/widget tests đạt**, ba bộ API thật opt-in bỏ qua trong lượt mặc định.
- **Android 11/API 30 đạt 300/300 ảnh QR**: `mobile_scanner` giải mã đúng toàn bộ PNG do backend sinh, giữ nguyên JSON/tiếng Việt, mã và UUID; Android báo `All tests passed`. Đây là kiểm thử giải mã ảnh, chưa kiểm thử lấy nét/ánh sáng của camera thật. Báo cáo `build/verification/qr-300-native-report.json`, APK kiểm thử SHA-256 `44200455c45249e79c1deab8503d1a694c5e015df390fcda532dae4d5f9f2448`.
- Script PowerShell đã xử lý thông báo stderr của Java/ADB theo exit code và tìm báo cáo trong cả `cache`/`code_cache`. Lượt này tiếp tục thu báo cáo từ `code_cache` sau khi cả 300 ảnh đã đạt; không chạy lại hoặc thay kết quả giải mã. Đã phục hồi APK demo khớp SHA-256 cũ `af86886b0af2c358f112390a11717fa76d61ccfd9441813aaa69a6dc58a0a9bc` và giữ dữ liệu app.
- Fixture/API report: `build/verification/qr-300-fixture.json`, `qr-300-live-report.json`; log ngày 08/12 có tiền tố `dec08-`. Các tệp phát sinh/credential/backup/APK không đưa vào Git.
- Nhiệm vụ kế tiếp là **Thứ Tư: CONFLICT Retry/Discard**; test widget mở rộng và APK trên máy Android thật theo lịch Thứ Năm/Thứ Bảy. iOS chưa có máy Mac để build/kiểm thử.

## Tuần 6 — Thứ Hai 07/12/2026

- Đối chiếu [kế hoạch tuần 6 của lead](../../docs/06_ke_hoach_task_tuan_6_theo_ngay.md). Nhánh task mới tạo từ develop `d5209d6`; cấu hình Git cục bộ đã đặt tên `Thanhhuy2005` và email đã dùng cho tài khoản GitHub.
- Màn hình sau quét QR/nhập mã gọi đúng `GET /api/v1/assets/:id/history`, hiển thị lịch sử đầy đủ thay cho danh sách tóm tắt 5 sự kiện. Mở từng sự kiện để xem người thực hiện, mô tả/nguyên nhân/cách xử lý, phiếu công việc, giờ sửa/dừng và phụ tùng đã thay; chỉ số tổng hợp đọc từ backend.
- Có trạng thái tải/rỗng/lỗi, thử lại và tải mới độc lập; lỗi lịch sử vẫn giữ thông tin thiết bị. Hiển thị 10 sự kiện mỗi lượt, nút Xem thêm cho danh sách dài; API hiện chưa phân trang server.
- SQLite lưu lịch sử theo tài khoản + API + UUID thiết bị và thời điểm tải. Chỉ dùng cache khi thiếu kết nối, không dùng bản tóm tắt làm lịch sử đầy đủ. Dữ liệu quyền/phiên hết hiệu lực được xóa; không lưu raw quan hệ user/work-order vào cache.
- Công cụ `mobile/tool/verify_asset_history_api.mjs` chỉ tạo 7 bản ghi có nhãn demo, có thể chạy lại, trên `smart_cmms_mobile_dev` ở localhost. Không đổi trạng thái máy hoặc tồn kho; không chạy seed bộ 300 thiết bị trong lượt này.
- Kiểm tra API thật ngày 07/12 đạt 5 nhóm: fixture riêng, quyền TECHNICIAN và timeline/metrics, danh sách đầy đủ lớn hơn preview, 401/400/404, QR JSON và đọc lặp. Dữ liệu thử hiện có 15 sự kiện, preview 5.
- `flutter analyze` không có vấn đề; **162 kiểm thử unit/widget đạt** (hai bộ API thật opt-in được bỏ qua trong lượt mặc định). Chạy riêng `asset_history_live_test.dart` với opt-in đạt **1 luồng tích hợp/5 kiểm tra**: QR/HTTP thật, cache chỉ lưu trường hiển thị, mở lại SQLite rồi đọc offline không gọi HTTP, tách tài khoản/môi trường, HTTP 401 xóa lịch sử cũ.
- Báo cáo mới tại `build/verification/dec07-*`, `asset-history-api-report.json`, `asset-history-live-report.json`; kết quả tuần 1–5 bên dưới thuộc các đợt trước.
- Các ngày tiếp theo còn theo kế hoạch: Thứ Ba QR 300 thiết bị; Thứ Tư Retry/Discard CONFLICT; Thứ Năm bổ sung bộ widget test lịch sử/CONFLICT; Thứ Bảy APK và Android thật. Ba smoke test QR/lịch sử trong task hôm nay dùng để xác minh chức năng vừa thêm.

## Tuần 4–5 — đã nối Sync API thật

- Đã lấy develop `847a63c`, gồm Sync API của SV03 tại `9c1581b`; chỉ sửa phần mobile, dùng nguyên backend của nhóm.
- Gửi `POST /api/v1/sync/batch` bằng JWT TECHNICIAN. Lưu nguyên request trước khi gửi; mọi lần thử lại dùng cùng UUID, payload, thời điểm và phiên bản, kể cả sau khi app đóng.
- Đọc/lưu `syncSequence` từ chi tiết công việc, dùng `expectedSequence` cho thao tác đầu và `dependsOn` cho các thao tác sau. Ánh xạ hủy vật tư offline bằng UUID thao tác tạo yêu cầu.
- Tự đồng bộ khi vào phiên, có mạng lại, trở lại app; kiểm tra lại mỗi 30 giây khi app mở. Lỗi tạm thời dùng backoff 15–300 giây; nút Đồng bộ ngay cho phép thử lại chủ động.
- Hàng đợi hiển thị PENDING/SYNCED/CONFLICT/FAILED và nội dung báo cáo. Xung đột chặn ghi tiếp; người dùng xác nhận lấy dữ liệu máy chủ, lưu lịch sử cũ để tham khảo. Thao tác chưa rõ kết quả phải gửi lại cùng UUID trước khi được xử lý xung đột.
- SQLite nâng schema 1 → 2 tại chỗ, giữ cache, bản nháp và UUID cũ. Các thao tác cũ thiếu phiên bản được báo cần kiểm tra, không tự đoán phiên bản để gửi.
- Đã sao lưu và nâng cấp database riêng bằng migration có sẵn của nhóm. Backend build thành công. Kết quả kiểm thử hiện tại và Android ghi ở các báo cáo `nov29-*`, `sync-live-report.json`, `sync-android-report.json` trong `build/verification/`.
- Xác minh ngày 29/11: `flutter analyze` không có vấn đề; **133 kiểm thử unit/widget đạt**, một bộ API thật được bỏ qua trong lượt mặc định và chạy riêng bằng opt-in; **6 kịch bản Flutter + SQLite + API thật đạt**, gồm đổi người phụ trách, xung đột phiên bản, vật tư và mất phản hồi sau khi server đã ghi.
- APK debug mới đã build thành công; file `build/app/outputs/flutter-apk/app-debug.apk`. iOS và điện thoại thật còn chờ thiết bị/môi trường phù hợp.
- **5 bước Android 11/API 30 đạt**: nâng cấp APK/SQLite có dữ liệu cũ → thao tác offline giữ UUID qua tắt/mở app → tự gửi khi có mạng và bấm lại không ghi trùng → nhận xung đột phiên bản → xác nhận lấy dữ liệu máy chủ, giữ lịch sử cũ. Báo cáo `sync-android-report.json` ghi `status: passed`, khớp SHA-256 APK mới, giữ đủ 5 UUID có sẵn và thêm 2 thao tác thử (tổng 7). Bước phục hồi được tiếp tục cùng APK/UUID sau khi sửa bộ chọn accessibility trong kịch bản; `resumedRecovery: true`. Ảnh: `sync-offline-restored-android.png`, `sync-success-android.png`, `sync-conflict-android.png`, `sync-reconciled-android.png`.

Các phần dưới ghi lại các đợt tuần 1–4 trước khi có Sync API.

## Đã hoàn thành

- Đã lấy develop `8957711` về nhánh SV05 ngày 28/11/2026. Luồng Work Order được tích hợp từ đợt tuần 3; lượt này chỉ cập nhật source của nhóm và tài liệu mobile.
- Flutter chia presentation/domain/data; đăng nhập TECHNICIAN, lưu token an toàn, khôi phục phiên và đăng xuất.
- Camera QR/nhập mã thủ công; tra cứu thông tin và lịch sử thiết bị bằng API thật.
- Work Order thật: danh sách/lọc 4 ưu tiên/phân trang, chi tiết, bắt đầu, tạm dừng có lý do, tiếp tục và nhận công việc Cần sửa lại.
- Yêu cầu vật tư: tìm/chọn/số lượng, gửi PENDING, xem trạng thái/chi tiết/lý do, hủy yêu cầu. Thủ kho/Admin duyệt ngoài app kỹ thuật viên; Flutter chỉ đọc vật tư đã cấp.
- Hoàn thành qua endpoint riêng: nguyên nhân, cách xử lý, ghi chú; giờ sửa do server tính. Không gửi lại vật tư hoặc trừ kho thêm lúc hoàn thành. Kết quả COMPLETED/CLOSED chỉ đọc.
- Giữ bản nháp khi chọn vật tư/tải lại; hỏi trước khi bỏ thay đổi, chống bấm lặp. Mất phản hồi khi tạo yêu cầu phải tải lại, kiểm tra danh sách và xác nhận bản nháp mới.
- Chặn hoàn thành nếu còn PENDING (kể cả trang sau) hoặc chưa đọc được trạng thái vật tư.
- Cập nhật hướng dẫn demo, tài liệu API thực tế và công cụ tạo fixture/duyệt vật tư thử.

## Kết quả kiểm tra tuần 3 (15/11/2026)

- `flutter analyze`: không có vấn đề; **81 Flutter tests đạt**.
- **45 backend tests có sẵn của SV03 đạt**, gồm PostgreSQL trong schema ngẫu nhiên riêng và kiểm tra khóa/rollback/phân quyền.
- **6 nhóm kiểm tra Work Order qua API thật đạt**: danh sách, bắt đầu/tạm dừng/tiếp tục, chặn PENDING, duyệt đúng quyền/chống xuất lặp, hoàn thành và vòng sửa lại/nghiệm thu.
- **4 kiểm tra API tài sản/QR thật đạt** sau cập nhật backend.
- Hai APK debug đã build thành công: bản API thật và bản mẫu trong bộ nhớ.
- **7 bước Android API thật đạt** trên AOSP Android 11/API 30: danh sách/lọc ưu tiên → bắt đầu → gửi PENDING không trừ kho → chặn hoàn thành khi chờ duyệt → cập nhật vật tư đã cấp và giữ báo cáo → hoàn thành, lưu báo cáo/vật tư không trừ kho lần nữa → đóng tiến trình và mở lại vẫn xem kết quả chỉ đọc.
- Báo cáo `build/verification/work-orders-android-report.json` có `mode: live-api`, `status: passed`, `liveWorkOrderIntegrationAccepted: true` và SHA-256 khớp APK đã cài. Lần kiểm tra này không có cảnh báo System UI; tồn phụ tùng thử từ 18 xuống 16 đúng một lần cấp 2 đơn vị. Ảnh minh chứng có tiền tố `work-order-live-` trong cùng thư mục.
- my-tasks và parts trả **200**. Kết quả 404 ngày 13/11 là của backend cũ, đã được thay bằng báo cáo mới.

## Tuần 4 — dữ liệu trên máy và hàng đợi

- SQLite lưu công việc, thiết bị/lịch sử đã tra cứu, kết quả tìm phụ tùng, trạng thái vật tư và bản nháp. Dữ liệu tách theo tài khoản và URL backend.
- Khi mất kết nối, đọc dữ liệu đã tải và hiển thị thời điểm cập nhật. Không tạo dữ liệu thay thế nếu chưa tải về; lỗi dữ liệu/quyền truy cập không bị coi là mất mạng.
- Khôi phục phiên offline chỉ từ hồ sơ đã xác thực, cùng token còn hạn và đúng tài khoản. Token/hồ sơ phiên nằm trong secure storage; đăng nhập lần đầu vẫn cần mạng.
- Bắt đầu/tạm dừng/tiếp tục, yêu cầu/hủy vật tư và ghi hoàn thành offline sinh UUID, lưu PENDING cùng trạng thái cục bộ trong một transaction. Thứ tự và liên kết thao tác được giữ khi đóng/mở app.
- Hoàn thành trên máy có nhãn Chờ đồng bộ, chưa coi là server chấp nhận. Yêu cầu vật tư chưa duyệt vẫn chặn hoàn thành; không trừ kho trên điện thoại.
- Tự lưu/khôi phục báo cáo và vật tư đang soạn; có lựa chọn giữ bản nháp hoặc bỏ thay đổi. Khóa gửi sau phản hồi POST chưa rõ được lưu cùng bản nháp; cache không thay cho xác nhận lại từ server.
- Màn hình Trạng thái đồng bộ hiển thị UUID, công việc, thời điểm và trạng thái từng thao tác. Có mạng lại vẫn giữ nguyên PENDING, chưa gửi tự động qua API ghi cũ.
- `flutter analyze` không có vấn đề; **117 kiểm thử mobile đạt** (gồm 36 ca mới cho SQLite thật, phiên offline, bản nháp và chặn gửi lặp). APK debug đã build thành công.
- Ngày 18/11/2026, **6 bước Android offline đạt** trên API 30: khớp APK/tài khoản/cache → mở lại khi mất mạng và giữ thao tác Bắt đầu → yêu cầu vật tư bằng dữ liệu đã tải, chặn hoàn thành → mở lại vẫn đủ ba ô báo cáo → kiểm tra UUID/hàng đợi SQLite → bật mạng lại, backend không bị cập nhật.
- Báo cáo `build/verification/offline-android-report.json` ghi `status: passed`, SHA-256 khớp APK đã cài; xác nhận 2 thao tác của công việc thử và giữ nguyên 2 thao tác đã chờ trước đó. Tồn kho 16 → 16; công việc trên backend vẫn ASSIGNED; chưa gọi Sync API. Ảnh: `offline-pending-android.png`, `offline-draft-restored-android.png`, `offline-queue-android.png`.
- Khi ghi yêu cầu offline, xóa phần vật tư đã gửi khỏi bản nháp trong cùng transaction với hàng đợi; giữ nguyên báo cáo. Khi gửi POST online, ghi cờ cần kiểm tra trước khi gọi API, chống tạo trùng nếu app tắt giữa chừng.
- Đã sửa lỗi mất focus khi dòng thông báo tự lưu xuất hiện; kiểm thử giữ focus và nhập tiếp sau ký tự đầu tiên đã đạt.

## Cập nhật source ngày 28/11/2026

- Đã lấy `develop` tại `8957711` về nhánh SV05 bằng fast-forward. Source mới có cập nhật SV02 về bảo mật/lịch sử tài sản, SV03 về lịch bảo dưỡng, SV04 về dashboard và SV06 về kiểm thử. Commit mobile tuần 4 `37245c8` đã được nhóm gộp vào develop.
- Đã đối chiếu API Work Order và quyền đọc của TECHNICIAN: các payload mobile đang dùng vẫn được hỗ trợ; các trường hủy/hoãn lịch PM mới là tùy chọn, không cần thêm vào thao tác bắt đầu/tạm dừng/hoàn thành của mobile.
- `flutter analyze` không có vấn đề; chạy lại đủ **117 kiểm thử mobile đạt** sau khi cập nhật source. Các kết quả Android/API thật ngày 15–18/11 ở trên là kết quả của đợt trước, chưa phải nghiệm thu với backend ngày 28/11.
- Đã cài thêm thư viện theo source mới và `npm run build:backend` thành công. Không sửa dependency manifest hoặc lockfile của nhóm; chưa khởi động backend mới để kiểm thử API trên database.
- Đã kiểm tra cả develop `8957711` và nhánh SV03 `b27e2af`: Sync vẫn chỉ có README, chưa có controller/service/DTO/module cho `POST /api/v1/sync/batch`. Theo phạm vi đã thống nhất, SV05 chỉ làm mobile và chờ API SV03; chưa thể chốt nghiệm thu đồng bộ thật tuần 4–5.
- Chưa áp dụng thêm migration hoặc chạy seed lên database trong lượt cập nhật này. Trước khi chạy backend mới với database cũ, cần sao lưu và áp dụng migration nhóm theo thứ tự: Work Order 13/11 (nếu thiếu) → lịch sử/schema 15/11 → PM 23/11 → chuẩn hóa enum/role 23/11. Không chạy lại các migration cũ sau bước chuẩn hóa.

## Database và giới hạn

- Ngày 29/11 đã có Sync API thật; giới hạn chờ API của đợt 28/11 đã được xử lý.
- Đã sao lưu `smart_cmms_mobile_dev` trước khi áp dụng 3 migration SV03: status history → material requests → completion. Backup/báo cáo nằm trong `mobile/build/verification/`, được Git bỏ qua.
- Các thử nghiệm ghi dữ liệu có nhãn SV05 vào database riêng; có giao dịch xuất kho thử qua API. Không chạy trên database dùng chung/sản xuất.
- App cần đang mở hoặc trở lại foreground để đồng bộ; chưa chạy dịch vụ nền khi Android/iOS đã tắt app. Đăng nhập lần đầu và làm mới phiên hết hạn cần mạng. Không giải quyết xung đột bằng cách ghi đè tự động.
- iOS mới có cấu hình, **chưa build/kiểm thử trên macOS**; chưa kiểm thử điện thoại thật.
- `.env`, mật khẩu/token, APK, ảnh, backup và báo cáo build không đưa vào Git.

**Kết luận tuần 3:** đã hoàn thành luồng mobile trực tuyến bằng API thật hiện có của SV03; chưa cần bổ sung endpoint cho các chức năng tuần 3 đã nêu. Lead có thể kiểm tra thay đổi mobile trên nhánh SV05 trước khi gộp vào develop.

Chạy lại theo [HUONG_DAN_DEMO.md](../HUONG_DAN_DEMO.md), xem [API hiện tại](work_order_api_contract.md) và [README.md](../README.md).
