import {
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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

export class ImportPartStockDto {
  @ApiProperty({
    example: 'b0000000-0000-0000-0000-000000000001',
    description: 'UUID của phụ tùng cần nhập kho',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'partId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'partId phải là định dạng UUID hợp lệ' })
  partId: string;

  @ApiProperty({
    example: 50,
    description: 'Số lượng phụ tùng nhập kho đầu vào',
  })
  @IsNotEmpty({ message: 'Số lượng nhập không được để trống' })
  @Type(() => Number)
  @IsInt({ message: 'Số lượng nhập phải là số nguyên dương' })
  @Min(1, { message: 'Số lượng nhập tối thiểu phải là 1' })
  quantity: number;

  @ApiPropertyOptional({
    example: 450000,
    description: 'Đơn giá nhập kho (VNĐ) để cập nhật giá vốn gần nhất',
  })
  @IsOptional()
  @Transform(toOptionalNumber)
  @IsNumber()
  @Min(0, { message: 'Đơn giá không được âm' })
  unitPrice?: number;

  @ApiPropertyOptional({
    example: 'PNK-2026-0012',
    description: 'Mã số phiếu nhập kho, số hóa đơn hoặc mã đơn hàng mua (PO)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  referenceCode?: string;

  @ApiPropertyOptional({
    example: 'Công ty Cổ phần Vòng Bi SKF Việt Nam',
    description: 'Tên nhà cung cấp / đối tác cung ứng vật tư',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  supplierInfo?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID người thực hiện / thủ kho lập phiếu nhập',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'performedById phải là UUID hợp lệ' })
  performedById?: string;

  @ApiPropertyOptional({
    example: 'Nhập lô bạc đạn mới theo kế hoạch bảo dưỡng quý 4',
    description: 'Ghi chú chi tiết cho đợt nhập kho này',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  notes?: string;
}

