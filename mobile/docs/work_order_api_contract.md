# SV05 — API Work Order đã tích hợp

Cập nhật 29/11/2026 theo develop `847a63c`, có Sync API SV03 từ `9c1581b`. API Work Order cũ vẫn giữ các trường bắt buộc đang dùng; mobile không sửa logic backend.

## Xác thực và dữ liệu trả về

Mọi yêu cầu có `Authorization: Bearer <token>`. Backend xác định kỹ thuật viên từ JWT; mobile không gửi `technicianId` để chọn người khác. Chỉ đọc/sửa công việc được giao.

Envelope chung:

```json
{"success":true,"statusCode":200,"data":{},"timestamp":"..."}
```

ApiClient gỡ envelope ngoài. Danh sách Work Order và yêu cầu vật tư trả `{items, meta}`. Danh mục phụ tùng vẫn trả `{success:true, data:[], meta}` bên trong. Trang từ 1, limit mobile 20; `meta` gồm page/limit/total/totalPages.

## API mobile sử dụng (prefix /api/v1)

| Thao tác | Endpoint / body |
| --- | --- |
| Việc được giao | GET `/work-orders/my-tasks?page=1&limit=20&priority=CRITICAL` |
| Chi tiết | GET `/work-orders/:id` |
| Bắt đầu / tiếp tục / sửa lại | PATCH `/work-orders/:id/status`, `{"status":"IN_PROGRESS"}` |
| Tạm dừng | PATCH `/work-orders/:id/status`, `{"status":"ON_HOLD","reason":"Chờ vật tư"}` |
| Danh mục phụ tùng | GET `/parts?page=1&limit=20&search=...` |
| Gửi yêu cầu vật tư | POST `/work-orders/:id/material-requests` |
| Danh sách yêu cầu | GET `/material-requests?workOrderId=<id>&page=1&limit=20`; có thể lọc status |
| Chi tiết yêu cầu | GET `/material-requests/:id` |
| Hủy yêu cầu đang chờ | PATCH `/material-requests/:id/cancel`, `{"reason":"Không còn cần"}` |
| Hoàn thành | PATCH `/work-orders/:id/complete` |

Không gửi `expectedStatus`: DTO backend không nhận và sẽ trả 400. Backend kiểm tra trạng thái dưới khóa giao dịch.

## Vật tư

```json
{"items":[{"partId":"UUID","quantity":2}],"notes":"Thay vòng bi"}
```

1–50 loại, không trùng, số lượng nguyên 1–1000000, ghi chú tối đa 1000 ký tự. Tồn hiển thị chỉ để tham khảo, không phải giữ chỗ; có thể yêu cầu khi kho đang thiếu. Backend kiểm tra tồn lại lúc duyệt.

Gửi khi IN_PROGRESS/ON_HOLD → PENDING, chưa trừ kho. WAREHOUSE_KEEPER/Admin duyệt qua `/material-requests/:id/approve` → APPROVED, xuất kho nguyên tử. Mobile kỹ thuật viên không gọi API duyệt. REJECTED/CANCELLED không trừ kho. APPROVED nghĩa là đã cấp vật tư, không cần nhập lại khi hoàn thành.

Danh sách yêu cầu chỉ trả tóm tắt; nút Xem vật tư yêu cầu gọi chi tiết để lấy items/part/quantity. Cần cộng các dòng vật tư cùng loại nếu backend cấp nhiều lần ở các đơn giá khác nhau; báo cáo hiện hiển thị từng dòng cấp.

## Hoàn thành và sửa lại

```json
{"rootCause":"Vòng bi mòn","solution":"Thay vòng bi và chạy thử","completionNotes":"Áp suất ổn định"}
```

Nguyên nhân bắt buộc 1–255 ký tự, cách xử lý bắt buộc 1–10000 ký tự; ghi chú tùy chọn tối đa 10000. Không gửi giờ sửa, vật tư, đơn giá, timestamp hoặc người thực hiện. Máy chủ tính actualRepairTimeHours từ lịch sử, loại khoảng tạm dừng/chờ nghiệm thu/chờ làm lại.

IN_PROGRESS → COMPLETED. Còn yêu cầu vật tư PENDING thì bị chặn. Quản lý nghiệm thu ACCEPT → CLOSED; REJECT → REWORK_REQUIRED. Mobile hiển thị Cần sửa lại, ghi chú nghiệm thu và nút Bắt đầu sửa lại. ON_HOLD có nút Tiếp tục làm. Không cung cấp thao tác nghiệm thu của quản lý trong app kỹ thuật viên.

## Lỗi và gửi trùng

- 401: kết thúc phiên trên máy.
- 403/404 công việc: ngừng hiển thị dữ liệu không còn quyền truy cập.
- 400/422: giữ báo cáo để sửa; không tự retry.
- 409 hoặc timeout/5xx khi ghi: chưa báo thành công; khóa gửi tiếp tới khi đọc lại trạng thái.
- POST vật tư chưa có idempotency key: nếu mất phản hồi, sau khi tải lại vẫn phải kiểm tra danh sách và xác nhận bắt đầu bản nháp mới. Không tự gửi lại bản nháp cũ.
- Không đọc được trạng thái vật tư: khóa hoàn thành. Nếu danh sách nhiều trang, mobile kiểm tra riêng tổng PENDING để không bỏ sót yêu cầu chờ ở trang sau.

## Database và kiểm thử

Database riêng `smart_cmms_mobile_dev` đã được sao lưu và nâng cấp ngày 29/11 bằng migration nhóm: Work Order → schema/lịch sử → PM → chuẩn hóa enum/role → Sync/Reports/Notifications 28/11. Công cụ `prepare_sync_backend.mjs` kiểm tra đúng database/localhost và giữ backup trước khi chạy; không phát lại migration cũ sau chuẩn hóa.

`verify_work_orders_api.mjs` kiểm tra API thật bằng dữ liệu SV05, tạo fixture cho Android. `verify_android_work_orders_live.mjs` kiểm tra APK mặc định, có thao tác Admin riêng để mô phỏng duyệt kho. Các kết quả nằm trong `mobile/build/verification/`, không chứa mật khẩu/token.

## Tuần 4–5: hợp đồng Sync API đã tích hợp

`POST /api/v1/sync/batch` nhận `{operations: [...]}`, từ 1 đến 50 thao tác, chỉ TECHNICIAN. Mobile gửi lần lượt một thao tác mỗi request để không gửi tiếp thao tác phụ thuộc khi bước trước còn lỗi tạm thời. HTTP 200 vẫn phải đọc kết quả từng thao tác.

Mỗi operation có `operationUuid`, `type`, `targetId` (UUID Work Order), `occurredAt` UTC, `payload` và `expectedSequence` hoặc `dependsOn`. `syncSequence` lấy từ GET chi tiết Work Order là phiên bản thật; `baseFetchedAt` chỉ là thời điểm tải và không dùng làm phiên bản.

- START_WORK_ORDER/RESUME_WORK_ORDER gửi payload `{}`; PAUSE_WORK_ORDER gửi `{reason}`; COMPLETE_WORK_ORDER gửi `{rootCause,solution,completionNotes}`.
- REQUEST_MATERIALS gửi `{items:[{partId,quantity}],notes}`. CANCEL_MATERIAL_REQUEST gửi `{requestId,reason}` hoặc `{requestOperationUuid,reason}` cho yêu cầu tạo offline. Metadata hiển thị/cache không đi vào DTO.
- Lưu nguyên request trước HTTP. Gửi lại cùng UUID/request để nhận receipt `replayed`; không đổi phiên bản hoặc tạo UUID mới khi mất phản hồi. Backend dùng `occurredAt` cho lịch sử/giờ sửa; giờ sai hoặc phiên bản cũ có thể bị từ chối.
- Kết quả `{results:[{operationUuid,status,retryable,...}]}`: SYNCED có `targetId`, `sequence`, `data`; CONFLICT/FAILED có `code`, `error`. Mobile xác minh receipt khớp UUID trước khi cập nhật SQLite.
- Lỗi mạng/5xx/kết quả chưa rõ giữ FAILED có thể thử lại. `TEMPORARY_FAILURE`/`DEPENDENCY_PENDING` thử lại cùng request. Lỗi cuối cùng chặn cả chuỗi của công việc đó; công việc độc lập vẫn được gửi. 401/403 của toàn request dừng gửi; HTTP_403 trong kết quả operation báo xung đột phân công.
- Sau khi chuỗi thành công, tải lại công việc và vật tư; thay cache/projection trong transaction. Xử lý xung đột bằng xác nhận lấy dữ liệu máy chủ, lưu nguyên lịch sử thao tác/báo cáo; không tự ghi đè máy chủ.
- POST online chưa rõ kết quả không tự chuyển thành thao tác hàng đợi mới. Bản nháp được đánh dấu cần kiểm tra trước khi gửi HTTP; đọc cache không mở khóa gửi tiếp. Yêu cầu offline được ghi cùng việc xóa vật tư đang soạn trong một transaction, tránh khôi phục lại bản nháp đã gửi khi app đóng giữa chừng.

iOS và điện thoại thật vẫn cần kiểm thử. Bản web và Work Order mẫu không dùng lớp lưu trữ Work Order SQLite này.

## Tuần 6 — Retry/Discard (09/12)

Backend lưu receipt terminal theo UUID; gửi lại UUID có CONFLICT vẫn nhận kết quả cũ. Nút Retry phân biệt:

- PENDING/FAILED retryable: gửi lại nguyên UUID, thời điểm, payload và phiên bản đã freeze; không rebase kết quả chưa rõ.
- Một CONFLICT đã xác nhận: đọc chi tiết/vật tư mới, kiểm tra lại nghiệp vụ, tạo UUID/occurredAt/expectedSequence mới. `retryOf` chỉ nằm trong metadata SQLite, không gửi vào DTO. Receipt và envelope của bản cũ giữ nguyên.
- Còn thao tác phụ thuộc/cùng phiếu: không Retry riêng một bước. Discard các thay đổi đã bị từ chối, tải dữ liệu máy chủ rồi nhập lại theo thứ tự. IDEMPOTENCY_KEY_REUSED/lỗi validate yêu cầu kiểm tra lại, không tự phát sinh intent mới.

Discard chỉ thực hiện khi có mạng và không còn kết quả chưa rõ; đọc lại server thành công mới bỏ projection và đánh dấu các thao tác của phiếu đã xử lý. Giữ lịch sử và bản nháp đang có; không gọi API hủy yêu cầu vật tư trên server.

Thiếu kho thực tế hiện phát sinh tại `/material-requests/:id/approve` (WAREHOUSE_KEEPER/Admin), không phải lúc TECHNICIAN gửi REQUEST_MATERIALS. UI hiển thị nguyên lý do kho khi receipt cung cấp và số lượng đã lưu; không coi toàn bộ HTTP_409 là thiếu kho hoặc bịa số tồn hiện tại. Live test kiểm tra đúng chỗ này, smoke test UI dùng receipt mẫu cho thông báo kho.
