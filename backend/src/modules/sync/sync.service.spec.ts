import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  ValidationPipe,
} from "@nestjs/common";
import { SyncBatchDto } from "./sync.dto";
import { SyncService } from "./sync.service";
import { WorkOrder } from "../work-orders/entities/work-order.entity";
import { WorkOrderStatusHistory } from "../work-orders/entities/work-order-status-history.entity";
import { WorkOrderStatus } from "../work-orders/entities/work-order.enums";
import { MaterialRequestsService } from "../work-orders/material-requests.service";
import {
  MaterialRequest,
  MaterialRequestStatus,
} from "../work-orders/entities/material-request.entity";
import { MaterialRequestItem } from "../work-orders/entities/material-request-item.entity";
import { Part } from "../parts/entities/part.entity";
import {
  PartTransaction,
  TransactionType,
} from "../parts/entities/part-transaction.entity";

describe("SyncService (Unit Tests)", () => {
  const tech1 = {
    id: "00000000-0000-4000-8000-000000000001",
    role: { name: "TECHNICIAN" },
  };
  const tech2 = {
    id: "00000000-0000-4000-8000-000000000002",
    role: { name: "TECHNICIAN" },
  };
  const managerActor = {
    id: "00000000-0000-4000-8000-000000000003",
    role: { name: "MAINTENANCE_MANAGER" },
  };
  const warehouseActor = {
    id: "00000000-0000-4000-8000-000000000004",
    role: { name: "WAREHOUSE_KEEPER" },
  };
  const wo1Id = "10000000-0000-4000-8000-000000000001";
  const wo2Id = "10000000-0000-4000-8000-000000000002";
  const partId = "20000000-0000-4000-8000-000000000001";
  const opUuid1 = "30000000-0000-4000-8000-000000000001";
  const opUuid2 = "30000000-0000-4000-8000-000000000002";

  const nowMs = Date.now();
  const baseCreatedAt = new Date(nowMs - 3 * 3600 * 1000);
  const validOccurredAt = new Date(nowMs - 60 * 1000).toISOString();

  let transaction: jest.Mock;
  let orders: { changeStatus: jest.Mock; complete: jest.Mock };
  let materials: { create: jest.Mock; resolve: jest.Mock };
  let redis: { delByPattern: jest.Mock };
  let service: SyncService;

  const makeManager = (overrides: Record<string, any> = {}) => ({
    query: jest.fn().mockResolvedValue([]),
    findOne: jest.fn(),
    existsBy: jest.fn().mockResolvedValue(false),
    ...overrides,
  });

  const makeOperation = (overrides: Record<string, any> = {}) => ({
    operationUuid: opUuid1,
    type: "START_WORK_ORDER",
    targetId: wo1Id,
    occurredAt: validOccurredAt,
    expectedSequence: 1,
    payload: {},
    ...overrides,
  });

  beforeEach(() => {
    transaction = jest.fn();
    orders = {
      changeStatus: jest.fn(),
      complete: jest.fn(),
    };
    materials = {
      create: jest.fn(),
      resolve: jest.fn(),
    };
    redis = {
      delByPattern: jest.fn().mockResolvedValue(undefined),
    };
    service = new SyncService(
      { transaction } as any,
      orders as any,
      materials as any,
      redis as any,
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("Authorization & DTO validation", () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    it("rejects non-TECHNICIAN actors before starting a transaction", async () => {
      await expect(
        service.batch({ operations: [makeOperation()] } as any, managerActor),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(transaction).not.toHaveBeenCalled();
      expect(redis.delByPattern).not.toHaveBeenCalled();
    });

    it("validates SyncBatchDto array bounds, operation types, and unknown properties", async () => {
      const valid = await pipe.transform(
        { operations: [makeOperation()] },
        { type: "body", metatype: SyncBatchDto },
      );
      expect(valid.operations).toHaveLength(1);

      for (const invalid of [
        { operations: [] },
        { operations: [{ ...makeOperation(), type: "UNKNOWN_OP" }] },
        { operations: [{ ...makeOperation(), extraField: true }] },
        { operations: [{ ...makeOperation(), occurredAt: "2026-12-08T02:00:00" }] },
      ]) {
        await expect(
          pipe.transform(invalid, { type: "body", metatype: SyncBatchDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });
  });

  describe("Idempotency on duplicate operationUuid", () => {
    it("replays the stored result when the same technician retries with the same UUID (case-insensitive) and canonical payload", async () => {
      const storedEnvelope = {
        operationUuid: opUuid1,
        type: "PAUSE_WORK_ORDER",
        targetId: wo1Id,
        occurredAt: validOccurredAt,
        expectedSequence: 2,
        payload: { reason: "Waiting part", meta: { a: 1, b: 2 } },
      };
      const storedResult = {
        operationUuid: opUuid1,
        status: "SYNCED",
        retryable: false,
        targetId: wo1Id,
        sequence: 3,
        data: { workOrderId: wo1Id, status: WorkOrderStatus.ON_HOLD },
      };

      const m = makeManager({
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("SELECT user_id,payload,result FROM sync_operations")) {
            return [
              {
                user_id: tech1.id,
                payload: storedEnvelope,
                result: storedResult,
              },
            ];
          }
          return [];
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));

      // Retry with uppercase UUID and reordered payload keys
      const retryOp = {
        operationUuid: opUuid1.toUpperCase(),
        type: "PAUSE_WORK_ORDER",
        targetId: wo1Id,
        occurredAt: validOccurredAt,
        expectedSequence: 2,
        payload: { meta: { b: 2, a: 1 }, reason: "Waiting part" },
      };
      const response = await service.batch({ operations: [retryOp] } as any, tech1);

      expect(response.results).toEqual([
        {
          ...storedResult,
          replayed: true,
        },
      ]);
      expect(m.query).toHaveBeenCalledWith(
        "SELECT user_id,payload,result FROM sync_operations WHERE client_operation_uuid=$1",
        [opUuid1.toLowerCase()],
      );
      expect(orders.changeStatus).not.toHaveBeenCalled();
      expect(materials.create).not.toHaveBeenCalled();
      expect(
        m.query.mock.calls.some(([sql]) => sql.includes("INSERT INTO sync_operations")),
      ).toBe(false);
    });

    it("returns CONFLICT (IDEMPOTENCY_KEY_REUSED) when the same technician reuses an operationUuid with a different payload", async () => {
      const originalEnvelope = makeOperation({
        type: "START_WORK_ORDER",
        payload: {},
      });
      const m = makeManager({
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("SELECT user_id,payload,result FROM sync_operations")) {
            return [
              {
                user_id: tech1.id,
                payload: originalEnvelope,
                result: { operationUuid: opUuid1, status: "SYNCED" },
              },
            ];
          }
          return [];
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));

      const mutatedOp = makeOperation({
        type: "PAUSE_WORK_ORDER",
        payload: { reason: "Mutated payload" },
      });
      const response = await service.batch(
        { operations: [mutatedOp] } as any,
        tech1,
      );

      expect(response.results).toEqual([
        {
          operationUuid: opUuid1,
          status: "CONFLICT",
          code: "IDEMPOTENCY_KEY_REUSED",
          retryable: false,
        },
      ]);
      expect(orders.changeStatus).not.toHaveBeenCalled();
    });

    it("returns CONFLICT (IDEMPOTENCY_KEY_REUSED) when a different technician submits an already used operationUuid", async () => {
      const originalEnvelope = makeOperation();
      const m = makeManager({
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("SELECT user_id,payload,result FROM sync_operations")) {
            return [
              {
                user_id: tech1.id,
                payload: originalEnvelope,
                result: { operationUuid: opUuid1, status: "SYNCED" },
              },
            ];
          }
          return [];
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));

      const response = await service.batch(
        { operations: [originalEnvelope] } as any,
        tech2,
      );

      expect(response.results).toEqual([
        {
          operationUuid: opUuid1,
          status: "CONFLICT",
          code: "IDEMPOTENCY_KEY_REUSED",
          retryable: false,
        },
      ]);
      expect(orders.changeStatus).not.toHaveBeenCalled();
    });

    it("executes once and replays when the same operationUuid is sent twice in one batch", async () => {
      const receipts = new Map<string, any>();
      let historySeq = 1;

      const m = makeManager({
        query: jest.fn().mockImplementation(async (sql: string, params?: any[]) => {
          if (sql.includes("SELECT user_id,payload,result FROM sync_operations")) {
            const hit = receipts.get(params![0]);
            return hit ? [hit] : [];
          }
          if (sql.includes("INSERT INTO sync_operations")) {
            const [uuid, userId, , , payload, , result] = params!;
            receipts.set(uuid, { user_id: userId, payload, result });
          }
          return [];
        }),
        findOne: jest.fn().mockImplementation(async (entity: any) => {
          if (entity === WorkOrder) {
            return {
              id: wo1Id,
              assignedTechnicianId: tech1.id,
              status: WorkOrderStatus.ASSIGNED,
              createdAt: baseCreatedAt,
            };
          }
          if (entity === WorkOrderStatusHistory) {
            return { sequence: historySeq, createdAt: baseCreatedAt };
          }
          return null;
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));
      orders.changeStatus.mockImplementation(async () => {
        historySeq = 2;
        return { id: wo1Id, status: WorkOrderStatus.IN_PROGRESS };
      });

      const op = makeOperation({ expectedSequence: 1 });
      const response = await service.batch(
        { operations: [op, { ...op }] } as any,
        tech1,
      );

      expect(orders.changeStatus).toHaveBeenCalledTimes(1);
      expect(response.results).toEqual([
        {
          operationUuid: opUuid1,
          status: "SYNCED",
          retryable: false,
          targetId: wo1Id,
          sequence: 2,
          data: { workOrderId: wo1Id, status: WorkOrderStatus.IN_PROGRESS },
        },
        {
          operationUuid: opUuid1,
          status: "SYNCED",
          retryable: false,
          targetId: wo1Id,
          sequence: 2,
          data: { workOrderId: wo1Id, status: WorkOrderStatus.IN_PROGRESS },
          replayed: true,
        },
      ]);
      expect(redis.delByPattern).toHaveBeenCalledWith("assets:*");
    });
  });

  describe("Dependencies, sequence conflicts, and savepoint rollback", () => {
    it("returns DEPENDENCY_PENDING (retryable) when dependsOn receipt is missing", async () => {
      const m = makeManager();
      transaction.mockImplementation(async (cb) => cb(m));

      const op = makeOperation({
        expectedSequence: undefined,
        dependsOn: opUuid2,
      });
      const response = await service.batch({ operations: [op] } as any, tech1);

      expect(response.results[0]).toMatchObject({
        operationUuid: opUuid1,
        status: "FAILED",
        code: "DEPENDENCY_PENDING",
        retryable: true,
      });
    });

    it("returns CONFLICT (HTTP_409) and rolls back savepoint when expectedSequence is stale", async () => {
      const m = makeManager({
        findOne: jest.fn().mockImplementation(async (entity: any) => {
          if (entity === WorkOrder) {
            return {
              id: wo1Id,
              assignedTechnicianId: tech1.id,
              status: WorkOrderStatus.IN_PROGRESS,
              createdAt: baseCreatedAt,
            };
          }
          if (entity === WorkOrderStatusHistory) {
            return { sequence: 5, createdAt: baseCreatedAt };
          }
          return null;
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));

      const op = makeOperation({ expectedSequence: 1 });
      const response = await service.batch({ operations: [op] } as any, tech1);

      expect(response.results[0]).toMatchObject({
        operationUuid: opUuid1,
        status: "CONFLICT",
        code: "HTTP_409",
        retryable: false,
      });
      expect(m.query).toHaveBeenCalledWith("SAVEPOINT sync_action");
      expect(m.query).toHaveBeenCalledWith("ROLLBACK TO SAVEPOINT sync_action");
      expect(m.query).toHaveBeenCalledWith("RELEASE SAVEPOINT sync_action");
      expect(m.query).toHaveBeenCalledWith(
        expect.stringContaining("INSERT INTO sync_operations"),
        expect.arrayContaining([opUuid1, tech1.id, "START_WORK_ORDER", wo1Id]),
      );
    });

    it("returns TEMPORARY_FAILURE (retryable) when receipt persistence fails", async () => {
      jest
        .spyOn(Logger.prototype, "error")
        .mockImplementation(() => undefined);
      const m = makeManager({
        query: jest.fn().mockImplementation(async (sql: string) => {
          if (sql.includes("INSERT INTO sync_operations")) {
            throw new Error("DB connection lost");
          }
          return [];
        }),
        findOne: jest.fn().mockImplementation(async (entity: any) => {
          if (entity === WorkOrder) {
            return {
              id: wo1Id,
              assignedTechnicianId: tech1.id,
              status: WorkOrderStatus.ASSIGNED,
              createdAt: baseCreatedAt,
            };
          }
          if (entity === WorkOrderStatusHistory) {
            return { sequence: 1, createdAt: baseCreatedAt };
          }
          return null;
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));
      orders.changeStatus.mockResolvedValue({
        id: wo1Id,
        status: WorkOrderStatus.IN_PROGRESS,
      });

      const response = await service.batch(
        { operations: [makeOperation()] } as any,
        tech1,
      );

      expect(response.results[0]).toEqual({
        operationUuid: opUuid1,
        status: "FAILED",
        code: "TEMPORARY_FAILURE",
        retryable: true,
        error: "Retry the same UUID and payload",
      });
    });
  });

  describe("Two technicians exporting the last spare part in stock -> CONFLICT without negative stock", () => {
    it("allows both offline REQUEST_MATERIALS syncs as PENDING, then approves the first and rejects the second with ConflictException keeping currentStock at 0", async () => {
      const partState: Part = {
        id: partId,
        partCode: "PART-LAST-01",
        name: "Vòng bi cuối cùng",
        isActive: true,
        currentStock: 1,
        unitPrice: 150000,
      } as Part;

      const workOrders = new Map<string, WorkOrder>([
        [
          wo1Id,
          {
            id: wo1Id,
            assignedTechnicianId: tech1.id,
            status: WorkOrderStatus.IN_PROGRESS,
            createdAt: baseCreatedAt,
          } as WorkOrder,
        ],
        [
          wo2Id,
          {
            id: wo2Id,
            assignedTechnicianId: tech2.id,
            status: WorkOrderStatus.IN_PROGRESS,
            createdAt: baseCreatedAt,
          } as WorkOrder,
        ],
      ]);

      const requests = new Map<string, MaterialRequest>();
      const requestItems = new Map<string, MaterialRequestItem[]>();
      const partTransactions: PartTransaction[] = [];
      const syncReceipts = new Map<string, any>();
      let reqCounter = 0;

      const createStatefulManager = () => {
        const manager: any = {
          query: jest
            .fn()
            .mockImplementation(async (sql: string, params?: any[]) => {
              if (
                sql.includes("SELECT user_id,payload,result FROM sync_operations")
              ) {
                const hit = syncReceipts.get(params![0]);
                return hit ? [hit] : [];
              }
              if (sql.includes("INSERT INTO sync_operations")) {
                const [uuid, userId, , , payload, , result] = params!;
                syncReceipts.set(uuid, { user_id: userId, payload, result });
                return [];
              }
              if (sql.includes("UPDATE work_orders SET actual_cost_parts")) {
                return [[{ id: params![0] }], 1];
              }
              return [];
            }),
          findOne: jest
            .fn()
            .mockImplementation(async (entity: any, opts: any) => {
              const id = opts?.where?.id;
              if (entity === WorkOrder) return workOrders.get(id) ?? null;
              if (entity === WorkOrderStatusHistory) {
                return { sequence: 2, createdAt: baseCreatedAt };
              }
              if (entity === MaterialRequest) {
                const req = requests.get(id);
                return req ? { ...req } : null;
              }
              if (entity === Part) {
                return id === partState.id ? { ...partState } : null;
              }
              return null;
            }),
          findOneBy: jest.fn().mockImplementation(async (entity: any, where: any) => {
            if (entity === MaterialRequest) {
              const req = requests.get(where.id);
              return req ? { ...req } : null;
            }
            return null;
          }),
          find: jest.fn().mockImplementation(async (entity: any, opts: any) => {
            if (entity === MaterialRequestItem) {
              return (requestItems.get(opts.where.requestId) ?? []).map((item) => ({
                ...item,
              }));
            }
            return [];
          }),
          existsBy: jest.fn().mockImplementation(async (entity: any, where: any) => {
            if (entity === Part) {
              return where.id === partState.id && partState.isActive;
            }
            return false;
          }),
          create: jest.fn((_entity: any, data: any) => ({ ...data })),
          save: jest.fn().mockImplementation(async (entity: any, data: any) => {
            if (entity === MaterialRequest) {
              if (!data.id) {
                reqCounter += 1;
                data.id = `40000000-0000-4000-8000-00000000000${reqCounter}`;
              }
              requests.set(data.id, { ...data });
              return { ...data };
            }
            if (entity === MaterialRequestItem) {
              const items = Array.isArray(data) ? data : [data];
              if (items.length > 0) {
                requestItems.set(
                  items[0].requestId,
                  items.map((item) => ({ ...item })),
                );
              }
              return data;
            }
            if (entity === PartTransaction) {
              const tx = {
                ...data,
                id: `50000000-0000-4000-8000-00000000000${partTransactions.length + 1}`,
              };
              partTransactions.push(tx);
              return tx;
            }
            return data;
          }),
          update: jest.fn().mockImplementation(async (entity: any, id: string, patch: any) => {
            if (entity === Part && id === partState.id) {
              Object.assign(partState, patch);
            }
          }),
          getRepository: jest.fn().mockImplementation((entity: any) => {
            if (entity === MaterialRequestItem) {
              let targetRequestId = "";
              const qb: any = {
                innerJoin: jest.fn().mockReturnThis(),
                addSelect: jest.fn().mockReturnThis(),
                where: jest.fn((_clause: string, params: any) => {
                  targetRequestId = params.id;
                  return qb;
                }),
                orderBy: jest.fn().mockReturnThis(),
                getMany: jest.fn(async () =>
                  (requestItems.get(targetRequestId) ?? []).map((item) => ({
                    ...item,
                    part: { ...partState },
                  })),
                ),
              };
              return { createQueryBuilder: () => qb };
            }
            return {};
          }),
        };
        return manager;
      };

      const sharedDataSource: any = {
        transaction: jest.fn(async (cb) => cb(createStatefulManager())),
      };
      const realMaterials = new MaterialRequestsService(sharedDataSource);
      const realSync = new SyncService(
        sharedDataSource,
        orders as any,
        realMaterials,
        redis as any,
      );

      // Both technicians offline request the last 1 unit of partId
      const sync1 = await realSync.batch(
        {
          operations: [
            makeOperation({
              operationUuid: opUuid1,
              type: "REQUEST_MATERIALS",
              targetId: wo1Id,
              expectedSequence: 2,
              payload: { items: [{ partId, quantity: 1 }] },
            }),
          ],
        } as any,
        tech1,
      );
      const sync2 = await realSync.batch(
        {
          operations: [
            makeOperation({
              operationUuid: opUuid2,
              type: "REQUEST_MATERIALS",
              targetId: wo2Id,
              expectedSequence: 2,
              payload: { items: [{ partId, quantity: 1 }] },
            }),
          ],
        } as any,
        tech2,
      );

      expect(sync1.results[0]).toMatchObject({
        operationUuid: opUuid1,
        status: "SYNCED",
      });
      expect(sync2.results[0]).toMatchObject({
        operationUuid: opUuid2,
        status: "SYNCED",
      });
      expect(partState.currentStock).toBe(1);

      const req1Id = sync1.results[0].data.requestId;
      const req2Id = sync2.results[0].data.requestId;

      // Warehouse approves tech1's request -> succeeds and reduces stock 1 -> 0
      const approved = await realMaterials.resolve(
        req1Id,
        "approve",
        warehouseActor,
      );
      expect(approved.status).toBe(MaterialRequestStatus.APPROVED);
      expect(partState.currentStock).toBe(0);
      expect(partTransactions).toHaveLength(1);
      expect(partTransactions[0]).toMatchObject({
        partId,
        transactionType: TransactionType.EXPORT,
        quantity: 1,
        stockBefore: 1,
        stockAfter: 0,
      });

      // Warehouse attempts to approve tech2's request -> CONFLICT, stock stays 0 (never negative)
      await expect(
        realMaterials.resolve(req2Id, "approve", warehouseActor),
      ).rejects.toThrow(
        new ConflictException("Part is inactive or stock is insufficient"),
      );
      expect(partState.currentStock).toBe(0);
      expect(partTransactions).toHaveLength(1);
      expect(requests.get(req2Id)?.status).toBe(MaterialRequestStatus.PENDING);
    });

    it("returns CONFLICT (HTTP_409) in SyncService when a material/stock ConflictException occurs during sync dispatch", async () => {
      const m = makeManager({
        findOne: jest.fn().mockImplementation(async (entity: any) => {
          if (entity === WorkOrder) {
            return {
              id: wo2Id,
              assignedTechnicianId: tech2.id,
              status: WorkOrderStatus.IN_PROGRESS,
              createdAt: baseCreatedAt,
            };
          }
          if (entity === WorkOrderStatusHistory) {
            return { sequence: 2, createdAt: baseCreatedAt };
          }
          return null;
        }),
      });
      transaction.mockImplementation(async (cb) => cb(m));
      orders.complete.mockRejectedValue(
        new ConflictException(
          "Resolve or cancel pending material requests before completing the work order",
        ),
      );

      const op = makeOperation({
        operationUuid: opUuid2,
        type: "COMPLETE_WORK_ORDER",
        targetId: wo2Id,
        expectedSequence: 2,
        payload: { rootCause: "Worn bearing", solution: "Replaced" },
      });
      const response = await service.batch({ operations: [op] } as any, tech2);

      expect(response.results[0]).toEqual({
        operationUuid: opUuid2,
        status: "CONFLICT",
        code: "HTTP_409",
        error:
          "Resolve or cancel pending material requests before completing the work order",
        retryable: false,
      });
      expect(m.query).toHaveBeenCalledWith("ROLLBACK TO SAVEPOINT sync_action");
      expect(m.query).toHaveBeenCalledWith("RELEASE SAVEPOINT sync_action");
    });
  });
});
