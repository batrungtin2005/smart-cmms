# KỊCH BẢN DEMO & NGHIỆM THU HỆ THỐNG SMART CMMS (DT05)

Tài liệu hướng dẫn khởi chạy môi trường sạch và trình tự kiểm chứng 7 tiêu chí nghiệm thu của đề tài.

---

## 1. Khởi chạy hệ thống từ dữ liệu sạch

### Cách nhanh: 1 lệnh

- Linux/macOS/Git Bash:
```bash
./devops/setup-demo.sh
```
- Windows PowerShell:
```powershell
powershell -ExecutionPolicy Bypass -File devops\setup-demo.ps1
```

Script tạo `.env`, chạy Docker, nạp schema, tạo tài khoản `admin`, seed 300 thiết bị và 1.000 Work Orders rồi kiểm tra số lượng. Sau đó chạy `npm run dev:backend` và làm tiếp từ bước 6.

### Làm thủ công

1. Tạo file môi trường (nếu chưa có), giữ `DB_SYNCHRONIZE=false`:
```bash
cp .env.example .env
# PowerShell: Copy-Item .env.example .env
```

2. Khởi chạy PostgreSQL, pgAdmin và Redis bằng Docker:
```bash
docker compose up -d
```

3. Cài đặt thư viện (nếu mới clone):
```bash
npm ci
```

4. Nạp schema chính thức vào database **trống**, rồi khởi động Backend để tạo tài khoản `admin`:
```bash
docker compose cp backend/src/database/smart_cmms_db.sql postgres:/tmp/schema.sql
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d smart_cmms_db -f /tmp/schema.sql
npm run dev:backend
```
Kiểm tra log xuất hiện `Swagger API Documentation is available at: http://localhost:3000/api/docs`.

> Không để TypeORM tự tạo bảng (`DB_SYNCHRONIZE=true`): sẽ thiếu bảng `notifications` và tài khoản hệ thống PM, lịch bảo dưỡng không tự sinh Work Order.

5. Seed dữ liệu 300 thiết bị, 60 phụ tùng và 1.000 Work Orders (chạy được trên mọi hệ điều hành):
```bash
npm run seed:zentech --workspace=backend
docker compose cp devops/seed/seed_1000_work_orders.sql postgres:/tmp/seed.sql
docker compose exec -T postgres psql -v ON_ERROR_STOP=1 -U postgres -d smart_cmms_db -f /tmp/seed.sql
```

6. Khởi động Frontend Web:
```bash
npm run dev:frontend
```
Truy cập Web Portal tại `http://localhost:5173`.

7. Chạy Mobile App Flutter (SV05):
```bash
cd mobile && flutter pub get && flutter run
```
*(Trên máy Android thật qua LAN, truyền `--dart-define=API_BASE_URL=http://<IP_MAY_TINH>:3000/api/v1`)*

---

## 2. Tài khoản đăng nhập kiểm thử

> Lưu ý: Ô đăng nhập hỗ trợ nhập cả **Username** hoặc **Email** (API nhận trường `username`).

| Vai trò | Username | Mật khẩu | Phạm vi sử dụng |
|---|---|---|---|
| **Admin** | `admin` *(hoặc `admin@smartcmms.com`)* | `Admin@123456` | Toàn quyền hệ thống Web (`Users`, `Assets`, `Parts`, `WorkOrders`, `Schedules`, `Reports`, duyệt vật tư) |
| **Quản lý bảo trì** | `quanly01` | `Test@123` | Điều phối Work Order, tạo lịch PM, nghiệm thu đóng phiếu, xem Dashboard MTTR/MTBF |
| **Thủ kho** | `qa_kho` *(nếu nạp `seed-test-users.sql`, hoặc tạo từ Admin)* | `Test@123` | Quản lý kho phụ tùng, duyệt/từ chối yêu cầu xuất vật tư (`material-requests`) |
| **Kỹ thuật viên** | `ktv01` | `Test@123` | Đăng nhập Mobile App, quét QR, nhận phiếu việc, yêu cầu vật tư và đồng bộ offline |

---

## 3. Trình tự kiểm chứng 7 tiêu chí nghiệm thu

1. **300 thiết bị & Mã QR:**
   - Đăng nhập Web bằng tài khoản `admin` $\to$ mở mục **Quản lý Tài sản** (`/assets`).
   - Kiểm tra tổng số `300` thiết bị, thử lọc theo cây vị trí phân xưởng, tìm mã `AST-001`, mở chi tiết xem lịch sử bảo trì và bấm **Mã QR** để hiển thị tem nhãn in.

2. **1.000 Work Orders:**
   - Mở mục **Work Orders** (`/work-orders`), kiểm tra danh sách phân trang `1.000` phiếu, lọc theo trạng thái (`OPEN`, `ASSIGNED`, `IN_PROGRESS`, `COMPLETED`, `CLOSED`).
   - Tạo mới 1 phiếu, gán cho `ktv01`, kiểm tra chuyển trạng thái hợp lệ theo quy trình.

3. **3 kiểu lịch bảo dưỡng phòng ngừa (PM):**
   - Mở mục **Lịch bảo dưỡng** (`/schedules`).
   - Kiểm tra 3 loại lịch: theo chu kỳ thời gian (`TIME_BASED`), theo số giờ vận hành (`USAGE_BASED`), và theo ngưỡng thông số (`CONDITION_BASED`).
   - Nhập chỉ số vận hành vượt ngưỡng (ví dụ nhiệt độ/độ rung hoặc giờ chạy máy) để kiểm tra hệ thống tự động sinh Work Order.

4. **Đồng bộ Offline / Online trên Mobile:**
   - Đăng nhập Mobile App bằng tài khoản `ktv01` khi đang có mạng để đồng bộ dữ liệu thiết bị và phiếu việc về bộ nhớ cục bộ.
   - Tắt Wi-Fi / 4G trên điện thoại $\to$ quét mã QR máy nén khí $\to$ ghi nhận thay phụ tùng và hoàn thành công việc $\to$ kiểm tra thao tác nằm trong hàng đợi `Sync Queue`.
   - Bật lại mạng $\to$ bấm đồng bộ (hoặc để tự đồng bộ) và kiểm tra phiếu việc trên Web cập nhật trạng thái `COMPLETED`.

5. **Xử lý xung đột tồn kho:**
   - Khi Mobile đang mất mạng, tạo thao tác xuất món phụ tùng chỉ còn tồn kho ít; đồng thời trên Web (`quanly01`) xuất hết số lượng tồn kho của phụ tùng đó.
   - Bật lại mạng trên Mobile $\to$ Backend từ chối trừ âm kho và trả về trạng thái `CONFLICT`; màn hình `Sync Queue` trên Mobile hiển thị rõ lý do xung đột kèm tùy chọn thử lại hoặc hủy thao tác.

6. **Đo lường MTTR & MTBF:**
   - Mở **Dashboard** (`/`) và **Báo cáo** (`/reports`) trên Web.
   - Đối chiếu chỉ số MTTR, MTBF, biểu đồ phân bổ tình trạng thiết bị và mức độ ưu tiên; xuất file báo cáo CSV từ trang Báo cáo.

7. **CI/CD & Kiểm thử tự động:**
   - Kiểm tra tab **Actions** trên GitHub cho thấy workflow `Smart CMMS CI Pipeline` chạy pass kiểm thử Backend (unit + PostgreSQL integration), build Backend/Frontend và kiểm tra tương thích schema.
   - Chạy kiểm thử cục bộ:
     - Backend: `npm --prefix backend test`
     - Frontend: `npm --prefix frontend test`
     - Mobile: `cd mobile && flutter test`
