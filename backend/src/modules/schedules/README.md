# Lịch bảo dưỡng PM — backend và bàn giao

Phụ trách: **SV03**. Cập nhật: **29/11/2026**. Module đã triển khai; giao diện Web/Mobile cần tích hợp API. Đây là README duy nhất được cập nhật cho đợt làm PM và phần còn lại SV03, gồm cả thay đổi ở các folder liên quan.

## 1. Nghiệp vụ đã triển khai

| Kiểu lịch | Điều kiện sinh phiếu | Kỳ tiếp theo khi nghiệm thu ACCEPT |
| --- | --- | --- |
| TIME_BASED | Đến `nextDueDate`, theo ngày Việt Nam | Ngày nghiệm thu thực tế + `intervalDays` |
| USAGE_BASED | Số giờ tích lũy mới nhất ≥ `nextDueHours` | Số giờ được xác nhận lúc nghiệm thu + `intervalHours` |
| CONDITION_BASED | Nhiệt độ hoặc độ rung mới nhất vượt ngưỡng `>` / `>=`, còn hiệu lực | Chờ số đo sau nghiệm thu, hết cooldown; nếu vẫn vượt ngưỡng được sinh phiếu mới |

- Một máy có thể dùng cả ba kiểu, nhiều lịch độc lập. Mỗi lịch chỉ theo một thông số; chưa tự gộp phiếu giữa các lịch.
- Chỉ thiết bị đang hoạt động, chưa DECOMMISSIONED và lịch đang bật mới sinh phiếu.
- Mỗi lịch chỉ có một phiếu chưa giải quyết: OPEN, ASSIGNED, IN_PROGRESS, ON_HOLD, COMPLETED, REWORK_REQUIRED đều chặn lượt mới.
- Phiếu tự sinh loại PREVENTIVE. Chọn TECHNICIAN đang hoạt động có ít phiếu chưa nghiệm thu nhất, tính cả phiếu ngoài PM. Hòa thì ưu tiên lâu chưa được tự giao, tiếp theo ID. Không có KTV phù hợp thì tạo OPEN để quản lý giao sau.
- Hệ thống dùng tài khoản `__pm_scheduler__` bị vô hiệu hóa đăng nhập, vai trò ADMIN, được migration tạo. Không giả JWT quản lý.
- KTV hoàn thành chưa đổi kỳ. REJECT giữ kỳ và chuyển REWORK_REQUIRED; chỉ ACCEPT/CLOSED cập nhật kỳ trong cùng transaction nghiệm thu.
- Chu kỳ giờ ví dụ: sinh ở 1501, nghiệm thu ở 1510, chu kỳ 1500 → hạn sau 3010. Không reset đồng hồ khi bảo dưỡng.
- Nhiệt độ: °C. Độ rung: vận tốc RMS, mm/s RMS. Mỗi máy/thông số có một vị trí đo chuẩn; không trộn vị trí, gia tốc hoặc biên độ rung. Ngưỡng phải lấy từ tài liệu thiết bị/quy trình doanh nghiệp.
- `maxReadingAgeMinutes`, `cooldownMinutes`, `measurementLocation` bắt buộc với lịch điều kiện; không đặt mặc định thay doanh nghiệp. Vị trí đo không được sửa sau cấu hình.
- Tắt lịch không hủy phiếu hiện có. Khi còn phiếu mở, không sửa cấu hình lịch. Không đổi máy/kiểu lịch; tạo lịch khác nếu cần.
- Vật tư giữ nguyên luồng yêu cầu → thủ kho duyệt/xuất → trừ kho. PM không tự trừ vật tư.

## 2. Nhập Excel và lịch sử số đo

Quản lý tải mẫu bằng API; một file chứa nhiều máy, nhiều thời điểm. Chỉ nhận `.xlsx`, một sheet `Readings`, đúng sáu tiêu đề:

| Mã thiết bị | Thời điểm đo | Tổng giờ vận hành (h) | Nhiệt độ (°C) | Độ rung (mm/s RMS) | Ghi chú |
| --- | --- | ---: | ---: | ---: | --- |
| MN-001 | 23/11/2026 08:00:00 | 1501 | 82 | 3.2 | Đo đầu ca |
| MN-002 | 23/11/2026 08:05:00 | | 72 | | Chỉ đo nhiệt |

Giá trị trên chỉ minh họa, không phải ngưỡng an toàn.

- Tối đa **5 MiB, 500 dòng dữ liệu**; đọc file có giới hạn kích thước giải nén. Không nhận macro, công thức, hyperlink hoặc liên kết ngoài.
- Thời điểm Excel: `dd/MM/yyyy HH:mm[:ss]` hoặc ô ngày Excel, hiểu theo UTC+7. API nhập lẻ dùng ISO có timezone. Không nhận thời gian tương lai.
- Ít nhất một số đo mỗi dòng. Ô trống khác 0; ô số phải chứa số thuần. Giờ tối đa hai chữ số thập phân, nhiệt/rung tối đa bốn.
- Giờ tích lũy và độ rung không âm. Giờ không được giảm theo thứ tự thời gian; kiểm tra cả dữ liệu trước/sau đã lưu. Chưa hỗ trợ thay/reset đồng hồ.
- **Preview** chỉ lưu bản xem trước, lỗi dòng/cột và checksum, chưa lưu số đo hay sinh phiếu. Có lỗi thì không confirm cả file. Preview hết hạn sau 24 giờ; tải lại để kiểm tra lại.
- **Confirm** kiểm tra lại trạng thái DB, lưu toàn bộ số đo trong một transaction rồi đánh giá PM sau commit. Confirm lặp không nhập lại. Cùng file/cùng người dùng tái sử dụng batch; file khác trùng máy + thông số + thời điểm bị báo lỗi.
- Số đo nhập muộn vẫn lưu nếu hợp lệ; không thay giá trị hiện tại mới hơn. PM xét số đo mới nhất, không sinh phiếu hồi tố cho từng dòng cũ.
- `status=CONFIRMED` nghĩa là số đo đã lưu; `evaluationStatus=PENDING/SUCCEEDED/FAILED` là kết quả xử lý PM riêng. SUCCEEDED không đồng nghĩa phải có phiếu mới. FAILED được cron thử lại.
- Đính chính giữ bản gốc, người sửa, lý do và `supersedesId`; lịch sử trả cả bản cũ và mới (`isCurrentVersion`). Không tự xóa phiếu đã sinh hoặc tính lại mốc đã nghiệm thu; trả `affectedWorkOrderIds` để quản lý đối soát.
- Lưu dữ liệu đã chuẩn hóa, tên file và checksum trong DB; chưa lưu bản nhị phân Excel gốc. Nguồn hiện dùng EXCEL/MANUAL/CORRECTION. IOT/SIMULATED mới được dành trong schema, chưa có endpoint tiếp nhận IoT.

## 3. API bàn giao

Prefix `/api/v1`, JWT. ADMIN/MAINTENANCE_MANAGER quản lý lịch và import. Quản lý xem/xác nhận batch của mình; ADMIN có thể xem/xác nhận mọi batch.

| Method / đường dẫn | Nội dung |
| --- | --- |
| POST /schedules | Tạo lịch |
| GET /schedules | Phân trang; lọc assetId, scheduleType, active=true/false |
| GET /schedules/due | Sắp đến hạn/đến hạn/quá hạn đủ điều kiện, không gồm lịch đang bị phiếu mở chặn |
| GET /schedules/:id | Cấu hình và evaluation, số đo mới nhất, blockingWorkOrderId |
| PATCH /schedules/:id | Gửi cấu hình đầy đủ và expectedRevision; không phải patch từng trường |
| PATCH /schedules/:id/activation | isActive và expectedRevision |
| GET /schedules/:id/work-orders | Lịch sử kỳ, snapshot lý do/số đo, phiếu liên quan |
| GET /reading-imports/template | Tải file mẫu .xlsx |
| POST /reading-imports/preview | multipart/form-data, trường file |
| POST /reading-imports/:id/confirm | Xác nhận batch, không cần gửi lại rows |
| GET /reading-imports | Lịch sử import phân trang |
| GET /reading-imports/:id | Dòng, lỗi, trạng thái và kết quả đánh giá PM |
| GET /assets/:id/readings | Lịch sử phân trang, lọc parameter |
| POST /readings | Nhập một số đo |
| POST /readings/:id/corrections | Đính chính với value, reason |

Phân trang `page=1`, `limit=20`, tối đa 100; danh sách trả `items`, `meta`. Response đi qua wrapper `data` chung của dự án. Lỗi import có `errors: [{row,column,message}]`. HTTP 400: dữ liệu không hợp lệ; 403: thiếu quyền; 409: dữ liệu đã thay đổi/xung đột, cần tải lại. Bật/tắt và sửa lịch dùng `expectedRevision` lấy từ GET gần nhất.

POST lịch theo ngày:

```json
{"assetId":"<UUID máy>","title":"Bảo dưỡng định kỳ","scheduleType":"TIME_BASED","intervalDays":30,"nextDueDate":"2026-12-01","advanceNoticeDays":3}
```

POST lịch theo giờ:

```json
{"assetId":"<UUID máy>","title":"Thay dầu","scheduleType":"USAGE_BASED","intervalHours":1500,"nextDueHours":1500}
```

POST lịch điều kiện (các giá trị chỉ minh họa, phải cấu hình theo máy):

```json
{"assetId":"<UUID máy>","title":"Kiểm tra nhiệt ổ trục","scheduleType":"CONDITION_BASED","conditionParameter":"TEMPERATURE","conditionThreshold":85,"conditionOperator":">","measurementLocation":"Ổ trục đầu truyền động","maxReadingAgeMinutes":60,"cooldownMinutes":10}
```

Không gửi các trường thuộc kiểu lịch khác. `priority` mặc định MEDIUM. `advanceNoticeDays` phục vụ cảnh báo lịch ngày, không tạo phiếu trước hạn; chưa có báo trước theo giờ.

Nhập lẻ:

```json
{"assetId":"<UUID máy>","parameter":"OPERATING_HOURS","value":1510,"measuredAt":"2026-11-23T09:30:00+07:00","notes":"Đọc đồng hồ sau khi hoàn thành"}
```

TECHNICIAN được xem số đo của máy có phiếu giao cho mình; chỉ nhập số đo khi còn phiếu được giao chưa CLOSED/CANCELLED, gồm COMPLETED chờ nghiệm thu. Không được thay ngưỡng/import/đính chính. Nhập lẻ trùng khóa và cùng giá trị là no-op.

### Nghiệm thu và hủy phiếu PM

- `PATCH /work-orders/:id/verify`: nghiệm thu lịch giờ phải thêm `meterReadingId` bên cạnh `decision: "ACCEPT"`, `verificationNotes`. Số đo phải là giờ vận hành của đúng máy, bản hiện hành, đo từ khi hoàn thành và **không quá 15 phút** trước nghiệm thu. Đây là giới hạn kỹ thuật hiện tại trong `pm-lifecycle.ts`; nhóm cần điều chỉnh nếu quy trình thực tế yêu cầu khác. Thiếu số đo thì từ chối, không tự lấy mốc lúc sinh phiếu.
- `PATCH /work-orders/:id/status`: hủy PM cần `status: "CANCELLED"`, `reason`, `scheduleAction`.
- `scheduleAction: "DEFER"`: gửi đúng một trường theo kiểu: `deferDate` ngày sau hôm nay; `deferHours` lớn hơn đồng hồ hiện tại; hoặc `deferUntil` thời điểm tương lai cho lịch điều kiện.
- `scheduleAction: "DISABLE"`: không gửi trường dời; tắt lịch cùng transaction hủy.
- Vẫn giữ điều kiện hủy của Work Order hiện có. Hủy không ghi nghiệm thu giả. Lần bật lại có thể sinh phiếu nếu lịch vẫn đến hạn.

## 4. Code và cơ chế đồng thời

| File/nhóm | Trách nhiệm |
| --- | --- |
| schedules.module.ts, schedules.controller.ts, schedules.service.ts, dto/ | Đăng ký entity, API lịch, quyền và validation |
| schedule-evaluator.ts | Hàm xác định đến hạn, ngày Việt Nam, độ mới số đo, cooldown |
| schedule-engine.service.ts | Tạo phiếu/giao KTV, snapshot kỳ, lỗi sinh phiếu |
| schedules.scheduler.ts | Cron mỗi phút, retry batch và quét lịch đang bật |
| excel-readings.ts, readings.controller.ts, readings.service.ts | Mẫu Excel, preview/confirm, nhập lẻ, lịch sử/đính chính |
| pm-lifecycle.ts | Nối nghiệm thu/hủy Work Order với cập nhật kỳ |
| entities/ | MaintenanceSchedule và bốn bảng bổ sung |
| *.spec.ts | Kiểm thử quy tắc, Excel, API PostgreSQL và đồng thời |

Các thay đổi ngoài folder: AppModule import SchedulesModule; WorkOrdersService thêm hàm tạo PM nội bộ, cập nhật kỳ khi nghiệm thu/hủy và điều phối khóa; DTO verify/status thêm trường PM; AssetsService chặn thay tổng giờ qua API update (dùng readings); HttpExceptionFilter giữ lỗi từng dòng; package thêm exceljs/fflate; SQL mới và migration; `backend/tsconfig.build.json` loại test khỏi build, giữ đầu ra `dist/main.js`. Không cập nhật README tại các folder đó theo yêu cầu.

- Các transaction PM và thao tác phân công/hoàn thành/nghiệm thu/đổi trạng thái WO dùng PostgreSQL advisory transaction lock chung trước khóa dòng. Ưu tiên tính đúng và thứ tự khóa; chưa tối ưu cho tải ghi lớn.
- Unique `(schedule_id, cycle)` cùng partial unique một WO chưa đóng/hủy trên mỗi lịch chống trùng bền vững. Tạo WO/lịch sử/trigger cùng transaction; lỗi rollback cả lượt.
- Cron mỗi phút, timezone Asia/Ho_Chi_Minh; `PM_CRON_ENABLED=false` chỉ tắt cron, không tắt đánh giá ngay sau nhập số đo. Nhiều instance vẫn chống sinh trùng bằng DB.
- Lỗi đánh giá lưu `lastError`/`lastEvaluatedAt`; nhập Excel đã commit được retry mà không nhập lại số đo.

## 5. Database và cách chạy

**Chưa áp dụng migration vào dữ liệu thật của bạn.** Kiểm thử dùng schema riêng rồi dọn.

- Database mới: chạy `backend/src/database/smart_cmms_db.sql`, đã chứa cấu trúc PM và tài khoản hệ thống.
- Database có dữ liệu: không chạy lại file khởi tạo. Backup, áp dụng các migration Work Order còn thiếu theo thứ tự: `20261113_work_order_status_history.sql`, `20261113_material_requests.sql`, `20261113_work_order_completion.sql`, sau đó `20261123_maintenance_schedules.sql` và `20261123_normalize_asset_enums_and_roles.sql`.
- Migration PM thêm cột vào maintenance_schedules và bốn bảng: reading_import_batches, asset_reading_submissions, asset_readings, schedule_triggers. Không xóa dữ liệu cũ. Đã thử chạy PM migration hai lần trong schema kiểm thử.
- Nếu lịch cũ đang có nhiều WO mở, unique index sẽ từ chối: cần đối soát trước. Phiếu PM cũ chưa có schedule_trigger cần đối soát/backfill riêng, không tự coi là kỳ mới. Lịch điều kiện cũ thiếu cấu hình tuổi số đo/vị trí/cooldown không tự hoạt động đầy đủ.
- Đặt **DB_SYNCHRONIZE=false** trong môi trường backend. AppModule hiện vẫn có mặc định true nếu không đặt biến này; không dựa vào synchronize để nâng cấp DB.
- Chạy migration qua Query Tool pgAdmin hoặc psql trên đúng database, kiểm tra COMMIT thành công trước khi khởi động backend.

Từ root repository, sau khi DB đã được cập nhật:

```powershell
npm ci
npm run build:backend
cd backend
node dist/main
```

**Đã đồng bộ enum và vai trò:** database cũ chạy thêm `20261123_normalize_asset_enums_and_roles.sql` sau migration PM. SQL/entity dùng `assets_status_enum`, `assets_criticality_enum`; các user MANAGER được chuyển sang MAINTENANCE_MANAGER trước khi xóa vai trò cũ. Đã đối chiếu database thật đạt 18 entity và kiểm tra backend/API thành công. Chi tiết tại README database.

## 6. Kiểm thử và giới hạn

Đã chạy build đạt. Bộ backend 8 suites/97 tests chạy đạt; sau đó bổ sung hai test schema PM và retry import, chạy lại suite PM đạt **13/13** (tổng code hiện có 99 tests). PostgreSQL tests opt-in:

```powershell
$env:RUN_POSTGRES_TESTS='1'
try { npm run test --workspace=backend -- --runInBand } finally { Remove-Item Env:RUN_POSTGRES_TESTS -ErrorAction SilentlyContinue }
```

Test đọc cấu hình DB hiện có, tạo schema tên ngẫu nhiên, không dùng public để lưu dữ liệu thử và dọn sau chạy. Cần tài khoản có quyền tạo schema. Log ERROR trong test rollback/retry là lỗi được cố ý gây ra để kiểm chứng giao dịch.

Đã kiểm chứng: RBAC/validation/revision; ngày nghiệm thu và REWORK; 1501→1510→3010; nhiệt độ sau nghiệm thu/cooldown; phân công đồng thời/chống trùng; fallback OPEN; hủy dời/tắt; Excel nhiều máy/ô trống/0/công thức/dòng lỗi; confirm đồng thời; dữ liệu đổi sau preview; đính chính; rollback sinh phiếu và retry sau import.

Chưa bao gồm: Web/Mobile UI, IoT thật, lưu file gốc, reset đồng hồ, gộp nhiều lịch vào một WO, phân công theo tay nghề/ca, push notification, thử tải lớn/nhiều tiến trình thực tế. `/schedules/due` hiện đánh giá tập lịch đã lọc trước phân trang, cần tối ưu khi số lịch lớn. Tests đồng thời dùng nhiều kết nối DB, chưa thay thế kiểm thử nhiều deployment của QA.

## 7. Thành viên khác cần làm tiếp

| Thành viên | Công việc tiếp theo | Đầu ra cần bàn giao |
| --- | --- | --- |
| SV01 — Core/Auth/Leader | Review quyền/tài khoản cron bị khóa; cập nhật ERD/SRS/BPMN; phối hợp thống nhất tên enum và migration cũ | Quyền, schema thống nhất; môi trường chạy synchronize=false |
| SV02 — Asset/Inventory/History | Chuẩn hóa mã máy và vị trí đo; cung cấp ngưỡng từ tài liệu máy; chuyển cập nhật giờ sang readings; thiết kế quy trình thay/reset đồng hồ nếu cần | Danh sách máy/ngưỡng/dữ liệu demo, quy tắc bộ đếm; không viết bộ sinh PM thứ hai |
| SV04 — Web | Form ba kiểu lịch, revision, bật/tắt, đến hạn, lịch sử; tải mẫu/upload/preview lỗi/confirm/lịch sử import; nhập/đính chính số đo; UI dời/tắt khi hủy và chọn meterReadingId khi nghiệm thu | UI gọi API thật; phân biệt số đo đã lưu và xử lý PM thất bại; không tính hạn/phân công ở client |
| SV05 — Mobile | Nhận/xử lý phiếu PM; hiển thị lịch/số đo liên quan theo quyền; nhập giờ sau hoàn thành cho nghiệm thu; giữ luồng vật tư và sửa lại | Tích hợp WO/readings, không cần import Excel trên mobile |
| SV06 — QA/DevOps | Chạy migration trên staging/backup; test ba kiểu end-to-end, retry/restart/nhiều instance; kiểm tra giới hạn file và tải; đưa PostgreSQL tests vào CI | Test report/Postman, demo và hướng dẫn triển khai |

SV03 bàn giao module/API/migration/test này; phối hợp sửa lỗi tích hợp và thống nhất giới hạn 15 phút khi nghiệp vụ thực tế cần đổi. MTTR/MTBF, Sync API và thông báo quá hạn đã được triển khai trong đợt bổ sung, chi tiết bàn giao ở các phần dưới.


## Phần còn lại SV03 — bàn giao 28/11/2026

Theo yêu cầu, tài liệu đợt này tập trung trong README schedules. Các README mô tả kế hoạch trước đây ở reports/sync không phải báo cáo tiến độ mới.

# Sync offline — SV03

Đã triển khai `SyncModule`, entity `SyncOperation`, `POST /api/v1/sync/batch`. JWT và TECHNICIAN bắt buộc. Prefix API `/api/v1`; response có wrapper `data` chung. Không cần seed demo để module chạy.

## Hợp đồng gửi cho SV05

`GET /work-orders/:id` trả `syncSequence` (số thứ tự lịch sử trạng thái mới nhất). Mobile phải lưu trường này cùng cache và snapshot khi bắt đầu chuỗi offline. `baseStatus`/`baseFetchedAt` hiện có trên Mobile không thay thế phiên bản này.

```json
{
  "operations": [
    {
      "operationUuid": "<UUID cố định của thao tác>",
      "targetId": "<UUID Work Order>",
      "type": "START_WORK_ORDER",
      "occurredAt": "2026-11-28T08:00:00+07:00",
      "expectedSequence": 2,
      "payload": {}
    },
    {
      "operationUuid": "<UUID thao tác hoàn thành>",
      "targetId": "<cùng UUID Work Order>",
      "type": "COMPLETE_WORK_ORDER",
      "occurredAt": "2026-11-28T10:00:00+07:00",
      "dependsOn": "<UUID thao tác bắt đầu>",
      "payload": { "rootCause": "PM", "solution": "Đã bảo dưỡng", "completionNotes": "Đã kiểm tra" }
    }
  ]
}
```

UUID trong ví dụ là placeholder, phải thay bằng UUID hợp lệ. Tối đa 50 operations. Thứ tự mảng là thứ tự xử lý. Dependency có thể nằm trước trong cùng batch hoặc đã SYNCED trong batch trước; phải cùng người dùng và Work Order. `dependsOn` lấy sequence từ kết quả trước, ưu tiên hơn `expectedSequence`. Thao tác đầu phải có expectedSequence từ server.

| type | payload |
| --- | --- |
| START_WORK_ORDER | `{}`; từ ASSIGNED hoặc REWORK_REQUIRED |
| RESUME_WORK_ORDER | `{}`; từ ON_HOLD |
| PAUSE_WORK_ORDER | `{ "reason": "..." }` |
| COMPLETE_WORK_ORDER | rootCause, solution, completionNotes tùy chọn; như API hoàn thành online |
| REQUEST_MATERIALS | `{ "items": [{ "partId": "UUID", "quantity": 1 }], "notes": "..." }` |
| CANCEL_MATERIAL_REQUEST | reason và một trong requestId (UUID server), requestOperationUuid (UUID operation REQUEST_MATERIALS đã SYNCED) |

`targetId` luôn là UUID Work Order, cả thao tác vật tư. Khi gửi payload từ hàng đợi Mobile hiện có, chỉ gửi các trường trong bảng; bỏ metadata cục bộ như workOrderCode, baseStatus, baseFetchedAt, localRequestId, fromStatus, localRequest. Chuyển dependsOn lên envelope. Dùng mapping requestOperationUuid → data.requestId để gắn yêu cầu vật tư đã tạo trên server. Hàng đợi cũ không có syncSequence cần đối soát trước, không gán phiên bản mới nhất rồi tự phát lại thao tác cũ.

KTV chỉ gửi yêu cầu/cancel yêu cầu của mình. Không có operation xuất kho/duyệt kho, nghiệm thu hoặc phân công. Xuất kho chỉ qua API duyệt của thủ kho, giữ kiểm tra tồn kho/transaction hiện có.

## Kết quả và retry

HTTP 200 chứa `data.results`, mỗi phần có operationUuid, status, retryable; thành công thêm targetId, sequence, data; replay thêm replayed=true. HTTP 200 không có nghĩa cả batch thành công. JWT/schema envelope sai trả 401/403/400 cho request.

- SYNCED: lưu kết quả và thay đổi nghiệp vụ cùng một transaction. UUID và payload gửi lại trả kết quả cũ; không đổi trạng thái/tạo yêu cầu lần hai.
- CONFLICT: stale sequence, đổi người phụ trách, trạng thái không cho phép, timestamp không đúng hoặc UUID tái sử dụng với nội dung/người dùng khác. Không tự ghi đè server. Hiển thị để người dùng đối soát; thay đổi ý định sau đối soát dùng UUID mới.
- FAILED + retryable=false: lỗi payload/nghiệp vụ. Sửa rồi tạo operation mới, không tái sử dụng UUID đã có receipt.
- FAILED + retryable=true + DEPENDENCY_PENDING: gửi dependency trước rồi retry cùng operation. Chưa có receipt.
- FAILED + retryable=true + TEMPORARY_FAILURE: lỗi DB/transaction. Retry cùng UUID và payload với backoff. Server rollback cả action và receipt.
- Preflight dependency sai/chưa đạt và UUID collision không ghi receipt mới. Không đánh dấu các kết quả đó đã đồng bộ.

Không dùng transaction bao toàn bộ batch: thao tác hợp lệ độc lập vẫn có thể thành công khi thao tác khác thất bại. Chain bị chặn nếu dependency thất bại. Batch gửi một phần thành công được gửi lại nguyên vẹn mà không tạo bản sao.

UUID unique ở DB + khóa advisory transaction dùng chung với Work Order/PM chống race nhiều instance. Savepoint rollback lỗi nghiệp vụ trước khi ghi receipt FAILED/CONFLICT. Service Work Order/vật tư tái sử dụng EntityManager của Sync, không mở transaction riêng hoặc commit ngoài receipt. Cache được invalidated sau batch.

## Thời gian offline

occurredAt là thời gian KTV khai báo, phải có timezone, không ở tương lai, không trước sự kiện trạng thái hiện tại/dependency. Bắt đầu/tạm dừng/hoàn thành dùng thời gian này để tính giờ sửa thực tế (trừ thời gian tạm dừng), không lấy thời điểm upload làm thời gian sửa. Receipt lưu client_created_at riêng với processed_at/created_at của server. Đây là dữ liệu người dùng khai báo, không chứng minh thiết bị thực sự làm việc ở thời điểm đó; quản lý nghiệm thu như luồng online.

## Kiểm thử và bàn giao

`sv03.integration.spec.ts`: HTTP/JWT/ownership, concurrent duplicate/replay, UUID collision, dependency, timestamp, rollback action khi insert receipt lỗi, pending request không trừ kho, stale/reassigned work. Tests dùng schema PostgreSQL riêng rồi dọn.

SV05: nối transport thực sự vào hàng đợi, giữ UUID qua restart/retry, lưu syncSequence, xử lý mapping requestId và CONFLICT, kiểm tra mất mạng rồi đồng bộ lại trên máy thật. SV06: kiểm thử nhiều backend/process, gián đoạn mạng khi server vừa commit, không cho client tự phát lại qua API ghi cũ. Module này chưa sửa UI Mobile và không gửi thông báo bên ngoài ứng dụng.


# Reports & KPI — SV03

Đã triển khai `ReportsModule`, chỉ ADMIN/MAINTENANCE_MANAGER, JWT. Prefix `/api/v1`, response được bọc trong `data`.

## API

- `GET /reports/dashboard`: trạng thái máy hiện tại, phân bố trạng thái/ưu tiên WO, top 5 máy hỏng và top 5 vật tư thực sự được xuất qua yêu cầu đã duyệt.
- `GET /reports/kpi/mttr-mtbf`: KPI từng máy có phân trang, tổng hợp toàn bộ tập máy đã lọc; không lấy trung bình của các tỷ số từng máy.
- Query: assetId hoặc locationId (đúng vị trí, chưa gồm vị trí con); from/to cùng có hoặc cùng bỏ. `from` bao gồm, `to` không bao gồm, định dạng YYYY-MM-DD, múi giờ Asia/Ho_Chi_Minh, tối đa 366 ngày. Ví dụ tháng 11: from=2026-11-01&to=2026-12-01. Bỏ ngày để xem lifetime.
- KPI page=1, limit=20, tối đa 100. Summary áp dụng toàn bộ tập đã lọc, không chỉ trang đang xem. Không có máy thì items=[], total=0.

## Quy tắc chỉ số

Dữ liệu từ `asset_maintenance_history.is_failure_counted=true`, được Work Order ghi khi nghiệm thu ACCEPT. Sửa lại chưa tạo thêm lần hỏng; PREVENTIVE/INSPECTION không tính vào mẫu số. Luồng History độc lập của SV02 vẫn là nguồn lịch sử nếu được ghi hợp lệ.

- MTTR = tổng actual_repair_time_hours / số lần hỏng đã ghi nhận. Thời gian sửa Work Order đã trừ ON_HOLD và chờ nghiệm thu khi sửa lại; khác downtime.
- MTBF = giờ vận hành đo được / số lần hỏng. Lifetime dùng operating_hours hiện tại. Báo cáo kỳ dùng chênh lệch hai số đọc OPERATING_HOURS đúng thời điểm đầu và cuối kỳ, bản is_current_version=true. Không dùng đồng hồ hiện tại cho mọi tháng hoặc tự nội suy.
- Nếu thiếu một trong hai số đọc biên kỳ, operatingHours/mtbfHours/availabilityPercentage=null, quality=MISSING_METER_BOUNDARIES. MTTR vẫn tính nếu có lịch sử sửa.
- Nếu không có lần hỏng: MTTR/MTBF/availability=null, quality=NO_FAILURES; không báo máy đã có một khoảng MTBF đo được. Nếu đủ dữ liệu và có lần hỏng: quality=CALCULATED.
- Availability = MTBF/(MTBF+MTTR)*100, là tỷ lệ suy từ chỉ số, không phải số đo uptime/OEE trực tiếp.
- Summary cộng tử số/mẫu số rồi chia; nếu một máy thiếu mốc giờ thì MTBF tổng=null và có missingMeterAssets. Không âm thầm bỏ máy thiếu dữ liệu.
- Kỳ chọn theo breakdown_time, fallback created_at cho lịch sử cũ thiếu ngày hỏng. Chỉ tính các ca đã ghi lịch sử đến thời điểm query. Nghiệm thu trễ có thể làm thay đổi báo cáo kỳ quá khứ.

Dashboard: biểu đồ máy là snapshot hiện tại; WO lọc theo created_at; hỏng theo breakdown_time; vật tư theo thời điểm duyệt resolved_at. Mỗi phản hồi có basis để client ghi chú. Vật tư seed chỉ ghi work_order_parts mà không có chứng từ xuất kho không được tính tiêu hao thật.

## Thống nhất với History và cache

`reliability.ts` dùng chung cho API Reports và hai API metrics của History. Khi nghiệm thu hoặc nhập/đính chính giờ vận hành, `refreshReliabilityCache` cập nhật lại KPI cache trên Asset. Các cột cache cũ là numeric NOT NULL nên lưu 0 khi chưa có lần hỏng; không dùng cache đó để hiển thị số 0 như MTBF đã đo. API metrics trả null + quality. SV04/SV05 cần hỗ trợ null (hiển thị “Chưa đủ dữ liệu”).

Không dùng bảng kpi_snapshots làm nguồn chính: schema snapshot cũ bắt buộc numeric không thể biểu diễn thiếu dữ liệu. Báo cáo hiện tính trực tiếp từ DB, có phân trang/index; tránh snapshot lỗi thời sau đính chính. Các mốc biên phải được đo thực tế; không nhập số giả chỉ để biểu đồ có giá trị.

## Bàn giao và kiểm thử

SV04: nối Dashboard/Reports vào API, hiển thị phạm vi ngày, đơn vị giờ và quality, phân biệt snapshot với dữ liệu kỳ; muốn biểu đồ nhiều tháng thì gọi theo từng khoảng tháng. SV02: dùng helper tính KPI chung khi thêm nguồn lịch sử khác. SV06: fixture 300 máy/1000 WO, so số tổng với SQL, kiểm tra tháng không hỏng/thiếu mốc/reset đồng hồ.

Test `reliability.spec.ts` và `sync/sv03.integration.spec.ts`: tỷ số tổng, chưa hỏng, thiếu đồng hồ, kỳ khác lifetime, PM bị loại, cache sau nhập giờ, RBAC, ngày sai, phân trang, dashboard 1000 WO/300 máy. Không có cam kết SLA từ một phép đo local; cần đo staging và nhiều người dùng.


# Thông báo quá hạn — SV03

`NotificationsModule` tạo inbox trong DB, không gửi email/push/SMS. Cron mỗi phút ở giây 15, timezone Asia/Ho_Chi_Minh. `NOTIFICATIONS_CRON_ENABLED=false` tắt cron này độc lập với PM_CRON_ENABLED.

- WORK_ORDER_OVERDUE: scheduled_end_date trước hôm nay, trạng thái chưa CLOSED/CANCELLED. COMPLETED chờ nghiệm thu vẫn chưa giải quyết xong.
- SCHEDULE_OVERDUE: lịch TIME_BASED đang bật, máy còn hoạt động/chưa DECOMMISSIONED, next_due_date trước hôm nay. Lịch giờ/tình trạng không suy ra “quá hạn theo ngày” khi không có deadline ngày.
- ADMIN/MAINTENANCE_MANAGER đang hoạt động nhận cả hai; KTV đang được giao phiếu nhận cảnh báo phiếu của mình. Tài khoản hệ thống bị khóa không nhận.
- Khóa duy nhất user_id + dedup_key chống tạo lại mỗi phút/nhiều instance. Khóa chứa deadline, và cycle với lịch PM. Khi không còn đủ điều kiện (đã giải quyết/tắt/đổi người nhận), resolved_at được ghi; lịch sử vẫn giữ. Đọc thông báo không đóng phiếu hay tắt lịch.

API JWT: `GET /api/v1/notifications?page=1&limit=20` (tối đa 100), trả items/unread/meta; `PATCH /api/v1/notifications/:id/read` đánh dấu đọc, gọi lặp được. Chỉ đọc/sửa thông báo của tài khoản JWT, không cho truyền userId người khác. Các trường items dùng tên SQL snake_case. unread chỉ đếm chưa đọc và chưa resolved.

Database cũ cần migration `20261128_sv03_sync_reports_notifications.sql`, có dedup_key, resolved_at và index. SQL khởi tạo mới đã gồm thay đổi.

SV04/SV05: làm biểu tượng inbox, badge unread, link ref_table/ref_id, hiển thị đã giải quyết. SV06: kiểm tra ngày Việt Nam, chạy nhiều instance, cron lặp, quyền đọc, đóng phiếu/tắt lịch. Chưa tích hợp UI/push ngoài app.


### Migration, code liên quan và CI

- Database cũ chạy `backend/src/database/migrations/20261128_sv03_sync_reports_notifications.sql` sau migration PM và chuẩn hóa enum. Chỉ thêm dedup_key/resolved_at và index; không nạp demo, không xóa dữ liệu. SQL khởi tạo đã cập nhật.
- AppModule đăng ký SyncModule, ReportsModule, NotificationsModule; mặc định DB_SYNCHRONIZE=false.
- Work Order trả syncSequence; các service nhận EntityManager nội bộ khi gọi từ Sync để action và receipt cùng transaction. Thời gian offline được Sync kiểm tra rồi truyền vào service, không mở trường này trên HTTP DTO online.
- History và Reports dùng chung reliability.ts; nhập/đính chính giờ và nghiệm thu cập nhật KPI cache cùng transaction. Hai API metrics History trả null + quality khi chưa có lần hỏng.
- CI backend thêm PostgreSQL 16 service và RUN_POSTGRES_TESTS=1; chạy integration tests riêng schema và verify-schema.cjs sau build. SV06 kiểm tra kết quả pipeline sau push; chưa chạy GitHub Actions trong lượt này.


Bổ sung thống nhất KPI: API inspect/history của Asset cũng dùng helper reliability; sự kiện History độc lập cập nhật cache cùng transaction khóa máy. Giá trị chưa đủ dữ liệu trả null, nên Mobile/Web cần xử lý null khi hiển thị.

### Kết quả kiểm tra ngày 29/11/2026

- Backend build thành công; toàn bộ 115 tests trong 10 suites đạt với RUN_POSTGRES_TESTS=1. Các log ERROR do test cố tình gây lỗi transaction/PM để xác nhận rollback là tình huống kiểm thử, không phải suite thất bại.
- Kiểm tra SQL/entity bằng verify-schema.cjs đạt cho 19 entities. Migration bổ sung đã áp dụng vào database local; không nạp demo và không thay đổi số lượng user/asset/Work Order hiện có.
- Khởi động bản build với database local, DB_SYNCHRONIZE=false: không còn lỗi metadata/kết nối. Swagger có đủ route mới, đăng nhập thành công; GET Work Orders, Schedules, Dashboard, KPI, Notifications trả 200. Truy cập thiếu JWT trả 401; ADMIN gọi Sync dành riêng KTV trả 403.
- Test tải local: Dashboard 1001 Work Orders khoảng 20 ms; KPI 315 assets khoảng 15 ms trong lần chạy này. Đây không phải kết quả tải đồng thời hoặc cam kết hiệu năng production.
- Backend tạm dùng để kiểm tra đã được dừng. Chưa commit/push và chưa chạy GitHub Actions từ remote. SV04/SV05 tiếp tục tích hợp giao diện và hàng đợi Mobile theo hợp đồng API bên trên; SV06 kiểm thử tích hợp, mất mạng trên thiết bị và nhiều backend instance.
