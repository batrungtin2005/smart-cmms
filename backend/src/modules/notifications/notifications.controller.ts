import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { PmPageDto } from "../schedules/dto/schedule.dto";
import { NotificationsService } from "./notifications.service";
@Controller("notifications")
@UseGuards(JwtAuthGuard)
@ApiTags("Notifications")
@ApiBearerAuth("JWT-auth")
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}
  @Get() list(@Query() q: PmPageDto, @CurrentUser() user: { id: string }) {
    return this.service.list(user.id, q.page, q.limit);
  }
  @Patch(":id/read") read(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: { id: string },
  ) {
    return this.service.read(id, user.id);
  }
}
