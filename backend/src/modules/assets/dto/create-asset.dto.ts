import {
  IsBoolean,
  IsDate,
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
import { AssetCriticality, AssetStatus } from '../entities/asset.entity';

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

const toOptionalDate = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (value instanceof Date) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed === '') return undefined;
    return new Date(trimmed);
  }
  return value;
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

export const ASSET_SORT_FIELDS = [
  'assetCode',
  'name',
  'status',
  'criticality',
  'category',
  'operatingHours',
  'createdAt',
] as const;
export type AssetSortField = (typeof ASSET_SORT_FIELDS)[number];

export class CreateAssetDto {
  @ApiProperty({
    example: 'AST-001',
    description: 'Mã định danh duy nhất của thiết bị (VD: AST-001, AST-300)',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Mã tài sản không được để trống' })
  @IsString()
  @MaxLength(50)
  assetCode: string;

  @ApiProperty({
    example: 'Máy Ép Thủy Lực 500T',
    description: 'Tên gọi chi tiết của thiết bị',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Tên tài sản không được để trống' })
  @IsString()
  @MaxLength(200)
  name: string;

  @ApiProperty({
    example: 'Thủy lực',
    description: 'Danh mục thiết bị (Cơ khí, Thủy lực, Điện tự động, Khí nén)',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'Danh mục thiết bị không được để trống' })
  @IsString()
  @MaxLength(100)
  category: string;

  @ApiPropertyOptional({ example: 'Komatsu', description: 'Hãng sản xuất' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  manufacturer?: string;

  @ApiPropertyOptional({ example: 'PH-500-2024', description: 'Model máy' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ example: 'SN-KOMATSU-998822', description: 'Số seri máy' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  serialNumber?: string;

  @ApiPropertyOptional({
    example: 'a0000000-0000-0000-0000-000000000002',
    description: 'UUID vị trí phân xưởng đặt máy',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'locationId phải là UUID hợp lệ' })
  locationId?: string;

  @ApiPropertyOptional({
    enum: AssetStatus,
    default: AssetStatus.OPERATIONAL,
    description: 'Tình trạng hiện tại của máy',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEnum(AssetStatus)
  status?: AssetStatus;

  @ApiPropertyOptional({
    enum: AssetCriticality,
    default: AssetCriticality.MEDIUM,
    description: 'Mức độ quan trọng đối với dây chuyền sản xuất',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEnum(AssetCriticality)
  criticality?: AssetCriticality;

  @ApiPropertyOptional({ example: '2024-01-15', description: 'Ngày lắp đặt' })
  @IsOptional()
  @Transform(toOptionalDate)
  @IsDate({ message: 'installDate phải là ngày hợp lệ (ISO YYYY-MM-DD)' })
  installDate?: Date;

  @ApiPropertyOptional({ example: '2026-01-15', description: 'Ngày hết hạn bảo hành' })
  @IsOptional()
  @Transform(toOptionalDate)
  @IsDate({ message: 'warrantyExpiryDate phải là ngày hợp lệ (ISO YYYY-MM-DD)' })
  warrantyExpiryDate?: Date;

  @ApiPropertyOptional({
    example: 1250.5,
    description: 'Số giờ máy đã hoạt động tích lũy (Operating Hours)',
  })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  operatingHours?: number;

  @ApiPropertyOptional({
    example: { power_kw: 45, max_pressure_bar: 300, oil_capacity_liters: 150 },
    description: 'Thông số kỹ thuật mở rộng dưới dạng JSON',
  })
  @IsOptional()
  specifications?: Record<string, any>;

  @ApiPropertyOptional({
    example: 'https://cdn.zentech.vn/assets/ast-001.jpg',
    description: 'Hình ảnh thiết bị',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdateAssetDto {
  @ApiPropertyOptional({ example: 'Máy Ép Thủy Lực 500T (Nâng cấp)' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ example: 'Thủy lực' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  category?: string;

  @ApiPropertyOptional({ example: 'Komatsu' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  manufacturer?: string;

  @ApiPropertyOptional({ example: 'PH-500-REV2' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  model?: string;

  @ApiPropertyOptional({ example: 'SN-KOMATSU-998822' })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  serialNumber?: string;

  @ApiPropertyOptional({ example: 'a0000000-0000-0000-0000-000000000002' })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'locationId phải là UUID hợp lệ' })
  locationId?: string;

  @ApiPropertyOptional({ enum: AssetStatus })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEnum(AssetStatus)
  status?: AssetStatus;

  @ApiPropertyOptional({ enum: AssetCriticality })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEnum(AssetCriticality)
  criticality?: AssetCriticality;

  @ApiPropertyOptional({ example: '2024-01-15', description: 'Ngày lắp đặt' })
  @IsOptional()
  @Transform(toOptionalDate)
  @IsDate({ message: 'installDate phải là ngày hợp lệ (ISO YYYY-MM-DD)' })
  installDate?: Date;

  @ApiPropertyOptional({ example: '2026-01-15', description: 'Ngày hết hạn bảo hành' })
  @IsOptional()
  @Transform(toOptionalDate)
  @IsDate({ message: 'warrantyExpiryDate phải là ngày hợp lệ (ISO YYYY-MM-DD)' })
  warrantyExpiryDate?: Date;

  @ApiPropertyOptional({ example: 1500.0 })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0)
  operatingHours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  specifications?: Record<string, any>;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(500)
  imageUrl?: string;
}

export class UpdateAssetStatusDto {
  @ApiProperty({
    enum: AssetStatus,
    example: AssetStatus.MAINTENANCE,
    description: 'Trạng thái mới cần chuyển đổi của máy',
  })
  @IsNotEmpty({ message: 'Trạng thái không được để trống' })
  @IsEnum(AssetStatus, {
    message: 'Trạng thái phải là OPERATIONAL, DOWN, MAINTENANCE hoặc DECOMMISSIONED',
  })
  status: AssetStatus;

  @ApiPropertyOptional({
    example: 'Chuyển sang bảo trì định kỳ 1000 giờ máy chạy',
    description: 'Lý do cập nhật trạng thái',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}

export class QueryAssetDto {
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
    example: 'AST-001',
    description: 'Tìm kiếm theo mã tài sản (AST-xxx), tên thiết bị, model, nhà sản xuất hoặc số seri',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: 'PH-500-2024',
    description: 'Lọc cụ thể theo model máy',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  model?: string;

  @ApiPropertyOptional({
    enum: AssetStatus,
    description: 'Lọc theo trạng thái vận hành (OPERATIONAL, DOWN, MAINTENANCE, DECOMMISSIONED). Bỏ qua nếu rỗng hoặc ALL.',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(AssetStatus)
  status?: AssetStatus;

  @ApiPropertyOptional({
    enum: AssetCriticality,
    description: 'Lọc theo mức độ quan trọng (LOW, MEDIUM, HIGH, CRITICAL). Bỏ qua nếu rỗng hoặc ALL.',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(AssetCriticality)
  criticality?: AssetCriticality;

  @ApiPropertyOptional({
    example: 'a0000000-0000-0000-0000-000000000002',
    description: 'Lọc theo vị trí xưởng (mặc định bao gồm cả các vị trí cấp con)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'locationId phải là UUID hợp lệ' })
  locationId?: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Khi lọc theo locationId, tự động gộp thiết bị của các vị trí con trực thuộc',
  })
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  includeChildLocations?: boolean = true;

  @ApiPropertyOptional({ example: 'Thủy lực', description: 'Lọc theo nhóm thiết bị' })
  @IsOptional()
  @Transform(trimAndIgnoreAll)
  @IsString()
  category?: string;

  @ApiPropertyOptional({
    enum: ASSET_SORT_FIELDS,
    default: 'assetCode',
    description: 'Trường sắp xếp danh sách thiết bị',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsIn(ASSET_SORT_FIELDS)
  sortBy?: AssetSortField = 'assetCode';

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
