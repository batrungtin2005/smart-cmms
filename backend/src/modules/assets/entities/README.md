# Entity thiết bị

## Thay đổi ngày 07/11/2026

Tên enum PostgreSQL của `asset.entity.ts` là tên mặc định TypeORM tự sinh (`<bảng>_<cột>_enum`):

| Thuộc tính | Enum PostgreSQL |
|---|---|
| `status` | `assets_status_enum` |
| `criticality` | `assets_criticality_enum` |

**Không khai báo `enumName` cho hai cột này.** Khi `enumName` trùng tên mặc định, TypeORM luôn cho rằng cột đã đổi và tạo lại kiểu enum mỗi lần khởi động với `DB_SYNCHRONIZE=true`. `assets_status_enum` còn được `work_orders` và `asset_maintenance_history` dùng chung nên lần khởi động thứ hai lỗi `cannot drop type assets_status_enum_old`. Các bảng dùng chung kiểu này vẫn phải khai báo `enumName: 'assets_status_enum'`.

Enum được tách sang `asset.enums.ts` để tránh vòng import Asset → History → Asset làm `AssetStatus` chưa được khởi tạo khi đọc decorator của History. `asset.entity.ts` vẫn re-export enum, giữ tương thích các import cũ; History lấy enum trực tiếp từ file mới.
