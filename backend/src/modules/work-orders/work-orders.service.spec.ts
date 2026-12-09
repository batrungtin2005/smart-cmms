import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { CreateWorkOrderDto } from "./dto/create-work-order.dto";
import {
  MyWorkOrdersQueryDto,
  QueryWorkOrdersDto,
} from "./dto/query-work-orders.dto";
import { WorkOrdersService } from "./work-orders.service";
import { WorkOrderStatus, WorkOrderType } from "./entities/work-order.enums";

describe("Work Order input and business rules", () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  const manager = {
    id: "00000000-0000-4000-8000-000000000001",
    role: { name: "MAINTENANCE_MANAGER" },
  };
  const technician = { ...manager, role: { name: "TECHNICIAN" } };
  const input = {
    assetId: "00000000-0000-4000-8000-000000000002",
    title: " Repair ",
    type: WorkOrderType.CORRECTIVE,
    breakdownTime: "2026-01-01T08:00:00+07:00",
  };
  const validateCreate = (value: unknown) =>
    pipe.transform(value, { type: "body", metatype: CreateWorkOrderDto });
  let transaction: jest.Mock;
  let service: WorkOrdersService;

  beforeEach(() => {
    transaction = jest.fn();
    service = new WorkOrdersService({} as any, { transaction } as any);
  });

  it("trims titles and rejects forged server-owned fields", async () => {
    expect((await validateCreate(input)).title).toBe("Repair");
    for (const property of [
      "createdById",
      "status",
      "workOrderCode",
      "downtimeHours",
      "assignedTechnicianId",
    ]) {
      await expect(
        validateCreate({ ...input, [property]: "forged" }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it.each([
    { title: "   " },
    { assetId: "invalid" },
    { type: null },
    { priority: "URGENT" },
    { breakdownTime: "2026-01-01T08:00:00" },
    { scheduledStartDate: "2026-02-30" },
    { estimatedCost: -1 },
    { estimatedCost: 1.234 },
  ])("rejects invalid creation input %j", async (patch) => {
    await expect(validateCreate({ ...input, ...patch })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it("validates pagination and prevents my-tasks assignee override", async () => {
    const result = await pipe.transform(
      { page: "2", limit: "5" },
      { type: "query", metatype: QueryWorkOrdersDto },
    );
    expect(result.page).toBe(2);
    for (const query of [{ page: "0" }, { limit: "101" }, { page: "1.5" }]) {
      await expect(
        pipe.transform(query, { type: "query", metatype: QueryWorkOrdersDto }),
      ).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(
      pipe.transform(
        { assignedTechnicianId: manager.id },
        { type: "query", metatype: MyWorkOrdersQueryDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("requires breakdown time for failure orders and rejects future times/reversed planned dates", async () => {
    await expect(
      service.create({ ...input, breakdownTime: undefined } as any, manager),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        { ...input, breakdownTime: "2999-01-01T00:00:00Z" } as any,
        manager,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.create(
        {
          ...input,
          scheduledStartDate: "2026-02-02",
          scheduledEndDate: "2026-02-01",
        } as any,
        manager,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("enforces manager privileges in the service as well as HTTP guards", async () => {
    await expect(
      service.create(input as any, technician),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.assign("id", { assignedTechnicianId: technician.id }, technician),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(() => service.findAll(new QueryWorkOrdersDto(), technician)).toThrow(
      ForbiddenException,
    );
    expect(transaction).not.toHaveBeenCalled();
  });

  it.each([
    WorkOrderStatus.IN_PROGRESS,
    WorkOrderStatus.ON_HOLD,
    WorkOrderStatus.COMPLETED,
    WorkOrderStatus.CLOSED,
    WorkOrderStatus.CANCELLED,
    WorkOrderStatus.REWORK_REQUIRED,
  ])("rejects assignment of %s orders", async (status) => {
    const lockedManager = { query: jest.fn().mockResolvedValue([]), findOne: jest.fn().mockResolvedValue({ status }) };
    transaction.mockImplementation((callback) => callback(lockedManager));
    await expect(
      service.assign("id", { assignedTechnicianId: technician.id }, manager),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(lockedManager.findOne).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ lock: { mode: "pessimistic_write" } }),
    );
  });

  it("normalizes Frontend filter defaults (ALL, empty strings, date-only bounds) in QueryWorkOrdersDto", async () => {
    const parsed = await pipe.transform(
      {
        page: "3",
        limit: "10",
        status: "ALL",
        priority: "high",
        type: "",
        assetId: "  ",
        scheduleId: "",
        search: "  AST-001  ",
        overdueOnly: "true",
        createdFrom: "2026-12-01",
        createdTo: "2026-12-09",
        sortBy: "priority",
        sortOrder: "asc",
      },
      { type: "query", metatype: QueryWorkOrdersDto },
    );

    expect(parsed).toMatchObject({
      page: 3,
      limit: 10,
      status: undefined,
      priority: "HIGH",
      type: undefined,
      assetId: undefined,
      scheduleId: undefined,
      search: "AST-001",
      overdueOnly: true,
      createdFrom: "2026-12-01",
      createdTo: "2026-12-09",
      sortBy: "priority",
      sortOrder: "ASC",
    });

    await expect(
      pipe.transform(
        { createdFrom: "2026-02-30" },
        { type: "query", metatype: QueryWorkOrdersDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform(
        { sortBy: "passwordHash" },
        { type: "query", metatype: QueryWorkOrdersDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("filters across asset fields, expands date bounds, and computes 1000-WO pagination metadata", async () => {
    const qb: any = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getManyAndCount: jest.fn().mockResolvedValue([[{ id: "wo-11" }], 1000]),
    };
    const woRepo = { createQueryBuilder: jest.fn().mockReturnValue(qb) };
    const listService = new WorkOrdersService(woRepo as any, { transaction } as any);

    const result = await listService.findAll(
      {
        page: 2,
        limit: 10,
        search: "100%_CNC",
        status: "ALL" as any,
        priority: "HIGH" as any,
        overdueOnly: true,
        createdFrom: "2026-12-01",
        createdTo: "2026-12-09",
        sortBy: "workOrderCode",
        sortOrder: "ASC",
      },
      manager,
    );

    expect(qb.andWhere).toHaveBeenCalledWith("wo.priority = :priority", {
      priority: "HIGH",
    });
    expect(qb.andWhere).not.toHaveBeenCalledWith(
      "wo.status = :status",
      expect.anything(),
    );
    expect(qb.andWhere).toHaveBeenCalledWith(
      "(wo.workOrderCode ILIKE :search OR wo.title ILIKE :search OR asset.assetCode ILIKE :search OR asset.name ILIKE :search)",
      { search: "%100\\%\\_CNC%" },
    );
    expect(qb.andWhere).toHaveBeenCalledWith("wo.createdAt >= :createdFrom", {
      createdFrom: "2026-12-01T00:00:00.000+07:00",
    });
    expect(qb.andWhere).toHaveBeenCalledWith("wo.createdAt <= :createdTo", {
      createdTo: "2026-12-09T23:59:59.999+07:00",
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining("wo.scheduledEndDate <"),
      expect.objectContaining({
        terminalStatuses: [WorkOrderStatus.CLOSED, WorkOrderStatus.CANCELLED],
      }),
    );
    expect(qb.orderBy).toHaveBeenCalledWith("wo.workOrderCode", "ASC");
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(result.meta).toEqual({
      total: 1000,
      page: 2,
      limit: 10,
      totalPages: 100,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it("rejects reversed createdFrom and createdTo date bounds", async () => {
    const woRepo = { createQueryBuilder: jest.fn() };
    const listService = new WorkOrdersService(woRepo as any, { transaction } as any);

    await expect(
      listService.findAll(
        {
          page: 1,
          limit: 10,
          createdFrom: "2026-12-10",
          createdTo: "2026-12-09",
        },
        manager,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(woRepo.createQueryBuilder).not.toHaveBeenCalled();
  });
});
