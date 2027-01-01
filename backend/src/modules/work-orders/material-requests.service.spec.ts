import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { Part } from "../parts/entities/part.entity";
import {
  PartTransaction,
  TransactionType,
} from "../parts/entities/part-transaction.entity";
import { MaterialRequestItem } from "./entities/material-request-item.entity";
import {
  MaterialRequest,
  MaterialRequestStatus,
} from "./entities/material-request.entity";
import { WorkOrder } from "./entities/work-order.entity";
import { WorkOrderStatus } from "./entities/work-order.enums";
import { MaterialRequestsService } from "./material-requests.service";

describe("MaterialRequestsService.create", () => {
  const technician = { id: "tech", role: { name: "TECHNICIAN" } };
  const order = {
    id: "wo",
    assignedTechnicianId: technician.id,
    status: WorkOrderStatus.IN_PROGRESS,
  };
  const item = { partId: "abcdef01-0000-4000-8000-000000000001", quantity: 3 };
  const input = { items: [item], notes: "Replace damaged bearings" };

  function setup() {
    const manager = {
      findOne: jest.fn().mockResolvedValue(order),
      existsBy: jest.fn().mockResolvedValue(true),
      create: jest.fn((_entity, data) => data),
      save: jest.fn(async (entity, data) =>
        entity === MaterialRequest ? { ...data, id: "mr" } : data,
      ),
      update: jest.fn(),
      query: jest.fn(),
    };
    const transaction = jest.fn((work) => work(manager));
    const service = new MaterialRequestsService({
      transaction,
    } as unknown as DataSource);
    // Isolate request creation from the separate detail query.
    jest.spyOn(service, "detail").mockResolvedValue({
      id: "mr",
      items: [],
    } as MaterialRequest & { items: MaterialRequestItem[] });
    return { service, manager, transaction };
  }

  it.each([WorkOrderStatus.IN_PROGRESS, WorkOrderStatus.ON_HOLD])(
    "records a pending request on %s without issuing or reserving stock",
    async (status) => {
      const { service, manager } = setup();
      manager.findOne.mockResolvedValue({ ...order, status });
      await service.create(order.id, input, technician);

      expect(manager.existsBy).toHaveBeenCalledWith(Part, {
        id: item.partId,
        isActive: true,
      });
      expect(manager.save).toHaveBeenCalledWith(MaterialRequest, {
        workOrderId: order.id,
        requestedById: technician.id,
        status: MaterialRequestStatus.PENDING,
        notes: input.notes,
      });
      expect(manager.save).toHaveBeenCalledWith(MaterialRequestItem, [
        { ...item, requestId: "mr" },
      ]);
      expect(manager.save).toHaveBeenCalledTimes(2);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    },
  );

  it("uses the caller's transaction during offline sync", async () => {
    const { service, manager, transaction } = setup();
    await service.create(
      order.id,
      input,
      technician,
      manager as unknown as EntityManager,
    );
    expect(transaction).not.toHaveBeenCalled();
    expect(service.detail).toHaveBeenCalledWith("mr", technician, manager);
  });

  it("refuses warehouse staff and hides orders assigned to another technician", async () => {
    const { service, manager } = setup();
    await expect(
      service.create(order.id, input, {
        id: "keeper",
        role: { name: "WAREHOUSE_KEEPER" },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.create(order.id, input, {
        ...technician,
        id: "other",
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it.each([
    WorkOrderStatus.OPEN,
    WorkOrderStatus.ASSIGNED,
    WorkOrderStatus.COMPLETED,
    WorkOrderStatus.CLOSED,
    WorkOrderStatus.CANCELLED,
    WorkOrderStatus.REWORK_REQUIRED,
  ])("blocks requests while the order is %s", async (status) => {
    const { service, manager } = setup();
    manager.findOne.mockResolvedValue({ ...order, status });
    await expect(
      service.create(order.id, input, technician),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it("rejects a repeated part even when its UUID casing differs", async () => {
    const { service, manager } = setup();
    const duplicate = { ...item, partId: item.partId.toUpperCase() };
    await expect(
      service.create(order.id, { items: [item, duplicate] }, technician),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it("does not save a partial request if a later part is inactive or missing", async () => {
    const { service, manager } = setup();
    manager.existsBy.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const missing = { ...item, partId: "ffffffff-0000-4000-8000-000000000002" };
    await expect(
      service.create(order.id, { items: [item, missing] }, technician),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(manager.save).not.toHaveBeenCalled();
  });
});

describe("MaterialRequestsService.resolve", () => {
  const keeper = { id: "keeper", role: { name: "WAREHOUSE_KEEPER" } };
  const technician = { id: "tech", role: { name: "TECHNICIAN" } };

  function setup() {
    const order = {
      id: "wo",
      assignedTechnicianId: technician.id,
      status: WorkOrderStatus.IN_PROGRESS,
    };
    const request = Object.assign(new MaterialRequest(), {
      id: "mr",
      workOrderId: order.id,
      requestedById: technician.id,
      status: MaterialRequestStatus.PENDING,
    });
    const part = {
      id: "bearing",
      isActive: true,
      currentStock: 5,
      unitPrice: "12.35",
    };
    const item = Object.assign(new MaterialRequestItem(), {
      requestId: request.id,
      partId: part.id,
      quantity: 3,
    });
    const manager = {
      findOneBy: jest.fn().mockResolvedValue({ ...request }),
      findOne: jest.fn(async (entity) => {
        if (entity === WorkOrder) return order;
        if (entity === MaterialRequest) return request;
        if (entity === Part) return part;
        throw new Error("Unexpected entity");
      }),
      find: jest.fn().mockResolvedValue([item]),
      create: jest.fn((_entity, data) => data),
      update: jest.fn(),
      save: jest.fn(async (entity, data) =>
        entity === PartTransaction ? { ...data, id: "tx" } : data,
      ),
      query: jest.fn().mockResolvedValue([[], 1]),
    };
    const service = new MaterialRequestsService({
      transaction: (work) => work(manager),
    } as unknown as DataSource);
    jest.spyOn(service, "detail").mockImplementation(async () => ({
      ...request,
      items: [item],
    }));
    return { service, manager, request, order, part };
  }

  describe("approve", () => {
    it.each([
      { status: WorkOrderStatus.IN_PROGRESS, stock: 5, remaining: 2 },
      { status: WorkOrderStatus.ON_HOLD, stock: 3, remaining: 0 },
    ])(
      "issues stock once on $status and records its price and cost",
      async ({ status, stock, remaining }) => {
        const { service, manager, order, part } = setup();
        order.status = status;
        part.currentStock = stock;
        await service.resolve("mr", "approve", keeper);

        expect(manager.update).toHaveBeenCalledTimes(1);
        expect(manager.update).toHaveBeenCalledWith(Part, part.id, {
          currentStock: remaining,
        });
        expect(manager.save).toHaveBeenCalledWith(
          PartTransaction,
          expect.objectContaining({
            partId: part.id,
            workOrderId: order.id,
            transactionType: TransactionType.EXPORT,
            stockBefore: stock,
            stockAfter: remaining,
            quantity: 3,
            unitPrice: "12.35",
            referenceCode: "MR-mr",
            performedById: keeper.id,
          }),
        );
        expect(manager.save).toHaveBeenCalledWith(
          MaterialRequestItem,
          expect.objectContaining({
            transactionId: "tx",
            unitPrice: "12.35",
            requestId: "mr",
            partId: part.id,
          }),
        );
        expect(manager.query).toHaveBeenCalledWith(
          expect.stringMatching(/INSERT INTO work_order_parts/i),
          [order.id, part.id, 3, "12.35"],
        );
        expect(manager.query).toHaveBeenCalledWith(
          expect.stringMatching(
            /UPDATE work_orders.*actual_cost_parts.*total_actual_cost/is,
          ),
          [order.id],
        );
        expect(manager.save).toHaveBeenCalledWith(
          MaterialRequest,
          expect.objectContaining({
            status: MaterialRequestStatus.APPROVED,
            resolvedById: keeper.id,
            resolvedAt: expect.any(Date),
          }),
        );
      },
    );

    it.each([
      { isActive: true, currentStock: 2 },
      { isActive: false, currentStock: 5 },
    ])("refuses unavailable stock %j before writing", async (values) => {
      const { service, manager, part } = setup();
      Object.assign(part, values);
      await expect(
        service.resolve("mr", "approve", keeper),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    });

    it("rechecks the locked request when another approval wins the race", async () => {
      const { service, manager, request } = setup();
      // The initial lookup still sees PENDING, but the locked row has changed.
      request.status = MaterialRequestStatus.APPROVED;
      await expect(
        service.resolve("mr", "approve", keeper),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    });

    it("blocks issue after reassignment to another technician", async () => {
      const { service, manager, order } = setup();
      order.assignedTechnicianId = "replacement";
      await expect(
        service.resolve("mr", "approve", keeper),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.save).not.toHaveBeenCalled();
    });

    it("does not mark a request approved if the work order cost exceeds its limit", async () => {
      const { service, manager, request } = setup();
      manager.query.mockResolvedValueOnce([]).mockResolvedValueOnce([[], 0]);
      await expect(
        service.resolve("mr", "approve", keeper),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(request.status).toBe(MaterialRequestStatus.PENDING);
      expect(manager.save).not.toHaveBeenCalledWith(
        MaterialRequest,
        expect.anything(),
      );
    });
  });

  describe.each([
    {
      action: "reject" as const,
      actor: keeper,
      status: MaterialRequestStatus.REJECTED,
    },
    {
      action: "cancel" as const,
      actor: technician,
      status: MaterialRequestStatus.CANCELLED,
    },
  ])("$action", ({ action, actor, status }) => {
    it("records the decision and trimmed reason without issuing stock", async () => {
      const { service, manager } = setup();
      await service.resolve("mr", action, actor, "  Wrong bearing size  ");

      expect(manager.save).toHaveBeenCalledTimes(1);
      expect(manager.save).toHaveBeenCalledWith(
        MaterialRequest,
        expect.objectContaining({
          id: "mr",
          status,
          resolvedById: actor.id,
          resolvedAt: expect.any(Date),
          resolutionReason: "Wrong bearing size",
        }),
      );
      expect(manager.update).not.toHaveBeenCalled();
      expect(manager.query).not.toHaveBeenCalled();
    });

    it.each([
      { kind: "missing", reason: undefined },
      { kind: "blank", reason: "   " },
      { kind: "too long", reason: "x".repeat(1001) },
    ])("rejects a $kind reason", async ({ reason }) => {
      const { service, manager } = setup();
      await expect(
        service.resolve("mr", action, actor, reason),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it("cannot overwrite an approval made while waiting for the lock", async () => {
      const { service, manager, request } = setup();
      request.status = MaterialRequestStatus.APPROVED;
      await expect(
        service.resolve("mr", action, actor, "Wrong size"),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    });
  });

  it.each([
    { action: "reject" as const, actor: technician },
    { action: "approve" as const, actor: technician },
    { action: "cancel" as const, actor: keeper },
  ])(
    "forbids $actor.role.name from using $action",
    async ({ action, actor }) => {
      const { service, manager } = setup();
      await expect(
        service.resolve("mr", action, actor, "Wrong size"),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(manager.save).not.toHaveBeenCalled();
      expect(manager.update).not.toHaveBeenCalled();
    },
  );

  it("hides another technician's request when attempting to cancel it", async () => {
    const { service, manager } = setup();
    const other = { ...technician, id: "other-tech" };
    await expect(
      service.resolve("mr", "cancel", other, "Wrong size"),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(manager.save).not.toHaveBeenCalled();
  });
});

describe("MaterialRequestsService.list", () => {
  it("loads requestedBy and batched items with part details for each request", async () => {
    const requestRow = {
      id: "mr-1",
      workOrderId: "wo-1",
      status: MaterialRequestStatus.PENDING,
      requestedBy: { id: "tech-1", username: "ktv01", fullName: "KTV 01" },
      workOrder: { id: "wo-1", workOrderCode: "WO-001", title: "Sửa máy CNC" },
    };
    const itemRow = {
      id: "item-1",
      requestId: "mr-1",
      partId: "part-1",
      quantity: 2,
      part: {
        id: "part-1",
        partCode: "PRT-001",
        name: "Vòng bi SKF",
        unit: "Cái",
        currentStock: 5,
      },
    };
    const reqQb = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[requestRow], 1]),
    };
    const itemQb = {
      innerJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([itemRow]),
    };
    const database = {
      getRepository: jest.fn((entity) => ({
        createQueryBuilder: () =>
          entity === MaterialRequest ? reqQb : itemQb,
      })),
    };
    const service = new MaterialRequestsService(
      database as unknown as DataSource,
    );

    const result = await service.list(
      { page: 1, limit: 20 },
      { id: "keeper-1", role: { name: "WAREHOUSE_KEEPER" } },
    );

    expect(reqQb.leftJoin).toHaveBeenCalledWith(
      "request.requestedBy",
      "requestedBy",
    );
    expect(itemQb.where).toHaveBeenCalledWith(
      "item.requestId IN (:...requestIds)",
      { requestIds: ["mr-1"] },
    );
    expect(result.items).toEqual([{ ...requestRow, items: [itemRow] }]);
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });
});
