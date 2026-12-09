import {
  BadRequestException,
  ForbiddenException,
  ValidationPipe,
} from "@nestjs/common";
import { QuerySchedulesDto } from "./dto/schedule.dto";
import { ScheduleType } from "./entities/maintenance-schedule.entity";
import { addDays, localDate } from "./pm.types";
import { SchedulesService } from "./schedules.service";

describe("SchedulesService filtering, evaluation, and pagination", () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const manager = {
    id: "00000000-0000-4000-8000-000000000001",
    role: { name: "MAINTENANCE_MANAGER" },
  };
  const technician = {
    id: "00000000-0000-4000-8000-000000000002",
    role: { name: "TECHNICIAN" },
  };

  function createMockDb(rows: any[], total?: number) {
    const qb: any = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue(rows),
      getManyAndCount: jest.fn().mockResolvedValue([rows, total ?? rows.length]),
    };

    const openWoQb: any = {
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(null),
    };

    const managerMock: any = {
      findOne: jest.fn().mockResolvedValue(null),
      findOneBy: jest.fn().mockResolvedValue({ isActive: true, status: "OPERATIONAL" }),
      getRepository: jest.fn().mockReturnValue({
        createQueryBuilder: jest.fn().mockReturnValue(openWoQb),
      }),
    };

    const db: any = {
      manager: managerMock,
      getRepository: jest.fn().mockReturnValue({
        createQueryBuilder: jest.fn().mockReturnValue(qb),
        findAndCount: jest.fn().mockResolvedValue([[], 0]),
      }),
    };

    return { db, qb, openWoQb, managerMock };
  }

  it("normalizes Frontend filter defaults (ALL, empty strings, booleans) in QuerySchedulesDto", async () => {
    const parsed = await pipe.transform(
      {
        page: "2",
        limit: "10",
        search: "  CNC-01  ",
        assetId: "  ",
        scheduleType: "ALL",
        active: "ALL",
        priority: "high",
        state: "overdue",
        sortBy: "nextDueDate",
        sortOrder: "asc",
      },
      { type: "query", metatype: QuerySchedulesDto },
    );

    expect(parsed).toMatchObject({
      page: 2,
      limit: 10,
      search: "CNC-01",
      assetId: undefined,
      scheduleType: undefined,
      active: undefined,
      priority: "HIGH",
      state: "OVERDUE",
      sortBy: "nextDueDate",
      sortOrder: "ASC",
    });

    const activeTrue = await pipe.transform(
      { active: "1", scheduleType: "time_based" },
      { type: "query", metatype: QuerySchedulesDto },
    );
    expect(activeTrue.active).toBe("true");
    expect(activeTrue.scheduleType).toBe(ScheduleType.TIME_BASED);

    await expect(
      pipe.transform({ active: "maybe" }, { type: "query", metatype: QuerySchedulesDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ state: "UNKNOWN" }, { type: "query", metatype: QuerySchedulesDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform({ sortBy: "invalidField" }, { type: "query", metatype: QuerySchedulesDto }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("rejects non-manager actors", async () => {
    const { db } = createMockDb([]);
    const service = new SchedulesService(db);
    await expect(service.list(new QuerySchedulesDto(), technician)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("joins asset, filters by search/type/active/priority, attaches evaluation and pagination meta on GET /schedules", async () => {
    const today = localDate(new Date());
    const schedule = {
      id: "sched-1",
      scheduleCode: "PM-001",
      assetId: "asset-1",
      title: "Bảo dưỡng tháng",
      scheduleType: ScheduleType.TIME_BASED,
      intervalDays: 30,
      nextDueDate: addDays(today, -2),
      advanceNoticeDays: 3,
      isActive: true,
      asset: {
        id: "asset-1",
        assetCode: "AST-001",
        name: "Máy phay CNC",
        status: "OPERATIONAL",
        operatingHours: 120,
        isActive: true,
      },
    };
    const { db, qb } = createMockDb([schedule], 25);
    const service = new SchedulesService(db);

    const result = await service.list(
      {
        page: 2,
        limit: 10,
        search: "50%_CNC",
        scheduleType: "ALL" as any,
        active: "true",
        priority: "HIGH" as any,
        sortBy: "nextDueDate",
        sortOrder: "ASC",
      },
      manager,
    );

    expect(qb.leftJoin).toHaveBeenCalledWith("s.asset", "asset");
    expect(qb.addSelect).toHaveBeenCalledWith(
      expect.arrayContaining([
        "asset.id",
        "asset.assetCode",
        "asset.name",
        "asset.status",
        "asset.operatingHours",
        "asset.isActive",
      ]),
    );
    expect(qb.andWhere).not.toHaveBeenCalledWith("s.scheduleType = :type", expect.anything());
    expect(qb.andWhere).toHaveBeenCalledWith("s.isActive = :active", { active: true });
    expect(qb.andWhere).toHaveBeenCalledWith("s.priority = :priority", { priority: "HIGH" });
    expect(qb.andWhere).toHaveBeenCalledWith(
      "(s.scheduleCode ILIKE :search OR s.title ILIKE :search OR s.measurementLocation ILIKE :search OR asset.assetCode ILIKE :search OR asset.name ILIKE :search)",
      { search: "%50\\%\\_CNC%" },
    );
    expect(qb.orderBy).toHaveBeenCalledWith("s.nextDueDate", "ASC");
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(10);

    expect(result.items).toHaveLength(1);
    expect(result.items[0].asset.assetCode).toBe("AST-001");
    expect(result.items[0].evaluation).toMatchObject({
      state: "OVERDUE",
      due: true,
    });
    expect(result.meta).toEqual({
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it("evaluates before paginating on GET /schedules/due and includes DUE, OVERDUE, and UPCOMING only", async () => {
    const today = localDate(new Date());
    const baseAsset = {
      id: "asset-1",
      assetCode: "AST-001",
      name: "Máy nén khí",
      status: "OPERATIONAL",
      operatingHours: 100,
      isActive: true,
    };
    const rows = [
      {
        id: "s-not-due",
        assetId: "asset-1",
        scheduleType: ScheduleType.TIME_BASED,
        intervalDays: 30,
        nextDueDate: addDays(today, 20),
        advanceNoticeDays: 3,
        isActive: true,
        asset: baseAsset,
      },
      {
        id: "s-overdue",
        assetId: "asset-1",
        scheduleType: ScheduleType.TIME_BASED,
        intervalDays: 30,
        nextDueDate: addDays(today, -1),
        advanceNoticeDays: 3,
        isActive: true,
        asset: baseAsset,
      },
      {
        id: "s-upcoming",
        assetId: "asset-1",
        scheduleType: ScheduleType.TIME_BASED,
        intervalDays: 30,
        nextDueDate: addDays(today, 2),
        advanceNoticeDays: 3,
        isActive: true,
        asset: baseAsset,
      },
      {
        id: "s-due",
        assetId: "asset-1",
        scheduleType: ScheduleType.TIME_BASED,
        intervalDays: 30,
        nextDueDate: today,
        advanceNoticeDays: 3,
        isActive: true,
        asset: baseAsset,
      },
      {
        id: "s-disabled",
        assetId: "asset-1",
        scheduleType: ScheduleType.TIME_BASED,
        intervalDays: 30,
        nextDueDate: addDays(today, -5),
        advanceNoticeDays: 3,
        isActive: false,
        asset: baseAsset,
      },
    ];

    const { db } = createMockDb(rows);
    const service = new SchedulesService(db);

    const page1 = await service.list({ page: 1, limit: 2 } as QuerySchedulesDto, manager, true);
    expect(page1.items.map((x: any) => x.id)).toEqual(["s-overdue", "s-upcoming"]);
    expect(page1.meta).toEqual({
      total: 3,
      page: 1,
      limit: 2,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });

    const page2 = await service.list({ page: 2, limit: 2 } as QuerySchedulesDto, manager, true);
    expect(page2.items.map((x: any) => x.id)).toEqual(["s-due"]);
    expect(page2.meta).toEqual({
      total: 3,
      page: 2,
      limit: 2,
      totalPages: 2,
      hasNextPage: false,
      hasPrevPage: true,
    });

    const onlyOverdue = await service.list(
      { page: 1, limit: 10, state: "OVERDUE" } as QuerySchedulesDto,
      manager,
      false,
    );
    expect(onlyOverdue.items.map((x: any) => x.id)).toEqual(["s-overdue"]);
    expect(onlyOverdue.meta).toEqual({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });
});
