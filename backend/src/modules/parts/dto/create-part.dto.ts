import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PartStatus } from '../entities/part.entity';
import { TransactionType } from '../entities/part-transaction.entity';
import { MaintenanceEventType } from '../../history/entities/asset-history.entity';

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const trimAndIgnoreAll = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toUpperCase() === 'ALL') return undefined;
  return trimmed;
};

const trimAndIgnoreAllUpper = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed || trimmed === 'ALL') return undefined;
  return trimmed;
};

const toOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }
  return value;
};

export const PART_SORT_FIELDS = [
  'partCode',
  'name',
  'category',
  'currentStock',
  'minimumStock',
  'unitPrice',
  'createdAt',
] as const;
export type PartSortField = (typeof PART_SORT_FIELDS)[number];

export class CreatePartDto {
  @ApiProperty({ example: 'PART-001', description: 'Mã phụ tùng duy nhất (VD: PART-001, PART-050)' })
  @IsNotEmpty({ message: 'Mã phụ tùng không được để trống' })
  @IsString()
  @MaxLength(50)
  partCode: string;

  @ApiProperty({ example: 'Vòng bi SKF 6205-2RSH', description: 'Tên chi tiết phụ tùng' })
  @IsNotEmpty({ message: 'Tên phụ tùng không được để trống' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({ example: 'Bạc đạn', description: 'Loại / Danh mục phụ tùng' })
  @IsNotEmpty({ message: 'Loại phụ tùng không được để trống' })
  @IsString()
  @MaxLength(100)
  category: string;

  @ApiPropertyOptional({ example: 'Cái', default: 'Cái', description: 'Đơn vị tính (Cái, Bộ, Lít, Mét, Cuộn)' })
  @IsOptional()
  @IsString()
  unit?: string = 'Cái';

  @ApiPropertyOptional({ example: 450000, description: 'Đơn giá vốn nhập kho (VNĐ)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number = 0;

  @ApiPropertyOptional({ example: 20, description: 'Số lượng tồn kho ban đầu (currentStock / quantity_on_hand)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  currentStock?: number = 0;

  @ApiPropertyOptional({ example: 20, description: 'Bí danh số lượng tồn kho (quantity_on_hand)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  quantityOnHand?: number;

  @ApiPropertyOptional({ example: 5, description: 'Ngưỡng tồn kho tối thiểu cảnh báo cần nhập thêm (minimum_stock)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minimumStock?: number = 5;

  @ApiPropertyOptional({ example: 100, description: 'Mức tồn kho tối đa' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maximumStock?: number;

  @ApiPropertyOptional({ example: 'Kệ B - Tầng 2 - Ngăn 03', description: 'Vị trí giá / kệ trong kho' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  shelfLocation?: string;

  @ApiPropertyOptional({ example: 'Công ty TNHH Vòng Bi SKF Việt Nam', description: 'Nhà cung cấp / đối tác' })
  @IsOptional()
  @IsString()
  supplierInfo?: string;
}

export class UpdatePartDto {
  @ApiPropertyOptional({ example: 'Vòng bi SKF 6205-2RSH (Chính hãng)' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ example: 'Bạc đạn' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ example: 'Cái' })
  @IsOptional()
  @IsString()
  unit?: string;

  @ApiPropertyOptional({ example: 480000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @ApiPropertyOptional({ example: 5, description: 'Ngưỡng tồn kho tối thiểu (minimum_stock)' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  minimumStock?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  maximumStock?: number;

  @ApiPropertyOptional({ example: 'Kệ A - Tầng 1 - Ngăn 02' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  shelfLocation?: string;

  @ApiPropertyOptional({ example: 'Nhà phân phối SKF Miền Nam' })
  @IsOptional()
  @IsString()
  supplierInfo?: string;
}

export class QueryPartDto {
  @ApiPropertyOptional({ example: 1, default: 1, description: 'Số trang' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    example: 10,
    default: 10,
    maximum: 500,
    description: 'Số bản ghi trên 1 trang (tối đa 500)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number = 10;

  @ApiPropertyOptional({
    example: 'SKF',
    description: 'Tìm kiếm theo mã phụ tùng, tên, kệ kho hoặc nhà cung cấp',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: 'Bạc đạn',
    description: 'Lọc theo danh mục phụ tùng (bỏ qua nếu rỗng hoặc ALL)',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAll)
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Chỉ lọc các phụ tùng sắp hết hàng (currentStock <= minimumStock)',
  })
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  lowStockOnly?: boolean | string;

  @ApiPropertyOptional({
    enum: PartStatus,
    description: 'Lọc theo trạng thái tồn kho (IN_STOCK, LOW_STOCK, OUT_OF_STOCK). Bỏ qua nếu rỗng hoặc ALL.',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(PartStatus)
  stockStatus?: PartStatus;

  @ApiPropertyOptional({
    enum: PART_SORT_FIELDS,
    default: 'partCode',
    description: 'Trường sắp xếp danh sách phụ tùng',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsIn(PART_SORT_FIELDS)
  sortBy?: PartSortField = 'partCode';

  @ApiPropertyOptional({
    enum: ['ASC', 'DESC'],
    default: 'ASC',
    description: 'Thứ tự sắp xếp (ASC hoặc DESC)',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC' = 'ASC';
}

export class AdjustStockDto {
  @ApiProperty({ enum: TransactionType, example: TransactionType.IMPORT })
  @IsNotEmpty()
  @IsEnum(TransactionType)
  transactionType: TransactionType;

  @ApiProperty({ example: 10, description: 'Số lượng biến động' })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Min(1, { message: 'Số lượng phải lớn hơn 0' })
  quantity: number;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsOptional()
  @IsUUID('4')
  workOrderId?: string;

  @ApiPropertyOptional({ example: 'INV-2026-001' })
  @IsOptional()
  @IsString()
  referenceCode?: string;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsOptional()
  @IsUUID('4')
  performedById?: string;

  @ApiPropertyOptional({ example: 'Nhập bổ sung kho phụ tùng' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateAssetPartBomDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsNotEmpty({ message: 'assetId không được để trống' })
  @IsUUID('4')
  assetId: string;

  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsNotEmpty({ message: 'partId không được để trống' })
  @IsUUID('4')
  partId: string;

  @ApiProperty({ example: 2, description: 'Định mức số lượng cần trên 1 thiết bị' })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  standardQuantity: number;

  @ApiPropertyOptional({ example: 2000, description: 'Chu kỳ giờ máy chạy phải thay định kỳ' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  replacementIntervalHours?: number;

  @ApiPropertyOptional({ example: 180, description: 'Chu kỳ ngày' })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  replacementIntervalDays?: number;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  isCritical?: boolean = false;

  @ApiPropertyOptional({ example: 'Cụm puly động cơ chính' })
  @IsOptional()
  @IsString()
  installationPosition?: string;

  @ApiPropertyOptional({ example: 'Cần siết lực 120Nm khi lắp' })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class IssuePartToAssetDto {
  @ApiProperty({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID của phụ tùng cần xuất kho',
  })
  @IsNotEmpty({ message: 'partId không được để trống' })
  @IsUUID('4', { message: 'partId phải là UUID hợp lệ' })
  partId: string;

  @ApiProperty({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID của thiết bị được lắp/thay thế phụ tùng',
  })
  @IsNotEmpty({ message: 'assetId không được để trống' })
  @IsUUID('4', { message: 'assetId phải là UUID hợp lệ' })
  assetId: string;

  @ApiProperty({
    example: 2,
    description: 'Số lượng phụ tùng xuất dùng',
  })
  @IsNotEmpty({ message: 'Số lượng không được để trống' })
  @Type(() => Number)
  @IsNumber()
  @Min(1, { message: 'Số lượng xuất kho tối thiểu là 1' })
  quantity: number;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID phiếu công việc (Work Order) nếu có',
  })
  @IsOptional()
  @IsUUID('4')
  workOrderId?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID kỹ thuật viên thực hiện',
  })
  @IsOptional()
  @IsUUID('4')
  performedById?: string;

  @ApiPropertyOptional({
    enum: MaintenanceEventType,
    default: MaintenanceEventType.PART_REPLACEMENT,
    example: MaintenanceEventType.PART_REPLACEMENT,
    description: 'Loại sự kiện (PART_REPLACEMENT, CORRECTIVE_REPAIR, PREVENTIVE_MAINTENANCE)',
  })
  @IsOptional()
  @IsEnum(MaintenanceEventType)
  eventType?: MaintenanceEventType;

  @ApiPropertyOptional({
    example: 'Thay 2 vòng bi SKF cho cụm puly do tiếng ồn lớn và quá nhiệt',
    description: 'Lý do hoặc mô tả chi tiết công việc thay thế',
  })
  @IsOptional()
  @IsString()
  reason?: string;

  @ApiPropertyOptional({
    example: 1.5,
    description: 'Thời gian sửa chữa thực tế (giờ) phục vụ tính MTTR',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  actualRepairTimeHours?: number;

  @ApiPropertyOptional({
    example: 2.0,
    description: 'Thời gian dừng máy (downtime hours)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  downtimeHours?: number;

  @ApiPropertyOptional({
    example: 150000,
    description: 'Chi phí nhân công thực hiện (VNĐ)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  laborCost?: number;
}
