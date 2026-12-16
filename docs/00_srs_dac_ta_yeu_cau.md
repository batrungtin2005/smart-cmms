# ĐẶC TẢ YÊU CẦU PHẦN MỀM (SRS - SOFTWARE REQUIREMENTS SPECIFICATION)
## HỆ THỐNG QUẢN LÝ VẬN HÀNH & BẢO TRÌ THIẾT BỊ THÔNG MINH (SMART CMMS)
* **Đề tài:** Hệ Thống Quản Lý Vận Hành & Bảo Trì Thiết Bị (Smart CMMS - DT05)
* **Doanh nghiệp ứng dụng:** Zentech Company
* **Đơn vị thực hiện:** Nhóm DT05
* **Chịu trách nhiệm kiến trúc & Leader:** SV01 – Ba Trung Tin
* **Phiên bản:** 1.0 (Tuần 1 - Mốc khởi tạo dự án)

---

## 1. GIỚI THIỆU & TỔNG QUAN HỆ THỐNG

### 1.1. Bối cảnh & Bài toán thực tế (Problem Statement)
Công ty Cổ phần Công nghệ & Chế tạo Zentech sở hữu hệ thống nhà máy với hơn 300 thiết bị máy móc công nghiệp nặng (máy nén khí, máy ép thủy lực, máy CNC, động cơ công suất lớn, trạm biến áp). Hiện nay, quy trình quản lý vận hành và bảo trì đang gặp phải các vấn đề nghiêm trọng:
1. **Thông tin phân mảnh, chậm trễ:** Khi xảy ra sự cố máy dừng (Downtime), công nhân vận hành báo hỏng qua điện thoại hoặc tin nhắn Zalo, dẫn đến thông tin thiếu chính xác, Quản lý chậm trễ trong việc phân công kỹ thuật viên.
2. **Thiếu hồ sơ bệnh án thiết bị:** Kỹ thuật viên hiện trường tiếp cận máy nhưng không nắm được lịch sử sửa chữa, các lỗi thường gặp trong quá khứ hay phụ tùng từng thay thế, làm kéo dài thời gian chẩn đoán sự cố.
3. **Thất thoát kho phụ tùng:** Chưa có cơ chế khóa liên kết giữa phiếu sửa chữa và xuất kho phụ tùng, dẫn đến tình trạng kho bị lệch số liệu thực tế, âm tồn kho hoặc thiếu linh kiện thay thế khẩn cấp.
4. **Môi trường làm việc hạn chế sóng (Dead-zone):** Nhiều máy móc đặt tại tầng hầm, phòng kín hoặc khu vực cách âm không có sóng WiFi hoặc 4G/5G. Các phần mềm nền web truyền thống bị tê liệt hoàn toàn khi mất mạng.

### 1.2. Mục tiêu của dự án Smart CMMS
Xây dựng một hệ thống phần mềm CMMS thông minh, hiện đại, đa nền tảng nhằm:
* **Số hóa 100% tài sản:** Quản lý cây phân xưởng và định danh 300 thiết bị bằng **mã QR độc nhất**.
* **Chuẩn hóa quy trình xử lý sự cố:** Điều phối Work Order qua luồng trạng thái nghiêm ngặt (State Machine 6 bước).
* **Chủ động phòng ngừa hỏng hóc:** Triển khai **3 kiểu lập lịch bảo dưỡng (PM)** giúp giảm thiểu sự cố bất ngờ.
* **Hoạt động không gián đoạn (Offline-First):** Hỗ trợ ứng dụng di động cho Kỹ thuật viên làm việc bình thường khi mất kết nối mạng và tự động đồng bộ khi có sóng trở lại mà không gây xung đột dữ liệu.
* **Tự động đo lường hiệu suất:** Tự động tính toán và hiển thị trực quan 2 chỉ số cốt lõi của ngành bảo trì công nghiệp: **MTTR (Mean Time To Repair)** và **MTBF (Mean Time Between Failures)**.

### 1.3. Phạm vi hệ thống (System Scope)
Hệ thống bao gồm 3 phân hệ liên kết chặt chẽ:
1. **Phân hệ Web Quản trị (Web Portal - React + TypeScript):** Dành cho Ban Quản lý và Quản trị viên điều hành nhà máy trên máy tính bàn/laptop.
2. **Phân hệ Ứng dụng Di động (Mobile App - Flutter):** Dành riêng cho Kỹ thuật viên hiện trường thao tác nhanh trên điện thoại thông minh (hỗ trợ quét mã QR, làm việc Offline).
3. **Phân hệ Máy chủ Trung tâm (Backend REST API - NestJS + PostgreSQL):** Tiếp nhận, xử lý nghiệp vụ, đảm bảo an toàn giao dịch kho (ACID Transactions) và phân quyền bảo mật (RBAC).

---

## 2. CÁC TÁC NHÂN THAM GIA HỆ THỐNG (ACTORS & ROLES)

Hệ thống phân định ranh giới trách nhiệm rõ ràng thông qua 4 tác nhân chính:

| Tác nhân (Actor) | Nền tảng sử dụng | Trách nhiệm và quyền hạn chính |
|---|---|---|
| **1. Quản trị viên (Admin)** | Web Portal | - Quản lý tài khoản toàn bộ nhân sự (CRUD Users), kích hoạt/khóa tài khoản.<br>- Phân bổ vai trò (Roles) trong nhà máy.<br>- Quản lý cấu trúc cây vị trí/phân xưởng (Locations). |
| **2. Quản lý Bảo trì (Maintenance Manager)** | Web Portal | - Quản lý hồ sơ 300 thiết bị (Assets) và sinh/in mã QR.<br>- Tiếp nhận báo hỏng, khởi tạo và phân công phiếu công việc (Work Order) cho kỹ thuật viên phù hợp.<br>- Thiết lập cấu hình 3 kiểu lịch bảo dưỡng định kỳ.<br>- Theo dõi danh mục phụ tùng, định mức tồn kho tối thiểu.<br>- Nghiệm thu kết quả sửa chữa và đóng phiếu (Close Work Order).<br>- Theo dõi Dashboard KPI: MTTR, MTBF, tỷ lệ hoàn thành công việc. |
| **3. Kỹ thuật viên (Technician)** | Mobile App | - Đăng nhập tài khoản cá nhân trên ứng dụng di động.<br>- Quét mã QR dán trên máy để truy xuất hồ sơ lý lịch thiết bị.<br>- Nhận thông báo phiếu việc được giao, bấm "Bắt đầu sửa" (`IN_PROGRESS`).<br>- Ghi nhận vật tư phụ tùng thay thế và báo cáo hoàn thành (`COMPLETED`).<br>- Thao tác ngoại tuyến mượt mà khi mất sóng 4G/WiFi; dữ liệu tự động gửi lên server khi có mạng lại. |
| **4. Thủ kho (Warehouse Keeper)** | Web Portal | - Quản lý danh mục phụ tùng, định mức BOM và lịch sử xuất/nhập kho.<br>- Kiểm tra và duyệt hoặc từ chối các yêu cầu xuất vật tư (`material-requests`) từ Kỹ thuật viên.<br>- Đảm bảo tồn kho thực tế chính xác, không âm kho. |

---

## 3. DANH SÁCH YÊU CẦU CHỨC NĂNG (FUNCTIONAL REQUIREMENTS - FR)

Hệ thống được chia thành 7 nhóm yêu cầu chức năng cốt lõi:

```
[FR-01: Xác thực & Phân quyền]   --> [FR-02: Quản lý Vị trí & 300 Thiết bị]
               |                                     |
               v                                     v
[FR-03: Luồng xử lý Work Order] <--- [FR-04: Lập lịch 3 kiểu bảo dưỡng PM]
               |
               v
[FR-05: Quản lý Kho & Phụ tùng]  --> [FR-06: Cơ chế Đồng bộ Offline-First]
               |
               v
[FR-07: Báo cáo & Chỉ số MTTR/MTBF]
```

### FR-01: Xác thực & Quản trị người dùng (Authentication & RBAC)
* **FR-01.1:** Cho phép người dùng đăng nhập hệ thống bằng `username`/`email` và mật khẩu. Mật khẩu bắt buộc được mã hóa một chiều bằng giải thuật `bcrypt`.
* **FR-01.2:** Hệ thống cấp phát mã thông báo JSON Web Token (JWT) có thời hạn sử dụng để bảo vệ toàn bộ API riêng tư.
* **FR-01.3:** Kiểm soát truy cập dựa trên vai trò (Role-Based Access Control - RBAC). Người dùng chỉ được phép gọi API và mở các màn hình phù hợp với vai trò được cấp (`ADMIN`, `MAINTENANCE_MANAGER`, `TECHNICIAN`, `WAREHOUSE_KEEPER`).
* **FR-01.4:** API xem thông tin cá nhân hiện tại (`GET /api/v1/auth/me`).

### FR-02: Quản lý Vị trí & Thiết bị (Locations & Assets)
* **FR-02.1:** Quản lý cây phân cấp vị trí nhà máy (Ví dụ: Nhà máy Zentech $\to$ Xưởng Ép nhựa $\to$ Dây chuyền 1).
* **FR-02.2:** Quản lý thông tin 300 thiết bị: Mã tài sản (AST-xxx), tên máy, model, số serial, hãng sản xuất, ngày đưa vào vận hành, số giờ chạy tích lũy, trạng thái hiện tại (`OPERATIONAL`, `DOWN`, `MAINTENANCE`, `DECOMMISSIONED`).
* **FR-02.3:** Tự động sinh chuỗi mã QR độc nhất cho từng thiết bị và cho phép in mã QR ra nhãn dán công nghiệp.
* **FR-02.4:** Cho phép tìm kiếm, lọc thiết bị theo phân xưởng, chủng loại máy và phân trang mượt mà (chỉ tiêu hiển thị 300 máy không bị giật lag).

### FR-03: Quản lý Phiếu công việc (Work Order Management & State Machine)
* **FR-03.1:** Khởi tạo phiếu công việc mới:
  - Phiếu đột xuất (Corrective): Khi phát sinh sự cố khẩn cấp.
  - Phiếu phòng ngừa (Preventive): Tự động sinh ra từ Lịch bảo dưỡng.
* **FR-03.2:** Tuân thủ nghiêm ngặt cỗ máy trạng thái (State Machine) 6 bước:
  $$\text{OPEN} \longrightarrow \text{ASSIGNED} \longrightarrow \text{IN\_PROGRESS} \longrightarrow \text{COMPLETED} \longrightarrow \text{CLOSED}$$
  *(Hỗ trợ trạng thái `ON_HOLD` khi chờ phụ tùng và `CANCELLED` khi hủy kèm lý do)*.
* **FR-03.3:** Khóa nghiệp vụ: Người dùng không thể nhảy cóc trạng thái bừa bãi. Khi chuyển sang `COMPLETED`, bắt buộc phải có thời gian bắt đầu, thời gian kết thúc, ghi chú kỹ thuật và phụ tùng sử dụng.

### FR-04: Lập lịch Bảo dưỡng Định kỳ (Preventive Maintenance - 3 Kiểu Lịch)
* **FR-04.1 (Kiểu 1 - Theo thời gian / Time-based):** Tự động sinh phiếu việc lặp lại theo chu kỳ ngày (Ví dụ: Tra dầu định kỳ mỗi 30 ngày, thay lọc gió mỗi 90 ngày).
* **FR-04.2 (Kiểu 2 - Theo mức sử dụng / Usage-based):** Tự động sinh phiếu việc khi máy đạt mốc số giờ chạy tích lũy (Ví dụ: Đại tu cụm nén sau mỗi 1.000 giờ chạy máy).
* **FR-04.3 (Kiểu 3 - Theo tình trạng cảnh báo / Condition-based):** Tự động sinh phiếu việc khẩn cấp khi nhận tín hiệu thông số kỹ thuật vượt ngưỡng an toàn (Ví dụ: Nhiệt độ ổ bi vượt 85°C hoặc độ rung vượt 5mm/s).

### FR-05: Quản lý Kho & Phụ tùng (Parts & Inventory Management)
* **FR-05.1:** Quản lý danh mục linh kiện phụ tùng: Mã phụ tùng, tên linh kiện, vị trí ngăn kệ kho (Bin location), đơn giá và số lượng tồn kho thực tế (`quantity_on_hand`).
* **FR-05.2:** Cảnh báo tồn kho tối thiểu: Hệ thống tự động gắn cờ cảnh báo khi số lượng phụ tùng chạm hoặc dưới ngưỡng an toàn (`minimum_stock`).
* **FR-05.3:** Đảm bảo an toàn giao dịch kho (ACID): Khi kỹ thuật viên hoàn thành Work Order có sử dụng phụ tùng, hệ thống lập tức trừ kho và ghi bản ghi vào `part_transactions`. Tuyệt đối không cho phép tồn kho bị âm kể cả khi nhiều người cùng thao tác.

### FR-06: Cơ chế Đồng bộ Ngoại tuyến cho Mobile (Offline-First Sync Engine)
* **FR-06.1:** Lưu trữ cục bộ (Local Storage): Ứng dụng di động lưu trữ dữ liệu cần thiết (phiếu việc được giao, danh mục thiết bị) trong SQLite cục bộ.
* **FR-06.2:** Hàng đợi đồng bộ (Sync Queue): Khi mất kết nối Internet, mọi thao tác sửa chữa của kỹ thuật viên được cấp mã UUID `client_operation_uuid` và lưu vào hàng đợi `PENDING`.
* **FR-06.3:** Khả năng chống trùng lặp (Idempotency): Khi có mạng trở lại, điện thoại gửi gói dữ liệu lên server. Server kiểm tra mã UUID để đảm bảo không thực thi một hành động 2 lần (ví dụ: không trừ kho 2 lần nếu mạng chập chờn).
* **FR-06.4:** Phát hiện và cảnh báo xung đột (Conflict Handling): Nếu phụ tùng trong kho đã bị xuất hết trong thời gian điện thoại mất mạng, hệ thống trả về mã `CONFLICT` kèm thông báo rõ ràng cho kỹ thuật viên.

### FR-07: Báo cáo & Đo lường Hiệu suất (Analytics & MTTR/MTBF Dashboard)
* **FR-07.1:** Đo lường chỉ số thời gian sửa chữa trung bình (MTTR):
  $$\text{MTTR} = \frac{\sum \text{Thời gian sửa chữa thực tế}}{\text{Tổng số lần hoàn thành Work Order (Corrective)}}$$
* **FR-07.2:** Đo lường chỉ số độ tin cậy giữa các lần hỏng (MTBF):
  $$\text{MTBF} = \frac{\text{Tổng thời gian vận hành ổn định}}{\text{Tổng số lần phát sinh sự cố}}$$
* **FR-07.3:** Biểu đồ trực quan: Thể hiện xu hướng hỏng hóc theo tháng, top 5 thiết bị hay hỏng nhất nhà xưởng, và chi phí phụ tùng tiêu hao.

---

## 4. CÁC YÊU CẦU PHI CHỨC NĂNG (NON-FUNCTIONAL REQUIREMENTS - NFR)

1. **Hiệu năng & Tải dữ liệu (Performance):**
   * Hệ thống vận hành mượt mà với cơ sở dữ liệu mẫu chứa **ít nhất 300 thiết bị** và **1.000 phiếu Work Orders**.
   * Thời gian phản hồi của các API truy vấn thông thường đạt dưới **500ms**.
2. **Bảo mật (Security):**
   * Mật khẩu người dùng không bao giờ lưu dưới dạng văn bản rõ (plaintext).
   * Mọi API (ngoại trừ API đăng nhập) bắt buộc phải có JWT Token hợp lệ trong Header `Authorization: Bearer <token>`.
3. **Tính sẵn sàng & Trải nghiệm (Availability & UX):**
   * Ứng dụng di động không bị đơ/treo ứng dụng (crash/freeze) khi chuyển đổi qua lại giữa trạng thái Có mạng và Mất mạng.
   * Giao diện Web thiết kế hiện đại, responsive, hỗ trợ thao tác chuột và phím thuận tiện.

---

## 5. BẢNG TIÊU CHÍ NGHIỆM THU ĐỒ ÁN (ACCEPTANCE CRITERIA)

| STT | Hạng mục nghiệm thu | Chỉ tiêu cần chứng minh trước Hội đồng phản biện | Người phụ trách chính |
|:---:|---|---|---|
| **1** | **300 Thiết bị** | Hệ thống hiển thị đầy đủ 300 thiết bị với phân trang, tìm kiếm mã `AST-xxx` tức thì và in được mã QR. | SV02, SV04 |
| **2** | **1.000 Work Orders** | Database chứa đủ 1.000 phiếu trong 6 tháng; lọc theo trạng thái và vẽ biểu đồ mượt mà không bị timeout. | SV03, SV04, SV06 |
| **3** | **3 Kiểu Lịch PM** | Demo kích hoạt thành công: (1) Theo số ngày, (2) Theo số giờ chạy máy, (3) Khi cảm biến vượt ngưỡng. | SV03, SV04 |
| **4** | **Đồng bộ Offline** | Bật chế độ máy bay $\to$ Kỹ thuật viên thao tác sửa chữa $\to$ Bật lại mạng $\to$ Server nhận và cập nhật chuẩn xác. | SV05, SV03 |
| **5** | **Xử lý xung đột** | Mô phỏng 2 kỹ thuật viên cùng thao tác với món phụ tùng cuối cùng $\to$ Server từ chối người thứ hai an toàn. | SV03, SV05, SV06 |
| **6** | **Chỉ số MTTR & MTBF** | Giải thích công thức tính toán và số liệu biểu đồ khớp 100% với dữ liệu sửa chữa thực tế trong DB. | SV03, SV04, SV01 |
| **7** | **Tự động hóa CI/CD** | Đẩy code lên GitHub $\to$ GitHub Actions tự động kiểm tra cú pháp và build không có lỗi. | SV06, SV01 |
