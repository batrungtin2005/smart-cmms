import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { WorkOrderActor } from "../work-orders/work-orders.service";
import { SyncBatchDto } from "./sync.dto";
import { SyncService } from "./sync.service";
@ApiTags("Sync Offline")
@ApiBearerAuth("JWT-auth")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("TECHNICIAN")
@Controller("sync")
export class SyncController {
  constructor(private readonly service: SyncService) {}
  @Post("batch")
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Sync up to 50 operations; inspect each result, HTTP 200 does not mean every operation succeeded",
  })
  batch(@Body() dto: SyncBatchDto, @CurrentUser() actor: WorkOrderActor) {
    return this.service.batch(dto, actor);
  }
}
