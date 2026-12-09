import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";
import {
  WorkOrderPriority,
  WorkOrderStatus,
  WorkOrderType,
} from "../entities/work-order.enums";

export const WORK_ORDER_SORT_FIELDS = [
  "createdAt",
  "workOrderCode",
  "title",
  "priority",
  "status",
  "scheduledStartDate",
  "scheduledEndDate",
  "updatedAt",
] as const;

export type WorkOrderSortField = (typeof WORK_ORDER_SORT_FIELDS)[number];

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const trimAndIgnoreAllUpper = ({ value }: { value: unknown }) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return trimmed;
};

const toOptionalBoolean = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (!normalized || normalized === "all") return undefined;
    if (normalized === "true" || normalized === "1") return true;
    if (normalized === "false" || normalized === "0") return false;
  }
  return value;
};

export class MyWorkOrdersQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;

  @ApiPropertyOptional({
    description: "Tìm theo mã phiếu, tiêu đề, mã hoặc tên thiết bị",
    maxLength: 200,
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    enum: WorkOrderStatus,
    description: "Lọc theo trạng thái phiếu (bỏ qua nếu rỗng hoặc ALL)",
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(WorkOrderStatus)
  status?: WorkOrderStatus;

  @ApiPropertyOptional({
    enum: WorkOrderPriority,
    description: "Lọc theo mức ưu tiên (bỏ qua nếu rỗng hoặc ALL)",
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(WorkOrderPriority)
  priority?: WorkOrderPriority;

  @ApiPropertyOptional({
    enum: WorkOrderType,
    description: "Lọc theo loại phiếu (bỏ qua nếu rỗng hoặc ALL)",
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsEnum(WorkOrderType)
  type?: WorkOrderType;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsUUID()
  assetId?: string;

  @ApiPropertyOptional({
    format: "uuid",
    description: "Lọc các phiếu được sinh từ lịch bảo dưỡng PM",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsUUID()
  scheduleId?: string;

  @ApiPropertyOptional({
    description: "Chỉ lọc phiếu quá hạn (scheduledEndDate < hôm nay, chưa CLOSED/CANCELLED)",
  })
  @IsOptional()
  @Transform(toOptionalBoolean)
  @IsBoolean()
  overdueOnly?: boolean;

  @ApiPropertyOptional({
    description: "Thời điểm tạo từ (bao gồm), YYYY-MM-DD hoặc ISO date-time có múi giờ",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/)
  createdFrom?: string;

  @ApiPropertyOptional({
    description: "Thời điểm tạo đến (bao gồm), YYYY-MM-DD hoặc ISO date-time có múi giờ",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:\d{2}))?$/)
  createdTo?: string;

  @ApiPropertyOptional({
    enum: WORK_ORDER_SORT_FIELDS,
    default: "createdAt",
    description: "Trường sắp xếp danh sách phiếu",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsIn(WORK_ORDER_SORT_FIELDS)
  sortBy?: WorkOrderSortField = "createdAt";

  @ApiPropertyOptional({
    enum: ["ASC", "DESC"],
    default: "DESC",
    description: "Thứ tự sắp xếp (ASC hoặc DESC)",
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsIn(["ASC", "DESC"])
  sortOrder?: "ASC" | "DESC" = "DESC";
}

export class QueryWorkOrdersDto extends MyWorkOrdersQueryDto {
  @ApiPropertyOptional({
    format: "uuid",
    description: "Lọc theo KTV được giao; chỉ dùng cho danh sách quản lý",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsUUID()
  assignedTechnicianId?: string;
}
