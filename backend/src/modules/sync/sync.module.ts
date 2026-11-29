import { Module } from "@nestjs/common";
import { WorkOrdersModule } from "../work-orders/work-orders.module";
import { SyncController } from "./sync.controller";
import { SyncService } from "./sync.service";
import { TypeOrmModule } from "@nestjs/typeorm";
import { SyncOperation } from "./sync-operation.entity";
@Module({
  imports: [WorkOrdersModule, TypeOrmModule.forFeature([SyncOperation])],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
