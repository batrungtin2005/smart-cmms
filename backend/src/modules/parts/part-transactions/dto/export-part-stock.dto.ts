import {
  IsInt,
  IsNotEmpty,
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

export class ExportPartStockDto {
  @ApiProperty({
    example: 'b0000000-0000-0000-0000-000000000001',
    description: 'UUID của phụ tùng cần xuất kho',
  })
  @Transform(trimString)
  @IsNotEmpty({ message: 'partId không được để trống' })
  @Matches(UUID_PATTERN, { message: 'partId phải là định dạng UUID hợp lệ' })
  partId: string;

  @ApiProperty({
    example: 2,
    description: 'Số lượng phụ tùng cần xuất',
  })
  @IsNotEmpty({ message: 'Số lượng xuất không được để trống' })
  @Type(() => Number)
  @IsInt({ message: 'Số lượng xuất phải là số nguyên dương' })
  @Min(1, { message: 'Số lượng xuất tối thiểu phải là 1' })
  quantity: number;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID của Lệnh làm việc / Lệnh bảo trì (Work Order) nếu có',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'workOrderId phải là định dạng UUID hợp lệ' })
  workOrderId?: string;

  @ApiPropertyOptional({
    example: 'LSX-2026-001',
    description: 'Mã Lệnh sản xuất (Production Order Code) hoặc Lệnh chế tạo',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  productionOrderCode?: string;

  @ApiPropertyOptional({
    example: 'PXK-2026-0089',
    description: 'Mã phiếu xuất kho / Mã tham chiếu giao dịch xuất',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(100)
  referenceCode?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID của thiết bị / tài sản tiếp nhận phụ tùng thay thế',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'assetId phải là định dạng UUID hợp lệ' })
  assetId?: string;

  @ApiPropertyOptional({
    example: 'Xuất phụ tùng phục vụ Lệnh sản xuất chuyền cán nguội ca 1',
    description: 'Lý do xuất kho (Lệnh sản xuất, thay thế khẩn cấp, bảo dưỡng định kỳ)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'UUID người thực hiện xuất / kỹ thuật viên tiếp nhận',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'performedById phải là định dạng UUID hợp lệ' })
  performedById?: string;

  @ApiPropertyOptional({
    example: 'Kiểm tra kỹ thông số kích thước trước khi bàn giao cho bộ phận sản xuất',
    description: 'Ghi chú bổ sung',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(255)
  notes?: string;
}

