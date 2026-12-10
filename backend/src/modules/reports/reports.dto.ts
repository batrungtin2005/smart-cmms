import { ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsDateString,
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

export const KPI_SORT_FIELDS = [
  "assetCode",
  "failures",
  "repairHours",
  "downtimeHours",
  "operatingHours",
  "mttrHours",
  "mtbfHours",
] as const;

export type KpiSortField = (typeof KPI_SORT_FIELDS)[number];

const trimToUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
};

const trimAndIgnoreAll = ({ value }: { value: unknown }) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toUpperCase() === "ALL") return undefined;
  return trimmed;
};

const trimAndIgnoreAllUpper = ({ value }: { value: unknown }) => {
  if (typeof value !== "string") return value;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed || trimmed === "ALL") return undefined;
  return trimmed;
};

export class ReportQuery {
  @ApiPropertyOptional({
    description: "Inclusive Vietnam calendar date, paired with to",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({
    description: "Exclusive Vietnam calendar date; max 366 days",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trimAndIgnoreAll)
  @IsUUID()
  assetId?: string;

  @ApiPropertyOptional({ description: "Exact location, not its descendants" })
  @IsOptional()
  @Transform(trimAndIgnoreAll)
  @IsUUID()
  locationId?: string;

  @ApiPropertyOptional({ default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page = 1;

  @ApiPropertyOptional({ default: 20 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}

export class KpiReportQuery extends ReportQuery {
  @ApiPropertyOptional({
    description: "Tìm theo mã thiết bị hoặc tên thiết bị",
    maxLength: 200,
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    enum: KPI_SORT_FIELDS,
    default: "assetCode",
    description: "Trường sắp xếp danh sách KPI thiết bị",
  })
  @IsOptional()
  @Transform(trimToUndefined)
  @IsIn(KPI_SORT_FIELDS)
  sortBy?: KpiSortField = "assetCode";

  @ApiPropertyOptional({
    enum: ["ASC", "DESC"],
    default: "ASC",
    description: "Thứ tự sắp xếp (ASC hoặc DESC)",
  })
  @IsOptional()
  @Transform(trimAndIgnoreAllUpper)
  @IsIn(["ASC", "DESC"])
  sortOrder?: "ASC" | "DESC" = "ASC";
}
