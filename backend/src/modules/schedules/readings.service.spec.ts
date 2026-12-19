import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { DataSource } from "typeorm";
import { RedisService } from "../../common/redis/redis.service";
import { Asset } from "../assets/entities/asset.entity";
import { WorkOrder } from "../work-orders/entities/work-order.entity";
import {
  AssetReading,
  AssetReadingSubmission,
} from "./entities/asset-reading.entity";
import { ReadingImport } from "./entities/reading-import.entity";
import { ScheduleTrigger } from "./entities/schedule-trigger.entity";
import * as excel from "./excel-readings";
import { ReadingsService } from "./readings.service";
import { ScheduleEngine } from "./schedule-engine.service";

const manager = { id: "manager", role: { name: "MAINTENANCE_MANAGER" } };
const technician = { id: "tech", role: { name: "TECHNICIAN" } };
const input = {
  assetId: "machine",
  parameter: "OPERATING_HOURS",
  measuredAt: "2025-01-02T01:00:00.000Z",
  value: 1501,
};

function meter(day: number, value: number) {
  return {
    id: "reading-" + day,
    assetId: input.assetId,
    parameter: input.parameter,
    measuredAt: new Date(Date.UTC(2025, 0, day, 1)),
    value,
    unit: "h",
    isCurrentVersion: true,
  };
}

function setup() {
  const asset = {
    id: input.assetId,
    assetCode: "A-1",
    isActive: true,
    status: "OPERATIONAL",
    operatingHours: 1500,
  };
  const history: ReturnType<typeof meter>[] = [];
  const openOrder = {
    where: jest.fn().mockReturnThis(),
    getExists: jest.fn().mockResolvedValue(true),
  };
  const triggers = {
    where: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
  };
  const importAssets = {
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([asset]),
  };
  const dbManager = {
    query: jest.fn(),
    existsBy: jest.fn().mockResolvedValue(true),
    getRepository: jest.fn((entity) => ({
      createQueryBuilder: () => {
        if (entity === WorkOrder) return openOrder;
        if (entity === ScheduleTrigger) return triggers;
        if (entity === Asset) return importAssets;
        throw new Error("Unexpected repository");
      },
    })),
    find: jest.fn(async (entity) => (entity === Asset ? [asset] : history)),
    findOne: jest
      .fn()
      .mockImplementation(async (entity) => (entity === Asset ? asset : null)),
    findOneBy: jest.fn().mockResolvedValue(null),
    findOneByOrFail: jest.fn().mockResolvedValue(meter(2, input.value)),
    create: jest.fn((_entity, data) => data),
    save: jest.fn(async (entity, data) => ({
      ...data,
      id: entity === AssetReadingSubmission ? "submission" : "saved",
    })),
    update: jest.fn(),
  };
  const db = {
    manager: dbManager,
    transaction: jest.fn((work) => work(dbManager)),
  };
  const engine = { evaluateAssets: jest.fn() };
  const redis = { delByPattern: jest.fn() };
  const service = new ReadingsService(
    db as unknown as DataSource,
    engine as unknown as ScheduleEngine,
    redis as unknown as RedisService,
  );
  return {
    service,
    dbManager,
    asset,
    history,
    openOrder,
    triggers,
    engine,
    redis,
  };
}

describe("ReadingsService.manual", () => {
  it("records the technician's reading, refreshes the meter and evaluates PM", async () => {
    const { service, dbManager, openOrder, engine, redis, asset } = setup();
    dbManager.findOne
      .mockResolvedValueOnce(asset)
      .mockResolvedValueOnce(meter(2, input.value));
    const result = await service.manual(input, technician);

    expect(openOrder.where).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        id: input.assetId,
        actor: technician.id,
        states: expect.arrayContaining(["IN_PROGRESS"]),
      }),
    );
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReadingSubmission,
      expect.objectContaining({
        source: "MANUAL",
        createdById: technician.id,
        assetId: input.assetId,
        importId: null,
      }),
    );
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReading,
      expect.objectContaining({
        submissionId: "submission",
        measuredAt: new Date(input.measuredAt),
        parameter: input.parameter,
        value: input.value,
        unit: "h",
      }),
    );
    expect(dbManager.update).toHaveBeenCalledWith(Asset, input.assetId, {
      operatingHours: 1501,
    });
    expect(redis.delByPattern).toHaveBeenCalledWith("assets:*");
    expect(engine.evaluateAssets).toHaveBeenCalledWith([input.assetId]);
    expect(result.evaluationStatus).toBe("SUCCEEDED");
  });

  it("denies a technician with only historical assignments", async () => {
    const { service, openOrder, dbManager } = setup();
    openOrder.getExists.mockResolvedValue(false);
    await expect(service.manual(input, technician)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(dbManager.save).not.toHaveBeenCalled();
  });

  it("rejects an unknown asset before saving", async () => {
    const { service, dbManager } = setup();
    dbManager.findOne.mockResolvedValueOnce(null);
    await expect(service.manual(input, manager)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(dbManager.save).not.toHaveBeenCalled();
  });

  it.each([
    { value: 1499 },
    { value: 1501.001 },
    { parameter: "VIBRATION", value: -1 },
    { measuredAt: "2999-01-01T00:00:00Z" },
  ])(
    "rejects invalid measurements %j without triggering PM",
    async (change) => {
      const { service, dbManager, engine } = setup();
      await expect(
        service.manual({ ...input, ...change }, manager),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dbManager.save).not.toHaveBeenCalled();
      expect(engine.evaluateAssets).not.toHaveBeenCalled();
    },
  );

  it("returns the existing decimal value on replay but requires a correction for a changed value", async () => {
    const { service, dbManager, history } = setup();
    const existing = meter(2, 1501);
    history.push(existing);
    dbManager.findOneBy.mockResolvedValue({ ...existing, value: "1501.0000" });
    expect((await service.manual(input, manager)).reading.id).toBe(existing.id);
    await expect(
      service.manual({ ...input, value: 1502 }, manager),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(dbManager.save).not.toHaveBeenCalled();
  });

  it("keeps the saved reading when PM evaluation requires a retry", async () => {
    const { service, engine } = setup();
    engine.evaluateAssets.mockRejectedValue(new Error("engine unavailable"));
    await expect(service.manual(input, manager)).resolves.toMatchObject({
      reading: { value: input.value },
      evaluationStatus: "FAILED_RETRY_BY_CRON",
    });
  });
});

describe("ReadingsService.correct", () => {
  const original = meter(2, 1500);
  const change = { value: 1495, reason: "  Meter transcription error  " };

  it("versions the evidence and keeps the latest meter when correcting an older reading", async () => {
    const { service, dbManager, history, triggers, engine, asset } = setup();
    const latest = meter(3, 1600);
    history.push(meter(1, 1400), original, latest);
    dbManager.findOneBy.mockResolvedValue(original);
    dbManager.findOne
      .mockResolvedValueOnce(asset)
      .mockResolvedValueOnce(latest);
    triggers.getMany.mockResolvedValue([{ workOrderId: "wo" }]);

    const result = await service.correct(original.id, change, manager);
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReadingSubmission,
      expect.objectContaining({
        source: "CORRECTION",
        notes: change.reason.trim(),
        createdById: manager.id,
      }),
    );
    expect(dbManager.update).toHaveBeenCalledWith(AssetReading, original.id, {
      isCurrentVersion: false,
    });
    expect(result.reading).toMatchObject({
      supersedesId: original.id,
      measuredAt: original.measuredAt,
      value: change.value,
      parameter: original.parameter,
      unit: "h",
      submissionId: "submission",
    });
    expect(dbManager.update).toHaveBeenCalledWith(Asset, asset.id, {
      operatingHours: 1600,
    });
    expect(result.affectedWorkOrderIds).toEqual(["wo"]);
    expect(dbManager.update).not.toHaveBeenCalledWith(
      WorkOrder,
      expect.anything(),
      expect.anything(),
    );
    expect(engine.evaluateAssets).toHaveBeenCalledWith([asset.id]);
  });

  it.each([1399, 1601])(
    "preserves both neighboring meter bounds for %i",
    async (value) => {
      const { service, dbManager, history } = setup();
      history.push(meter(1, 1400), original, meter(3, 1600));
      dbManager.findOneBy.mockResolvedValue(original);
      await expect(
        service.correct(original.id, { ...change, value }, manager),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dbManager.update).not.toHaveBeenCalled();
      expect(dbManager.save).not.toHaveBeenCalled();
    },
  );

  it("prevents a technician from correcting readings", async () => {
    const { service, dbManager } = setup();
    await expect(
      service.correct(original.id, change, technician),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(dbManager.findOneBy).not.toHaveBeenCalled();
  });

  it.each([
    { name: "missing", reading: null, error: NotFoundException },
    {
      name: "superseded",
      reading: { ...original, isCurrentVersion: false },
      error: ConflictException,
    },
  ])("refuses a $name reading", async ({ reading, error }) => {
    const { service, dbManager } = setup();
    dbManager.findOneBy.mockResolvedValue(reading);
    await expect(
      service.correct(original.id, change, manager),
    ).rejects.toBeInstanceOf(error);
    expect(dbManager.update).not.toHaveBeenCalled();
    expect(dbManager.save).not.toHaveBeenCalled();
  });
});

const row = {
  row: 2,
  assetCode: "A-1",
  measuredAt: input.measuredAt,
  temperature: 82.5,
  vibration: 0,
};

function previewBatch() {
  return Object.assign(new ReadingImport(), {
    id: "batch",
    createdById: manager.id,
    rows: [row],
    status: "PREVIEW",
    errors: [],
    expiresAt: new Date(Date.now() + 3600000),
    evaluationStatus: "NOT_STARTED",
  });
}

describe("ReadingsService.preview", () => {
  const file = Buffer.from("workbook");
  const filename = "readings.xlsx";
  // The Excel parser has its own workbook tests. Exercise the import workflow here.
  beforeEach(() => {
    jest
      .spyOn(excel, "parseReadingsExcel")
      .mockResolvedValue({ rows: [row], errors: [] });
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("stores only a 24-hour preview scoped to the uploader", async () => {
    const { service, dbManager, engine } = setup();
    const before = Date.now();
    const result = await service.preview(file, filename, manager);
    const day = 24 * 3600000;
    expect(result.expiresAt.getTime()).toBeGreaterThanOrEqual(before + day);
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + day);
    expect(dbManager.findOneBy).toHaveBeenCalledWith(ReadingImport, {
      checksum: expect.stringMatching(/^[a-f0-9]{64}$/),
      createdById: manager.id,
    });
    expect(dbManager.save).toHaveBeenCalledTimes(1);
    expect(dbManager.save).toHaveBeenCalledWith(
      ReadingImport,
      expect.objectContaining({
        filename,
        createdById: manager.id,
        status: "PREVIEW",
        rows: [row],
        errors: [],
      }),
    );
    expect(engine.evaluateAssets).not.toHaveBeenCalled();
  });

  it("retains parser errors with their row and column", async () => {
    const { service, dbManager } = setup();
    const errors = [
      { row: 3, column: "temperature", message: "Invalid number" },
    ];
    jest
      .mocked(excel.parseReadingsExcel)
      .mockResolvedValue({ rows: [row], errors });
    await expect(
      service.preview(file, filename, manager),
    ).resolves.toMatchObject({
      status: "PREVIEW",
      errors,
    });
    expect(dbManager.find).not.toHaveBeenCalled();
  });

  it("flags unknown machines and duplicate readings by source row", async () => {
    const { service } = setup();
    jest.mocked(excel.parseReadingsExcel).mockResolvedValue({
      rows: [row, { ...row, row: 3, assetCode: "missing" }, { ...row, row: 4 }],
      errors: [],
    });
    const result = await service.preview(file, filename, manager);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 3, column: "Mã thiết bị" }),
        expect.objectContaining({ row: 4, column: "temperature" }),
        expect.objectContaining({ row: 4, column: "vibration" }),
      ]),
    );
  });

  it("reuses a confirmed upload even under a different filename", async () => {
    const { service, dbManager } = setup();
    const previous = { ...previewBatch(), status: "CONFIRMED" };
    dbManager.findOneBy.mockResolvedValue(previous);
    await expect(
      service.preview(file, "renamed.xlsx", manager),
    ).resolves.toEqual(previous);
    expect(dbManager.save).not.toHaveBeenCalled();
  });

  it("refuses technicians before parsing the upload", async () => {
    const { service } = setup();
    await expect(
      service.preview(file, filename, technician),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(excel.parseReadingsExcel).not.toHaveBeenCalled();
  });
});

describe("ReadingsService.confirm", () => {
  function setupImport() {
    const fixture = setup();
    const { dbManager } = fixture;
    const batch = previewBatch();
    dbManager.findOne.mockImplementation(async (entity) =>
      entity === ReadingImport ? batch : null,
    );
    dbManager.findOneBy.mockResolvedValue(batch);
    dbManager.update.mockImplementation(async (entity, id, changes) => {
      if (entity === ReadingImport && id === batch.id)
        Object.assign(batch, changes);
    });
    return { ...fixture, batch };
  }

  it("confirms once, preserving Excel row provenance, units and zero vibration", async () => {
    const { service, dbManager, batch, asset, engine } = setupImport();
    const admin = { id: "admin", role: { name: "ADMIN" } };
    await expect(service.confirm(batch.id, admin)).resolves.toMatchObject({
      status: "CONFIRMED",
      confirmedAt: expect.any(Date),
      evaluationStatus: "SUCCEEDED",
    });
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReadingSubmission,
      expect.objectContaining({
        source: "EXCEL",
        importId: batch.id,
        rowNumber: 2,
        createdById: admin.id,
        assetId: asset.id,
      }),
    );
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReading,
      expect.objectContaining({
        parameter: "TEMPERATURE",
        unit: "°C",
        value: 82.5,
        submissionId: "submission",
      }),
    );
    expect(dbManager.save).toHaveBeenCalledWith(
      AssetReading,
      expect.objectContaining({
        parameter: "VIBRATION",
        unit: "mm/s RMS",
        value: 0,
        submissionId: "submission",
      }),
    );
    expect(dbManager.save).toHaveBeenCalledWith(
      ReadingImport,
      expect.objectContaining({
        id: batch.id,
        status: "CONFIRMED",
      }),
    );
    dbManager.save.mockClear();
    await service.confirm(batch.id, manager);
    expect(dbManager.save).not.toHaveBeenCalled();
    expect(engine.evaluateAssets).toHaveBeenCalledTimes(1);
    expect(engine.evaluateAssets).toHaveBeenCalledWith([asset.id]);
  });

  it.each([
    {
      name: "expired",
      patch: { expiresAt: new Date(0) },
      error: ConflictException,
    },
    {
      name: "invalid",
      patch: { errors: [{ row: 3, column: "vibration", message: "Invalid" }] },
      error: BadRequestException,
    },
    {
      name: "another manager's",
      patch: { createdById: "other" },
      error: NotFoundException,
    },
  ])(
    "refuses an $name preview without importing any rows",
    async ({ patch, error }) => {
      const { service, dbManager, batch, engine } = setupImport();
      Object.assign(batch, patch);
      await expect(service.confirm(batch.id, manager)).rejects.toBeInstanceOf(
        error,
      );
      expect(dbManager.save).not.toHaveBeenCalled();
      expect(engine.evaluateAssets).not.toHaveBeenCalled();
    },
  );

  it("revalidates the machine after preview and leaves a conflicting batch untouched", async () => {
    const { service, asset, batch, dbManager } = setupImport();
    asset.status = "DECOMMISSIONED";
    await expect(service.confirm(batch.id, manager)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(batch.status).toBe("PREVIEW");
    expect(dbManager.save).not.toHaveBeenCalled();
  });

  it("retries failed PM evaluation without writing the readings again", async () => {
    const { service, batch, engine, dbManager } = setupImport();
    engine.evaluateAssets.mockRejectedValueOnce(new Error("offline"));
    await expect(service.confirm(batch.id, manager)).resolves.toMatchObject({
      status: "CONFIRMED",
      evaluationStatus: "FAILED",
    });
    dbManager.save.mockClear();
    await expect(service.confirm(batch.id, manager)).resolves.toMatchObject({
      evaluationStatus: "SUCCEEDED",
      evaluationError: null,
    });
    expect(dbManager.save).not.toHaveBeenCalled();
    expect(engine.evaluateAssets).toHaveBeenCalledTimes(2);
  });
});
