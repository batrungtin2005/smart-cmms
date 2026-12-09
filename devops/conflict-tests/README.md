# Kiểm thử xung đột đồng bộ (SV06 – tuần 5–6)

Script `conflict-test.mjs` gọi API thật, gửi các thao tác **cùng lúc** (`Promise.all`) để tạo tình huống 2 người thao tác mâu thuẫn, rồi kiểm tra server xử lý an toàn.

| Mã | Tình huống | Kết quả mong đợi |
|---|---|---|
| CF-01 | Phụ tùng còn đúng 1 cái. 2 KTV offline cùng bắt đầu việc và xin 1 cái, có mạng lại thì đồng bộ cùng lúc; thủ kho và admin duyệt 2 yêu cầu cùng lúc | Cả 2 yêu cầu được ghi nhận (chưa trừ kho). Chỉ 1 lần duyệt thành công, lần kia nhận 409 "stock is insufficient", tồn kho = 0, yêu cầu thua vẫn PENDING |
| CF-02 | Cùng 1 yêu cầu vật tư bị 2 người duyệt cùng lúc | 1 lần 200, 1 lần 409; chỉ trừ kho 1 lần |
| CF-03 | App mất phản hồi và gửi lại nguyên lô đồng bộ | Server trả kết quả cũ (`replayed: true`), không tạo thêm yêu cầu, tồn kho không đổi |
| CF-04 | Dùng lại `operationUuid` với nội dung khác / của người khác | `CONFLICT` – `IDEMPOTENCY_KEY_REUSED` |
| CF-05 | Phiếu bị giao lại cho KTV2 trong lúc KTV1 offline, 2 người cùng bấm "Bắt đầu" | KTV2 `SYNCED`; KTV1 `CONFLICT` "Work Order is unavailable or reassigned" |
| CF-06 | 2 thao tác offline cùng dựa trên 1 `syncSequence` cũ | 1 `SYNCED`, 1 `CONFLICT`; lịch sử phiếu chỉ có 1 lần chuyển IN_PROGRESS |

## Cách chạy

Yêu cầu: Node ≥ 18, backend đang chạy, đã nạp tài khoản test (thêm `qa_tech2` và thủ kho `qa_kho`):

```bash
docker exec -i smart_cmms_postgres psql -U postgres -d smart_cmms_db < devops/postman/seed-test-users.sql
```

```bash
node devops/conflict-tests/conflict-test.mjs
```

Backend chạy cổng khác thì đặt `BASE_URL=http://localhost:3100/api/v1`. Đặt `REPORT_JSON=ket-qua.json` để xuất kết quả ra file JSON. Mã thoát: 0 = đạt hết, 1 = có kiểm tra trượt, 2 = lỗi khi chuẩn bị dữ liệu.

Mỗi lần chạy tạo dữ liệu riêng (mã có hậu tố thời gian), có thể chạy lặp nhiều lần trên cùng database.

## Kết quả 09/12/2026

Chạy trên `develop` (cd76110), database mới: **19/19 kiểm tra đạt**, lặp lại 6 lần đều đạt, không có phụ tùng nào tồn âm. Log đầy đủ: [`../test-plans/evidence/conflict-test-output.txt`](../test-plans/evidence/conflict-test-output.txt).
