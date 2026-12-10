import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { ReportsService } from "./reports.service";
import { KpiReportQuery, ReportQuery } from "./reports.dto";

@Controller("reports")
@ApiTags("Reports & KPI")
@ApiBearerAuth("JWT-auth")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("ADMIN", "MAINTENANCE_MANAGER")
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get("dashboard")
  @ApiOperation({
    summary:
      "Thống kê Dashboard tổng hợp (trạng thái thiết bị, Work Order, top sự cố & vật tư)",
  })
  @ApiResponse({ status: 200, description: "Trả về dữ liệu tổng hợp Dashboard" })
  @ApiResponse({ status: 400, description: "Tham số ngày hoặc UUID không hợp lệ" })
  dashboard(@Query() q: ReportQuery) {
    return this.service.dashboard(q);
  }

  @Get("kpi/mttr-mtbf")
  @ApiOperation({
    summary:
      "Báo cáo chỉ số độ tin cậy MTTR, MTBF, Availability toàn hệ thống và từng thiết bị",
  })
  @ApiResponse({ status: 200, description: "Trả về summary và danh sách KPI phân trang" })
  @ApiResponse({ status: 400, description: "Tham số ngày, UUID hoặc phân trang không hợp lệ" })
  kpi(@Query() q: KpiReportQuery) {
    return this.service.kpi(q);
  }
}
