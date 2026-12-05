import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsUUID,
  Matches,
  Min,
  ValidateNested,
} from "class-validator";

export const OPERATION_TYPES = [
  "START_WORK_ORDER",
  "RESUME_WORK_ORDER",
  "PAUSE_WORK_ORDER",
  "COMPLETE_WORK_ORDER",
  "REQUEST_MATERIALS",
  "CANCEL_MATERIAL_REQUEST",
] as const;
export class SyncOperationDto {
  @ApiProperty() @IsUUID() operationUuid: string;
  @ApiProperty({ enum: OPERATION_TYPES }) @IsIn(OPERATION_TYPES) type: string;
  @ApiProperty({
    description: "Work Order UUID, including material operations",
  })
  @IsUUID()
  targetId: string;
  @ApiProperty()
  @IsDateString({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  occurredAt: string;
  @ApiPropertyOptional({
    description:
      "syncSequence from GET work-orders/:id; required without dependsOn",
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedSequence?: number;
  @ApiPropertyOptional({
    description: "Previously SYNCED operation on the same Work Order and user",
  })
  @IsOptional()
  @IsUUID()
  dependsOn?: string;
  @ApiProperty({ type: Object }) @IsObject() payload: Record<string, unknown>;
}
export class SyncBatchDto {
  @ApiProperty({ type: [SyncOperationDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => SyncOperationDto)
  operations: SyncOperationDto[];
}
