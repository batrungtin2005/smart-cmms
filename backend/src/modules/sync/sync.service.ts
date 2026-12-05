import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  Optional,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { createHash } from "crypto";
import {
  WorkOrdersService,
  WorkOrderActor,
} from "../work-orders/work-orders.service";
import { MaterialRequestsService } from "../work-orders/material-requests.service";
import { WorkOrder } from "../work-orders/entities/work-order.entity";
import { WorkOrderStatusHistory } from "../work-orders/entities/work-order-status-history.entity";
import { WorkOrderStatus } from "../work-orders/entities/work-order.enums";
import { MaterialRequest } from "../work-orders/entities/material-request.entity";
import { CompleteWorkOrderDto } from "../work-orders/dto/complete-work-order.dto";
import {
  CreateMaterialRequestDto,
  MaterialRequestReasonDto,
} from "../work-orders/dto/material-request.dto";
import { lockPm } from "../schedules/pm.types";
import { RedisService } from "../../common/redis/redis.service";
import { SyncBatchDto, SyncOperationDto } from "./sync.dto";

function canonical(value: any): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object")
    return (
      "{" +
      Object.keys(value)
        .sort()
        .map((k) => JSON.stringify(k) + ":" + canonical(value[k]))
        .join(",") +
      "}"
    );
  return JSON.stringify(value);
}
const fingerprint = (value: any) =>
  createHash("sha256").update(canonical(value)).digest("hex");

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);
  constructor(
    private readonly db: DataSource,
    private readonly orders: WorkOrdersService,
    private readonly materials: MaterialRequestsService,
    @Optional() private readonly redis?: RedisService,
  ) {}

  async batch(dto: SyncBatchDto, actor: WorkOrderActor) {
    if (actor.role?.name !== "TECHNICIAN") throw new ForbiddenException();
    const results = [];
    // Deliberately sequential: dependency order is the submitted array order.
    for (const operation of dto.operations)
      results.push(await this.process(operation, actor));
    await this.redis?.delByPattern("assets:*");
    return { results };
  }

  private async validatePayload<T extends object>(
    type: new () => T,
    payload: object,
  ): Promise<T> {
    const dto = plainToInstance(type, payload);
    if (
      (
        await validate(dto, {
          whitelist: true,
          forbidNonWhitelisted: true,
          forbidUnknownValues: true,
        })
      ).length
    )
      throw new BadRequestException(
        "Invalid payload fields for operation type",
      );
    return dto;
  }

  private async process(op: SyncOperationDto, actor: WorkOrderActor) {
    const base = { operationUuid: op.operationUuid };
    try {
      return await this.db.transaction(async (m) => {
        await lockPm(m);
        const key = op.operationUuid.toLowerCase();
        const envelope = JSON.parse(JSON.stringify(op));
        const existing = (
          await m.query(
            "SELECT user_id,payload,result FROM sync_operations WHERE client_operation_uuid=$1",
            [key],
          )
        )[0];
        if (existing) {
          if (
            existing.user_id !== actor.id ||
            fingerprint(existing.payload) !== fingerprint(envelope)
          )
            return {
              ...base,
              status: "CONFLICT",
              code: "IDEMPOTENCY_KEY_REUSED",
              retryable: false,
            };
          return { ...existing.result, replayed: true };
        }
        const fail = (
          status: string,
          code: string,
          error: string,
          retryable = false,
        ) => ({ ...base, status, code, error, retryable });
        let expected = op.expectedSequence;
        if (op.dependsOn) {
          const dependency = (
            await m.query(
              "SELECT user_id,target_id,status,result,client_created_at FROM sync_operations WHERE client_operation_uuid=$1",
              [op.dependsOn],
            )
          )[0];
          if (!dependency)
            return fail(
              "FAILED",
              "DEPENDENCY_PENDING",
              "Send the dependency first, then retry this UUID",
              true,
            );
          if (
            dependency.user_id !== actor.id ||
            dependency.target_id !== op.targetId ||
            dependency.status !== "SYNCED"
          )
            return fail(
              "CONFLICT",
              "DEPENDENCY_FAILED",
              "Dependency must be successful and owned by this user on the same Work Order",
            );
          if (new Date(op.occurredAt) < dependency.client_created_at)
            return fail(
              "CONFLICT",
              "DEPENDENCY_TIME",
              "Operation cannot precede its dependency",
            );
          expected = dependency.result.sequence;
        }
        await m.query("SAVEPOINT sync_action");
        let result: any;
        try {
          if (expected == null)
            throw new BadRequestException(
              "expectedSequence or dependsOn is required",
            );
          const wo = await m.findOne(WorkOrder, {
            where: { id: op.targetId },
            lock: { mode: "pessimistic_write" },
          });
          if (!wo || wo.assignedTechnicianId !== actor.id)
            throw new ForbiddenException(
              "Work Order is unavailable or reassigned",
            );
          const last = await m.findOne(WorkOrderStatusHistory, {
            where: { workOrderId: wo.id },
            order: { sequence: "DESC" },
          });
          if ((last?.sequence ?? 0) !== expected)
            throw new ConflictException(
              "Work Order changed; reload detail before reconciling",
            );
          const time = new Date(op.occurredAt);
          if (time > new Date() || time < (last?.createdAt ?? wo.createdAt))
            throw new ConflictException(
              "Operation time is outside the current Work Order timeline",
            );
          const data = await this.dispatch(m, op, actor, time, wo.status);
          const current = await m.findOne(WorkOrderStatusHistory, {
            where: { workOrderId: wo.id },
            order: { sequence: "DESC" },
          });
          result = {
            ...base,
            status: "SYNCED",
            retryable: false,
            targetId: wo.id,
            sequence: current?.sequence ?? 0,
            data,
          };
        } catch (error) {
          await m.query("ROLLBACK TO SAVEPOINT sync_action");
          if (!(error instanceof HttpException) || error.getStatus() >= 500)
            throw error;
          result = fail(
            error.getStatus() === 400 ? "FAILED" : "CONFLICT",
            `HTTP_${error.getStatus()}`,
            error.message,
          );
        }
        await m.query("RELEASE SAVEPOINT sync_action");
        // Business mutation and receipt commit together. A DB failure leaves neither behind.
        await m.query(
          `INSERT INTO sync_operations (client_operation_uuid,user_id,operation_type,target_table,target_id,payload,status,result,error_message,client_created_at,processed_at)
          VALUES ($1,$2,$3,'work_orders',$4,$5,$6,$7,$8,$9,clock_timestamp())`,
          [
            key,
            actor.id,
            op.type,
            op.targetId,
            envelope,
            result.status,
            result,
            result.error ?? null,
            op.occurredAt,
          ],
        );
        return result;
      });
    } catch {
      this.logger.error(
        `Sync transaction failed for operation ${op.operationUuid}`,
      );
      return {
        ...base,
        status: "FAILED",
        code: "TEMPORARY_FAILURE",
        retryable: true,
        error: "Retry the same UUID and payload",
      };
    }
  }

  private async dispatch(
    m: EntityManager,
    op: SyncOperationDto,
    actor: WorkOrderActor,
    time: Date,
    status: WorkOrderStatus,
  ) {
    const p = op.payload;
    if (["START_WORK_ORDER", "RESUME_WORK_ORDER"].includes(op.type)) {
      if (Object.keys(p).length)
        throw new BadRequestException("Start/resume payload must be empty");
      if (op.type === "RESUME_WORK_ORDER" && status !== WorkOrderStatus.ON_HOLD)
        throw new ConflictException("Only paused work can resume");
      if (
        op.type === "START_WORK_ORDER" &&
        ![WorkOrderStatus.ASSIGNED, WorkOrderStatus.REWORK_REQUIRED].includes(
          status,
        )
      )
        throw new ConflictException("Work cannot start from its current state");
      const wo = await this.orders.changeStatus(
        op.targetId,
        { status: WorkOrderStatus.IN_PROGRESS },
        actor,
        m,
        time,
      );
      return { workOrderId: wo.id, status: wo.status };
    }
    if (op.type === "PAUSE_WORK_ORDER") {
      const dto = await this.validatePayload(MaterialRequestReasonDto, p);
      const wo = await this.orders.changeStatus(
        op.targetId,
        { status: WorkOrderStatus.ON_HOLD, reason: dto.reason },
        actor,
        m,
        time,
      );
      return { workOrderId: wo.id, status: wo.status };
    }
    if (op.type === "COMPLETE_WORK_ORDER") {
      const wo = await this.orders.complete(
        op.targetId,
        await this.validatePayload(CompleteWorkOrderDto, p),
        actor,
        m,
        time,
      );
      return { workOrderId: wo.id, status: wo.status };
    }
    if (op.type === "REQUEST_MATERIALS") {
      const request = await this.materials.create(
        op.targetId,
        await this.validatePayload(CreateMaterialRequestDto, p),
        actor,
        m,
      );
      return { requestId: request.id, status: request.status };
    }
    if (op.type === "CANCEL_MATERIAL_REQUEST") {
      const { requestId, requestOperationUuid, ...reason } = p;
      if (!!requestId === !!requestOperationUuid)
        throw new BadRequestException(
          "Provide requestId or requestOperationUuid",
        );
      const uuid = String(requestId ?? requestOperationUuid);
      if (
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          uuid,
        )
      )
        throw new BadRequestException("Invalid request reference");
      let id = requestId as string;
      if (requestOperationUuid) {
        const receipt = (
          await m.query(
            "SELECT result FROM sync_operations WHERE client_operation_uuid=$1 AND user_id=$2 AND target_id=$3 AND operation_type='REQUEST_MATERIALS' AND status='SYNCED'",
            [uuid, actor.id, op.targetId],
          )
        )[0];
        if (!receipt)
          throw new ConflictException(
            "Material request operation has not succeeded",
          );
        id = receipt.result.data.requestId;
      }
      if (
        !(await m.existsBy(MaterialRequest, {
          id,
          workOrderId: op.targetId,
          requestedById: actor.id,
        }))
      )
        throw new ForbiddenException("Request unavailable");
      const dto = await this.validatePayload(MaterialRequestReasonDto, reason);
      const request = await this.materials.resolve(
        id,
        "cancel",
        actor,
        dto.reason,
        m,
      );
      return { requestId: request.id, status: request.status };
    }
    throw new BadRequestException("Unsupported operation");
  }
}
