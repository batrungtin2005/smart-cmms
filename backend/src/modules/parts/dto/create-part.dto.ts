import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PartStatus } from '../entities/part.entity';
import { TransactionType } from '../entities/part-transaction.entity';
import { MaintenanceEventType } from '../../history/entities/asset-history.entity';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const toOptionalNumber = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return Number(trimmed);
  }
  return typeof value === 'number' ? value : Number(value);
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
  @Transform(trimString)
  @IsNotEmpty({ message: 'Mã phụ tùng không được để trống' })
  @IsString()
  @MaxLength(50)
  partCode: string;

  @ApiProperty({ example: 'Vòng bi SKF 6205-2RSH', description: 'Tên chi tiết phụ tùng' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Tên phụ tùng không được để trống' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({ example: 'Bạc đạn', description: 'Loại / Danh mục phụ tùng' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Loại phụ tùng không được để trống' })
  @IsString()
  @MaxLength(100)
  category: string;

  @ApiPropertyOptional({ example: 'Cái', default: 'Cái', description: 'Đơn vị tính (Cái, Bộ, Lít, Mét, Cuộn)' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(50)
  unit?: string = 'Cái';

  @ApiPropertyOptional({ example: 450000, description: 'Đơn giá vốn nhập kho (VNĐ)' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0, { message: 'Đơn giá không được âm' })
  unitPrice?: number = 0;

  @ApiPropertyOptional({ example: 20, description: 'Số lượng tồn kho ban đầu (currentStock / quantity_on_hand)' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Số lượng tồn kho phải là số nguyên' })
  @Min(0, { message: 'Số lượng tồn kho không được âm' })
  currentStock?: number = 0;

  @ApiPropertyOptional({ example: 20, description: 'Bí danh số lượng tồn kho (quantity_on_hand)' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'quantityOnHand phải là số nguyên' })
  @Min(0, { message: 'quantityOnHand không được âm' })
  quantityOnHand?: number;

  @ApiPropertyOptional({ example: 5, description: 'Ngưỡng tồn kho tối thiểu cảnh báo cần nhập thêm (minimum_stock)' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Ngưỡng tồn tối thiểu phải là số nguyên' })
  @Min(0, { message: 'Ngưỡng tồn tối thiểu không được âm' })
  minimumStock?: number = 5;

  @ApiPropertyOptional({ example: 100, description: 'Mức tồn kho tối đa' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Ngưỡng tồn tối đa phải là số nguyên' })
  @Min(0, { message: 'Ngưỡng tồn tối đa không được âm' })
  maximumStock?: number;

  @ApiPropertyOptional({ example: 'Kệ B - Tầng 2 - Ngăn 03', description: 'Vị trí giá / kệ trong kho' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  shelfLocation?: string;

  @ApiPropertyOptional({ example: 'Công ty TNHH Vòng Bi SKF Việt Nam', description: 'Nhà cung cấp / đối tác' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  supplierInfo?: string;
}

export class UpdatePartDto {
  @ApiPropertyOptional({ example: 'Vòng bi SKF 6205-2RSH (Chính hãng)' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ example: 'Bạc đạn' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ example: 'Cái' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(50)
  unit?: string;

  @ApiPropertyOptional({ example: 480000 })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0, { message: 'Đơn giá không được âm' })
  unitPrice?: number;

  @ApiPropertyOptional({ example: 5, description: 'Ngưỡng tồn kho tối thiểu (minimum_stock)' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Ngưỡng tồn tối thiểu phải là số nguyên' })
  @Min(0, { message: 'Ngưỡng tồn tối thiểu không được âm' })
  minimumStock?: number;

  @ApiPropertyOptional({ example: 100 })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Ngưỡng tồn tối đa phải là số nguyên' })
  @Min(0, { message: 'Ngưỡng tồn tối đa không được âm' })
  maximumStock?: number;

  @ApiPropertyOptional({ example: 'Kệ A - Tầng 1 - Ngăn 02' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  shelfLocation?: string;

  @ApiPropertyOptional({ example: 'Nhà phân phối SKF Miền Nam' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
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
  @IsInt({ message: 'Số lượng phải là số nguyên dương' })
  @Min(1, { message: 'Số lượng phải lớn hơn 0' })
  quantity: number;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'workOrderId phải là UUID hợp lệ' })
  workOrderId?: string;

  @ApiPropertyOptional({ example: 'INV-2026-001' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  referenceCode?: string;

  @ApiPropertyOptional({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'performedById phải là UUID hợp lệ' })
  performedById?: string;

  @ApiPropertyOptional({ example: 'Nhập bổ sung kho phụ tùng' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  notes?: string;
}

export class CreateAssetPartBomDto {
  @ApiProperty({ example: '3fa85f64-5717-4562-b3fc-2c963f66afa6' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'assetId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'assetId phải là UUID hợp lệ' })
  assetId: string;

  @ApiProperty({ example: 'b0000000-0000-0000-0000-000000000001' })
  @Transform(trimString)
  @IsNotEmpty({ message: 'partId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'partId phải là UUID hợp lệ' })
  partId: string;

  @ApiProperty({ example: 2, description: 'Định mức số lượng cần trên 1 thiết bị' })
  @IsNotEmpty()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  standardQuantity: number;

  @ApiPropertyOptional({ example: 2000, description: 'Chu kỳ giờ máy chạy phải thay định kỳ' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  replacementIntervalHours?: number;

  @ApiPropertyOptional({ example: 180, description: 'Chu kỳ ngày' })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsInt({ message: 'Chu kỳ ngày phải là số nguyên không âm' })
  @Min(0)
  replacementIntervalDays?: number;

  @ApiPropertyOptional({ example: true, default: false })
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  isCritical?: boolean = false;

  @ApiPropertyOptional({ example: 'Cụm puly động cơ chính' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  installationPosition?: string;

  @ApiPropertyOptional({ example: 'Cần siết lực 120Nm khi lắp' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  notes?: string;
}

export class IssuePartToAssetDto {
  @ApiProperty({
    example: 'b0000000-0000-0000-0000-000000000001',
    description: 'UUID của phụ tùng cần xuất kho',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'partId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'partId phải là UUID hợp lệ' })
  partId: string;

  @ApiProperty({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID của thiết bị được lắp/thay thế phụ tùng',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'assetId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'assetId phải là UUID hợp lệ' })
  assetId: string;

  @ApiProperty({
    example: 2,
    description: 'Số lượng phụ tùng xuất dùng',
  })
  @IsNotEmpty({ message: 'Số lượng không được để trống' })
  @Type(() => Number)
  @IsInt({ message: 'Số lượng xuất kho phải là số nguyên dương' })
  @Min(1, { message: 'Số lượng xuất kho tối thiểu là 1' })
  quantity: number;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID phiếu công việc (Work Order) nếu có',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'workOrderId phải là UUID hợp lệ' })
  workOrderId?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID kỹ thuật viên thực hiện',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'performedById phải là UUID hợp lệ' })
  performedById?: string;

  @ApiPropertyOptional({
    enum: MaintenanceEventType,
    default: MaintenanceEventType.PART_REPLACEMENT,
    example: MaintenanceEventType.PART_REPLACEMENT,
    description: 'Loại sự kiện (PART_REPLACEMENT, CORRECTIVE_REPAIR, PREVENTIVE_MAINTENANCE)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEnum(MaintenanceEventType)
  eventType?: MaintenanceEventType;

  @ApiPropertyOptional({
    example: 'Thay 2 vòng bi SKF cho cụm puly do tiếng ồn lớn và quá nhiệt',
    description: 'Lý do hoặc mô tả chi tiết công việc thay thế',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional({
    example: 1.5,
    description: 'Thời gian sửa chữa thực tế (giờ) phục vụ tính MTTR',
  })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  actualRepairTimeHours?: number;

  @ApiPropertyOptional({
    example: 2.0,
    description: 'Thời gian dừng máy (downtime hours)',
  })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  downtimeHours?: number;

  @ApiPropertyOptional({
    example: 150000,
    description: 'Chi phí nhân công thực hiện (VNĐ)',
  })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  laborCost?: number;
}
