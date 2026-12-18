import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from "@nestjs/common";
import { QuerySchedulesDto, ScheduleDto } from "./dto/schedule.dto";
import { MaintenanceSchedule, ScheduleType } from "./entities/maintenance-schedule.entity";
import { addDays, localDate } from "./pm.types";
import { SchedulesService } from "./schedules.service";

describe("SchedulesService", () => {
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

  describe("schedule lifecycle", () => {
    const config = Object.assign(new ScheduleDto(), {
      assetId: "machine",
      title: "Inspect bearings",
      scheduleType: ScheduleType.TIME_BASED,
      intervalDays: 30,
      nextDueDate: "2027-02-01",
    });
    const update = { ...config, intervalDays: 45, expectedRevision: 3 };

    function setup() {
      const { db, managerMock, openWoQb } = createMockDb([]);
      const current = {
        ...config,
        id: "pm",
        revision: 3,
        isActive: true,
        cycle: 4,
      };
      db.transaction = jest.fn((work) => work(managerMock));
      managerMock.query = jest.fn();
      managerMock.findOne.mockResolvedValue({
        id: config.assetId,
        status: "OPERATIONAL",
      });
      managerMock.findOneBy.mockResolvedValue(current);
      managerMock.create = jest.fn((_entity, values) => values);
      managerMock.save = jest.fn(async (_entity, values) => values);
      return {
        service: new SchedulesService(db),
        managerMock,
        openWoQb,
        current,
      };
    }

    it("creates a usage schedule with a zero starting threshold and records its creator", async () => {
      const { service, managerMock } = setup();
      const usage = Object.assign(new ScheduleDto(), {
        assetId: config.assetId,
        title: "  Change oil  ",
        scheduleType: ScheduleType.USAGE_BASED,
        intervalHours: 500,
        nextDueHours: 0,
      });
      await service.create(usage, manager);
      expect(managerMock.save).toHaveBeenCalledWith(
        MaintenanceSchedule,
        expect.objectContaining({
          title: "Change oil",
          scheduleCode: expect.stringMatching(/^PM-/),
          createdById: manager.id,
          intervalHours: 500,
          nextDueHours: 0,
          nextDueDate: null,
        }),
      );
    });

    it("blocks maintenance for a decommissioned asset", async () => {
      const { service, managerMock } = setup();
      managerMock.findOne.mockResolvedValue({ status: "DECOMMISSIONED" });
      await expect(service.create(config, manager)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it("rejects a second measurement location for the same machine and parameter", async () => {
      const { service, managerMock } = setup();
      const locations = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        getMany: jest
          .fn()
          .mockResolvedValue([{ measurementLocation: "Motor" }]),
      };
      managerMock.getRepository.mockReturnValue({
        createQueryBuilder: () => locations,
      });
      const condition = Object.assign(new ScheduleDto(), {
        assetId: config.assetId,
        title: config.title,
        scheduleType: ScheduleType.CONDITION_BASED,
        conditionParameter: "VIBRATION",
        conditionOperator: ">=",
        conditionThreshold: 5,
        maxReadingAgeMinutes: 30,
        cooldownMinutes: 60,
        measurementLocation: "Pump",
      });
      await expect(service.create(condition, manager)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it("advances the revision without resetting the PM cycle on update", async () => {
      const { service } = setup();
      await expect(
        service.update("pm", update, manager),
      ).resolves.toMatchObject({
        id: "pm",
        intervalDays: 45,
        revision: 4,
        cycle: 4,
        isActive: true,
      });
    });

    it.each([{ assetId: "other" }, { scheduleType: ScheduleType.USAGE_BASED }])(
      "prevents changing the schedule identity %j",
      async (change) => {
        const { service, managerMock } = setup();
        await expect(
          service.update("pm", { ...update, ...change }, manager),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(managerMock.save).not.toHaveBeenCalled();
      },
    );

    it("blocks a configuration change while the cycle has an open work order", async () => {
      const { service, managerMock, openWoQb } = setup();
      openWoQb.getOne.mockResolvedValue({ id: "open-wo" });
      await expect(
        service.update("pm", update, manager),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it.each([true, false])(
      "sets isActive to %s without changing the due date",
      async (isActive) => {
        const { service, current } = setup();
        current.isActive = !isActive;
        await expect(
          service.activation("pm", { isActive, expectedRevision: 3 }, manager),
        ).resolves.toMatchObject({
          isActive,
          revision: 4,
          cycle: 4,
          nextDueDate: config.nextDueDate,
        });
      },
    );

    it("rejects stale edits and toggles after a newer revision is saved", async () => {
      const { service, managerMock, current } = setup();
      current.revision = 4;
      await expect(
        service.update("pm", update, manager),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.activation(
          "pm",
          { isActive: false, expectedRevision: 3 },
          manager,
        ),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });

    it("reports missing schedules for both edits and activation", async () => {
      const { service, managerMock } = setup();
      managerMock.findOneBy.mockResolvedValue(null);
      await expect(
        service.update("pm", update, manager),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.activation(
          "pm",
          { isActive: true, expectedRevision: 3 },
          manager,
        ),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(managerMock.save).not.toHaveBeenCalled();
    });
  });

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
