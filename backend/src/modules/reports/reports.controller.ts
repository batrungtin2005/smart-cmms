import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { ReportsService } from "./reports.service";
import { ReportQuery } from "./reports.dto";
@Controller("reports")
@ApiTags("Reports & KPI")
@ApiBearerAuth("JWT-auth")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("ADMIN", "MAINTENANCE_MANAGER")
export class ReportsController {
  constructor(private readonly service: ReportsService) {}
  @Get("dashboard") dashboard(@Query() q: ReportQuery) {
    return this.service.dashboard(q);
  }
  @Get("kpi/mttr-mtbf") kpi(@Query() q: ReportQuery) {
    return this.service.kpi(q);
  }
}
