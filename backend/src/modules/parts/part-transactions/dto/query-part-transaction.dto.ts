import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TransactionType } from '../../entities/part-transaction.entity';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

const trimAndIgnoreAllUpper = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed || trimmed === 'ALL') return undefined;
  return trimmed;
};

export class QueryPartTransactionDto {
  @ApiPropertyOptional({ example: 1, default: 1, description: 'Trang hiện tại' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    example: 10,
    default: 10,
    maximum: 500,
    description: 'Số lượng bản ghi trên một trang (tối đa 500)',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number = 10;

  @ApiPropertyOptional({
    example: 'b0000000-0000-0000-0000-000000000001',
    description: 'Lọc lịch sử biến động theo UUID của phụ tùng',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'partId phải là UUID hợp lệ' })
  partId?: string;

  @ApiPropertyOptional({
    example: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
    description: 'Lọc theo UUID của Lệnh công việc / Lệnh sản xuất',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @Matches(UUID_PATTERN, { message: 'workOrderId phải là UUID hợp lệ' })
  workOrderId?: string;

  @ApiPropertyOptional({
    enum: TransactionType,
    example: TransactionType.EXPORT,
    description: 'Lọc theo loại giao dịch (IMPORT, EXPORT, ADJUSTMENT). Bỏ qua nếu rỗng hoặc ALL.',
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(TransactionType)
  transactionType?: TransactionType;

  @ApiPropertyOptional({
    example: 'PXK-2026',
    description: 'Tìm kiếm theo mã chứng từ referenceCode hoặc ghi chú notes',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    example: '2026-01-01',
    description: 'Ngày bắt đầu tìm kiếm (ISO Date YYYY-MM-DD)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({}, { message: 'startDate phải đúng định dạng ISO (YYYY-MM-DD)' })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Ngày kết thúc tìm kiếm (ISO Date YYYY-MM-DD)',
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({}, { message: 'endDate phải đúng định dạng ISO (YYYY-MM-DD)' })
  endDate?: string;
}

