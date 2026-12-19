import { SyncModule } from "./sync.module";
import { ReportsModule } from "../reports/reports.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { NotificationsService } from "../notifications/notifications.service";
import { SchedulesModule } from "../schedules/schedules.module";
import { Asset } from "../assets/entities/asset.entity";
import { AssetsService } from "../assets/assets.service";
import { HistoryService } from "../history/history.service";
import { RedisService } from "../../common/redis/redis.service";
import { PartsModule } from "../parts/parts.module";
import "reflect-metadata";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { hash } from "bcrypt";
import { Test } from "@nestjs/testing";
import { TypeOrmModule } from "@nestjs/typeorm";
import { randomUUID } from "crypto";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";
import { Client } from "pg";
import request = require("supertest");
import { DataSource } from "typeorm";
import { HttpExceptionFilter } from "../../common/filters/http-exception.filter";
import { TransformInterceptor } from "../../common/interceptors/transform.interceptor";
import { Role } from "../auth/entities/role.entity";
import { User } from "../auth/entities/user.entity";
import { AuthModule } from "../auth/auth.module";
import { AssetHistory, MaintenanceEventType } from "../history/entities/asset-history.entity";
import { Location } from "../locations/entities/location.entity";
import { AssetPartBom } from "../parts/entities/asset-part-bom.entity";
import { PartTransaction } from "../parts/entities/part-transaction.entity";
import { Part } from "../parts/entities/part.entity";
import { WorkOrdersModule } from "../work-orders/work-orders.module";

// Explicit opt-in: creates a uniquely named test schema and drops only that schema.
const postgresDescribe =
  process.env.RUN_POSTGRES_TESTS === "1" ? describe : describe.skip;
postgresDescribe("SV03 Sync Reports Notifications HTTP + PostgreSQL", () => {
  jest.setTimeout(60000);
  let app: INestApplication;
  let adminClient: Client;
  let database: DataSource;
  const schema = `cmms_sv03_test_${randomUUID().replace(/-/g, "")}`;
  const jwtSecret = randomUUID();
  const ids = {
    admin: randomUUID(),
    manager: randomUUID(),
    tech: randomUUID(),
    otherTech: randomUUID(),
    inactive: randomUUID(),
    warehouse: randomUUID(),
    asset: randomUUID(),
    inactiveAsset: randomUUID(),
  };
  const tokens: Record<string, string> = {};
  const password = randomUUID();

  beforeAll(async () => {
    const backend = resolve(__dirname, "../../..");
    const env: Record<string, string> = {};
    for (const file of [
      resolve(backend, ".env"),
      resolve(backend, "../.env"),
    ]) {
      if (!existsSync(file)) continue;
      for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
        const match = line.match(/^\s*(DB_[A-Z_]+)\s*=\s*(.*?)\s*$/);
        if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
      }
    }
    Object.assign(env, process.env);
    const connection = {
      host: env.DB_HOST || "localhost",
      port: Number(env.DB_PORT || 5432),
      user: env.DB_USERNAME || "postgres",
      password: env.DB_PASSWORD,
      database: env.DB_NAME || "smart_cmms_db",
      connectionTimeoutMillis: 5000,
    };
    adminClient = new Client(connection);
    await adminClient.connect();
    await adminClient.query("BEGIN");
    await adminClient.query(`CREATE SCHEMA "${schema}"`);
    await adminClient.query(`SET LOCAL search_path TO "${schema}", public`);
    await adminClient.query(
      readFileSync(resolve(backend, "src/database/smart_cmms_db.sql"), "utf8"),
    );
    const migration = readFileSync(
      resolve(
        backend,
        "src/database/migrations/20261128_sv03_sync_reports_notifications.sql",
      ),
      "utf8",
    )
      .replace(/^BEGIN;$/m, "")
      .replace(/^COMMIT;$/m, "");
    await adminClient.query(migration);
    await adminClient.query(migration);
    await adminClient.query("COMMIT");

    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          ignoreEnvVars: true,
          load: [() => ({ JWT_SECRET: jwtSecret })],
        }),
        TypeOrmModule.forRoot({
          type: "postgres",
          host: connection.host,
          port: connection.port,
          username: connection.user,
          password: connection.password,
          database: connection.database,
          schema,
          extra: {
            options: `-c search_path=${schema},public`,
            application_name: schema,
          },
          synchronize: false,
          autoLoadEntities: true,
          retryAttempts: 1,
          // WorkOrder/WorkOrderPart/MaintenanceSchedule must come from the real module registration.
          entities: [
            Role,
            Location,
            Part,
            PartTransaction,
            AssetHistory,
            AssetPartBom,
          ],
        }),
        TypeOrmModule.forFeature([User, AssetHistory, Asset]),
        AuthModule,
        WorkOrdersModule,
        SyncModule,
        ReportsModule,
        NotificationsModule,
        SchedulesModule,
        PartsModule,
      ],
      providers: [
        AssetsService,
        HistoryService,
        {
          provide: RedisService,
          useValue: { delByPattern: jest.fn().mockResolvedValue(undefined) },
        },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix("api/v1");
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    app.useGlobalInterceptors(new TransformInterceptor());
    // Insert the test admin before the real AuthModule bootstrap checks for it.
    database = app.get(DataSource);
    const passwordHash = await hash(password, 4);
    const roles = {
      admin: "ADMIN",
      manager: "MAINTENANCE_MANAGER",
      tech: "TECHNICIAN",
      otherTech: "TECHNICIAN",
      inactive: "TECHNICIAN",
      warehouse: "WAREHOUSE_KEEPER",
    };
    for (const [key, role] of Object.entries(roles)) {
      await database.query(
        "INSERT INTO users (id, role_id, username, email, full_name, password_hash, is_active) SELECT $1, id, $2, $3, $2, $4, $5 FROM roles WHERE name = $6",
        [
          ids[key],
          key,
          `${key}@test.invalid`,
          passwordHash,
          key !== "inactive",
          role,
        ],
      );
    }
    await app.init();
    for (const [key, role] of Object.entries(roles)) {
      if (key === "inactive") continue;
      const username = key === "manager" ? "manager@test.invalid" : key;
      const login = await api()
        .post("/api/v1/auth/login")
        .send({ username, password })
        .expect(200);
      const { user, accessToken } = login.body.data;
      expect(user).toMatchObject({ id: ids[key], role: { name: role } });
      expect(user).not.toHaveProperty("passwordHash");
      expect(accessToken).toEqual(expect.any(String));
      tokens[key] = accessToken;
    }
    await database.query(
      "INSERT INTO assets (id, asset_code, name, category, is_active) VALUES ($1, 'WO-TEST-A', 'Test asset', 'test', true), ($2, 'WO-TEST-INACTIVE', 'Inactive', 'test', false)",
      [ids.asset, ids.inactiveAsset],
    );
  });

  afterAll(async () => {
    try {
      if (app) await app.close();
    } finally {
      if (adminClient) {
        await adminClient.query("ROLLBACK");
        // Generated identifier is validated before destructive cleanup; never target public.
        if (!/^cmms_sv03_test_[a-f0-9]{32}$/.test(schema))
          throw new Error("Unsafe test schema");
        await adminClient.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
        await adminClient.end();
      }
    }
  });

  const api = () => request(app.getHttpServer());
  const base = "/api/v1/work-orders";
  const auth = (key: string) => `Bearer ${tokens[key]}`;

  const assigned = async (assignedTechnicianId = ids.tech) => {
    const assetId = randomUUID();
    await database.query(
      "INSERT INTO assets (id,asset_code,name,category) VALUES ($1,$2,'Sync test','test')",
      [assetId, `SYNC-${assetId}`],
    );
    const wo = (
      await api()
        .post(base)
        .set("Authorization", auth("manager"))
        .send({
          assetId,
          title: "Offline test",
          type: "PREVENTIVE",
          scheduledEndDate: "2026-01-01",
        })
        .expect(201)
    ).body.data;
    const result = (
      await api()
        .patch(`${base}/${wo.id}/assign`)
        .set("Authorization", auth("manager"))
        .send({ assignedTechnicianId })
        .expect(200)
    ).body.data;
    // Controlled historical timeline, leaving room for real offline reported timestamps.
    await database.query(
      "UPDATE work_order_status_history SET created_at=clock_timestamp()-interval '3 hours' WHERE work_order_id=$1",
      [wo.id],
    );
    return { ...result, assetId };
  };
  const operation = (
    wo: any,
    type = "START_WORK_ORDER",
    payload: object = {},
    extra: object = {},
  ) => ({
    operationUuid: randomUUID(),
    targetId: wo.id,
    type,
    payload,
    occurredAt: new Date(Date.now() - 2 * 3600000).toISOString(),
    expectedSequence: wo.syncSequence,
    ...extra,
  });
  const sync = (operations: any[], actor = "tech") =>
    api()
      .post("/api/v1/sync/batch")
      .set("Authorization", auth(actor))
      .send({ operations });
  const detail = async (id: string) =>
    (
      await api()
        .get(`${base}/${id}`)
        .set("Authorization", auth("manager"))
        .expect(200)
    ).body.data;

  describe("Manager and mobile corrective maintenance workflow", () => {
    it("requires the username field for email login and refuses disabled accounts", async () => {
      await api()
        .post("/api/v1/auth/login")
        .send({ email: "manager@test.invalid", password })
        .expect(400);
      await api()
        .post("/api/v1/auth/login")
        .send({ username: "inactive", password })
        .expect(401);
      const profile = await api()
        .get("/api/v1/auth/me")
        .set("Authorization", auth("manager"))
        .expect(200);
      expect(profile.body.data).toMatchObject({
        id: ids.manager,
        role: { name: "MAINTENANCE_MANAGER" },
      });
      expect(profile.body.data).not.toHaveProperty("passwordHash");
    });

    // ApiSyncGateway sends one operation per request, including dependent actions.
    async function sendMobile(op: { operationUuid: string; targetId: string }) {
      const response = await sync([op]).expect(200);
      expect(response.body.data.results).toHaveLength(1);
      const [receipt] = response.body.data.results;
      expect(receipt).toMatchObject({
        operationUuid: op.operationUuid,
        retryable: expect.any(Boolean),
      });
      if (receipt.status === "SYNCED") {
        expect(receipt.targetId).toBe(op.targetId);
        expect(Number.isInteger(receipt.sequence)).toBe(true);
        expect(receipt.sequence).toBeGreaterThanOrEqual(0);
      }
      return receipt;
    }

    async function startRepair() {
      const assetId = randomUUID();
      await database.query(
        `INSERT INTO assets (id,asset_code,name,category,operating_hours)
         VALUES ($1,$2,'Compressor','test',1200)`,
        [assetId, `E2E-${assetId}`],
      );
      const now = Date.now();
      const hoursAgo = (hours: number) =>
        new Date(now - hours * 3600000).toISOString();
      const created = await api()
        .post(base)
        .set("Authorization", auth("manager"))
        .send({
          assetId,
          type: "CORRECTIVE",
          title: "Repair compressor",
          breakdownTime: hoursAgo(6),
        })
        .expect(201);
      const wo = created.body.data;
      expect(wo).toMatchObject({ status: "OPEN", createdById: ids.manager });
      await api()
        .patch(`${base}/${wo.id}/assign`)
        .set("Authorization", auth("manager"))
        .send({ assignedTechnicianId: ids.tech })
        .expect(200);

      const tasks = await api()
        .get(`${base}/my-tasks`)
        .query({ search: wo.workOrderCode, page: 1, limit: 20 })
        .set("Authorization", auth("tech"))
        .expect(200);
      expect(tasks.body.data.items).toMatchObject([
        { id: wo.id, status: "ASSIGNED", assignedTechnicianId: ids.tech },
      ]);
      const mobile = await api()
        .get(`${base}/${wo.id}`)
        .set("Authorization", auth("tech"))
        .expect(200);
      const { syncSequence } = mobile.body.data;
      expect(syncSequence).toBe(wo.syncSequence + 1);
      // Move the fixture's initial timeline back to allow elapsed offline hours.
      await database.query(
        "UPDATE work_orders SET created_at=$2 WHERE id=$1",
        [wo.id, hoursAgo(6)],
      );
      await database.query(
        `UPDATE work_order_status_history SET created_at =
           CASE WHEN to_status='OPEN' THEN $2::timestamptz ELSE $3::timestamptz END
         WHERE work_order_id=$1`,
        [wo.id, hoursAgo(6), hoursAgo(5)],
      );
      const start = operation(mobile.body.data, "START_WORK_ORDER", {}, {
        occurredAt: hoursAgo(4),
      });
      const receipt = await sendMobile(start);
      expect(receipt).toMatchObject({
        status: "SYNCED",
        sequence: syncSequence + 1,
        data: { workOrderId: wo.id, status: "IN_PROGRESS" },
      });
      return { id: wo.id as string, assetId, hoursAgo, start, receipt };
    }

    it("delivers the assigned repair and safely replays a mobile start after a lost response", async () => {
      const { id, start, receipt } = await startRepair();
      expect(await sendMobile(start)).toEqual({ ...receipt, replayed: true });
      expect(await detail(id)).toMatchObject({
        status: "IN_PROGRESS",
        syncSequence: receipt.sequence,
        startTime: start.occurredAt,
      });
      await api()
        .get(`${base}/${id}`)
        .set("Authorization", auth("otherTech"))
        .expect(404);
    });

    function followUp(
      previous: { operationUuid: string; targetId: string },
      type: string,
      occurredAt: string,
      payload: object = {},
    ) {
      return {
        operationUuid: randomUUID(),
        targetId: previous.targetId,
        dependsOn: previous.operationUuid,
        type,
        occurredAt,
        payload,
      };
    }

    const repair = {
      rootCause: "Worn bearings",
      solution: "Replaced both bearings",
      completionNotes: null,
    };
    const verify = (id: string, decision = "ACCEPT", actor = "manager") =>
      api()
        .patch(`${base}/${id}/verify`)
        .set("Authorization", auth(actor))
        .send({
          decision,
          verificationNotes:
            decision === "ACCEPT" ? "Passed" : "Still vibrating",
        });

    async function report(
      assetId: string,
      endpoint: "dashboard" | "kpi/mttr-mtbf",
    ) {
      const result = await api()
        .get(`/api/v1/reports/${endpoint}`)
        .set("Authorization", auth("manager"))
        .query({ assetId })
        .expect(200);
      return result.body.data;
    }

    it("blocks premature completion, issues stock once and closes a synced repair", async () => {
      const { id, assetId, hoursAgo, start, receipt } = await startRepair();
      const partId = randomUUID();
      await database.query(
        `INSERT INTO parts (id,part_code,name,category,current_stock,unit_price)
         VALUES ($1,$2,'Bearing','test',3,12.35)`,
        [partId, `P-${partId}`],
      );
      const stock = async () =>
        (
          await database.query("SELECT current_stock FROM parts WHERE id=$1", [
            partId,
          ])
        )[0].current_stock;
      const requestParts = followUp(start, "REQUEST_MATERIALS", hoursAgo(3), {
        items: [{ partId, quantity: 2 }],
        notes: null,
      });
      const pending = await sendMobile(requestParts);
      expect(pending).toMatchObject({
        status: "SYNCED",
        sequence: receipt.sequence,
        data: { status: "PENDING", requestId: expect.any(String) },
      });
      expect(await sendMobile(requestParts)).toEqual({
        ...pending,
        replayed: true,
      });
      const early = followUp(
        requestParts,
        "COMPLETE_WORK_ORDER",
        hoursAgo(2),
        repair,
      );
      const conflict = await sendMobile(early);
      expect(conflict).toMatchObject({
        status: "CONFLICT",
        code: "HTTP_409",
        retryable: false,
      });
      expect((await detail(id)).status).toBe("IN_PROGRESS");
      expect(await stock()).toBe(3);
      expect((await report(assetId, "dashboard")).topConsumedParts).toEqual([]);

      const approve = (role: string) =>
        api()
          .patch(`/api/v1/material-requests/${pending.data.requestId}/approve`)
          .set("Authorization", auth(role));
      await approve("tech").expect(403);
      const approved = (await approve("warehouse").expect(200)).body.data;
      expect(approved).toMatchObject({
        status: "APPROVED",
        resolvedById: ids.warehouse,
        items: [{ partId, quantity: 2, transactionId: expect.any(String) }],
      });
      await approve("warehouse").expect(409);
      expect(await stock()).toBe(1);
      expect(
        await database.query(
          "SELECT id, stock_before, stock_after FROM part_transactions WHERE work_order_id=$1",
          [id],
        ),
      ).toEqual([
        {
          id: approved.items[0].transactionId,
          stock_before: 3,
          stock_after: 1,
        },
      ]);

      // A terminal conflict stays terminal. Reconcile with fresh detail and a new UUID.
      expect(await sendMobile(early)).toEqual({ ...conflict, replayed: true });
      const refreshed = await api()
        .get(`${base}/${id}`)
        .set("Authorization", auth("tech"))
        .expect(200);
      const complete = operation(
        refreshed.body.data,
        "COMPLETE_WORK_ORDER",
        repair,
        {
          occurredAt: new Date().toISOString(),
        },
      );
      const done = await sendMobile(complete);
      expect(done).toMatchObject({
        status: "SYNCED",
        sequence: receipt.sequence + 1,
        data: { status: "COMPLETED" },
      });
      await verify(id, "ACCEPT", "tech").expect(403);
      const closed = (await verify(id).expect(200)).body.data;
      expect(closed).toMatchObject({
        status: "CLOSED",
        verifiedById: ids.manager,
        actualCostParts: "24.70",
        rootCause: repair.rootCause,
        solution: repair.solution,
      });
      expect(await sendMobile(complete)).toEqual({ ...done, replayed: true });
      expect((await detail(id)).status).toBe("CLOSED");
      expect(await stock()).toBe(1);
      const dashboard = await report(assetId, "dashboard");
      expect(dashboard).toMatchObject({
        totalWorkOrders: 1,
        workOrderStatus: [{ status: "CLOSED", count: 1 }],
        topConsumedParts: [{ id: partId, quantity: 2, cost: 24.7 }],
        topFailureAssets: [{ asset_id: assetId, failures: 1 }],
      });
      const history = await database
        .getRepository(AssetHistory)
        .findBy({ workOrderId: id });
      expect(history).toMatchObject([
        {
          performedById: ids.tech,
          costParts: "24.70",
          partsReplaced: [{ partId, quantity: 2, totalPrice: 24.7 }],
        },
      ]);
    });

    it("requires a fresh mobile sequence to restart a rejected repair", async () => {
      const { id, assetId, start, hoursAgo } = await startRepair();
      const complete = followUp(
        start,
        "COMPLETE_WORK_ORDER",
        hoursAgo(1),
        repair,
      );
      const done = await sendMobile(complete);
      expect(done.status).toBe("SYNCED");
      const rejected = (await verify(id, "REJECT").expect(200)).body.data;
      expect(rejected).toMatchObject({
        status: "REWORK_REQUIRED",
        verifiedById: null,
        completedTime: null,
      });
      expect((await report(assetId, "kpi/mttr-mtbf")).summary).toMatchObject({
        totalFailures: 0,
        mttrHours: null,
        mtbfHours: null,
        quality: "NO_FAILURES",
      });
      const stale = operation(
        rejected,
        "START_WORK_ORDER",
        {},
        {
          expectedSequence: done.sequence,
          occurredAt: new Date().toISOString(),
        },
      );
      expect(await sendMobile(stale)).toMatchObject({
        status: "CONFLICT",
        code: "HTTP_409",
      });
      const latest = await api()
        .get(`${base}/${id}`)
        .set("Authorization", auth("tech"))
        .expect(200);
      const restart = operation(
        latest.body.data,
        "START_WORK_ORDER",
        {},
        {
          occurredAt: new Date().toISOString(),
        },
      );
      expect(await sendMobile(restart)).toMatchObject({
        status: "SYNCED",
        data: { status: "IN_PROGRESS" },
      });
      const redo = followUp(
        restart,
        "COMPLETE_WORK_ORDER",
        new Date().toISOString(),
        {
          ...repair,
          solution: "Realigned shaft",
        },
      );
      expect((await sendMobile(redo)).status).toBe("SYNCED");
      expect((await verify(id).expect(200)).body.data).toMatchObject({
        status: "CLOSED",
        solution: "Realigned shaft",
        startTime: start.occurredAt,
      });
      expect((await report(assetId, "kpi/mttr-mtbf")).summary).toMatchObject({
        totalFailures: 1,
        mtbfHours: 1200,
      });
    });

    it("counts an accepted offline repair once and excludes hold time from MTTR", async () => {
      const { id, assetId, start, hoursAgo } = await startRepair();
      const history = app.get(HistoryService);
      await history.recordEventHistory({
        assetId,
        eventType: MaintenanceEventType.BREAKDOWN,
        title: "Previous failure",
        breakdownTime: new Date(hoursAgo(48)),
        actualRepairTimeHours: 4,
        downtimeHours: 7,
      });
      const pause = followUp(start, "PAUSE_WORK_ORDER", hoursAgo(3), {
        reason: "Waiting for access",
      });
      const resume = followUp(pause, "RESUME_WORK_ORDER", hoursAgo(2));
      const complete = followUp(
        resume,
        "COMPLETE_WORK_ORDER",
        hoursAgo(1),
        repair,
      );
      for (const event of [pause, resume, complete]) {
        expect((await sendMobile(event)).status).toBe("SYNCED");
      }
      // Breakdown at -6h, work at -4h and completion at -1h, including 1h on hold.
      expect(await detail(id)).toMatchObject({
        status: "COMPLETED",
        actualRepairTimeHours: "2.00",
        downtimeHours: "5.00",
      });
      const records = () =>
        database.getRepository(AssetHistory).findBy({ workOrderId: id });
      expect(await records()).toHaveLength(0);
      expect((await report(assetId, "kpi/mttr-mtbf")).summary).toMatchObject({
        totalFailures: 1,
        mttrHours: 4,
        mtbfHours: 1200,
      });

      await verify(id).expect(200);
      await verify(id).expect(409);
      expect(await sendMobile(complete)).toMatchObject({
        status: "SYNCED",
        replayed: true,
      });
      expect(await records()).toMatchObject([
        {
          assetId,
          isFailureCounted: true,
          performedById: ids.tech,
          actualRepairTimeHours: "2.00",
          downtimeHours: "5.00",
          repairStartTime: new Date(start.occurredAt),
          repairEndTime: new Date(complete.occurredAt),
        },
      ]);
      const expected = {
        totalFailures: 2,
        totalRepairTimeHours: 6,
        totalDowntimeHours: 12,
        operatingHours: 1200,
        mttrHours: 3,
        mtbfHours: 600,
        quality: "CALCULATED",
      };
      const kpi = await report(assetId, "kpi/mttr-mtbf");
      expect(kpi.items).toMatchObject([{ assetId, ...expected }]);
      expect(kpi.summary).toMatchObject(expected);
      expect(await history.calculateMetricsForAsset(assetId)).toMatchObject(
        expected,
      );
      const [asset] = await database.query(
        `SELECT status,total_failures,cached_mttr_hours,cached_mtbf_hours
         FROM assets WHERE id=$1`,
        [assetId],
      );
      expect(asset).toMatchObject({
        status: "OPERATIONAL",
        total_failures: 2,
        cached_mttr_hours: "3.00",
        cached_mtbf_hours: "600.00",
      });
    });
  });

  it("requires JWT/technician role, validates envelope and refuses an unauthorized Work Order", async () => {
    const wo = await assigned();
    const op = operation(wo);
    await api()
      .post("/api/v1/sync/batch")
      .send({ operations: [op] })
      .expect(401);
    await sync([op], "manager").expect(403);
    await sync([{ ...op, unexpected: true }]).expect(400);
    const denied = (await sync([op], "otherTech").expect(200)).body.data
      .results[0];
    expect(denied.status).toBe("CONFLICT");
    expect((await detail(wo.id)).status).toBe("ASSIGNED");
  });

  it("commits a UUID exactly once under concurrency and returns its receipt after a lost response", async () => {
    const wo = await assigned();
    const op = operation(wo);
    const responses = await Promise.all([
      sync([op]).expect(200),
      sync([op]).expect(200),
    ]);
    expect(
      responses.every((r) => r.body.data.results[0].status === "SYNCED"),
    ).toBe(true);
    expect(
      responses.some((r) => r.body.data.results[0].replayed === true),
    ).toBe(true);
    expect((await detail(wo.id)).syncSequence).toBe(wo.syncSequence + 1);
    expect(
      (
        await database.query(
          "SELECT count(*) FROM sync_operations WHERE client_operation_uuid=$1",
          [op.operationUuid],
        )
      )[0].count,
    ).toBe("1");
    expect(
      (
        await sync([
          {
            ...op,
            type: "PAUSE_WORK_ORDER",
            payload: { reason: "Changed request" },
          },
        ]).expect(200)
      ).body.data.results[0].code,
    ).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(
      (await sync([op], "otherTech").expect(200)).body.data.results[0].code,
    ).toBe("IDEMPOTENCY_KEY_REUSED");
  });

  it("processes ordered dependencies and uses reported offline timestamps for repair duration", async () => {
    const wo = await assigned();
    const start = operation(wo);
    const complete = operation(
      wo,
      "COMPLETE_WORK_ORDER",
      { rootCause: "PM", solution: "Done" },
      {
        dependsOn: start.operationUuid,
        occurredAt: new Date(Date.now() - 3600000).toISOString(),
      },
    );
    const response = (await sync([start, complete]).expect(200)).body.data
      .results;
    expect(response.map((r) => r.status)).toEqual(["SYNCED", "SYNCED"]);
    const current = await detail(wo.id);
    expect(current.status).toBe("COMPLETED");
    expect(Number(current.actualRepairTimeHours)).toBeCloseTo(1, 2);
    await sync([start, complete]).expect(200);
    expect((await detail(wo.id)).syncSequence).toBe(wo.syncSequence + 2);
  });

  it("keeps material requests pending without stock deduction and resolves offline request references", async () => {
    const wo = await assigned(),
      partId = randomUUID();
    await database.query(
      "INSERT INTO parts (id,part_code,name,category,current_stock) VALUES ($1,$2,'Test part','test',1)",
      [partId, `P-${partId}`],
    );
    const start = operation(wo);
    const material = operation(
      wo,
      "REQUEST_MATERIALS",
      { items: [{ partId, quantity: 2 }] },
      { dependsOn: start.operationUuid },
    );
    const cancel = operation(
      wo,
      "CANCEL_MATERIAL_REQUEST",
      { requestOperationUuid: material.operationUuid, reason: "Not needed" },
      { dependsOn: material.operationUuid },
    );
    const results = (await sync([start, material, cancel]).expect(200)).body
      .data.results;
    expect(results.map((r) => r.status)).toEqual([
      "SYNCED",
      "SYNCED",
      "SYNCED",
    ]);
    expect(results[1].data.status).toBe("PENDING");
    expect(results[2].data.status).toBe("CANCELLED");
    expect(
      (
        await database.query("SELECT current_stock FROM parts WHERE id=$1", [
          partId,
        ])
      )[0].current_stock,
    ).toBe(1);
    expect(
      await database.query(
        "SELECT id FROM part_transactions WHERE part_id=$1",
        [partId],
      ),
    ).toHaveLength(0);
  });

  it("rejects the second concurrent approval with 409 CONFLICT without negative stock when two technicians sync requests for the last part", async () => {
    const wo1 = await assigned(ids.tech);
    const wo2 = await assigned(ids.otherTech);
    const partId = randomUUID();
    await database.query(
      "INSERT INTO parts (id,part_code,name,category,current_stock) VALUES ($1,$2,'Last part','test',1)",
      [partId, `LAST-${partId}`],
    );
    const start1 = operation(wo1);
    const req1 = operation(
      wo1,
      "REQUEST_MATERIALS",
      { items: [{ partId, quantity: 1 }] },
      { dependsOn: start1.operationUuid },
    );
    const start2 = operation(wo2);
    const req2 = operation(
      wo2,
      "REQUEST_MATERIALS",
      { items: [{ partId, quantity: 1 }] },
      { dependsOn: start2.operationUuid },
    );
    const [res1, res2] = await Promise.all([
      sync([start1, req1], "tech").expect(200),
      sync([start2, req2], "otherTech").expect(200),
    ]);
    const request1Id = res1.body.data.results[1].data.requestId;
    const request2Id = res2.body.data.results[1].data.requestId;

    const approvals = await Promise.all([
      api()
        .patch(`/api/v1/material-requests/${request1Id}/approve`)
        .set("Authorization", auth("warehouse")),
      api()
        .patch(`/api/v1/material-requests/${request2Id}/approve`)
        .set("Authorization", auth("warehouse")),
    ]);
    expect(approvals.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      (
        await database.query("SELECT current_stock FROM parts WHERE id=$1", [
          partId,
        ])
      )[0].current_stock,
    ).toBe(0);
    expect(
      await database.query(
        "SELECT stock_before, stock_after FROM part_transactions WHERE part_id=$1",
        [partId],
      ),
    ).toEqual([{ stock_before: 1, stock_after: 0 }]);
  });

  it("detects stale/reassigned work, isolates invalid actions and rejects reversed/future timestamps", async () => {
    const wo = await assigned();
    const start = operation(wo);
    const bad = operation(wo, "COMPLETE_WORK_ORDER", {
      rootCause: "bad",
      solution: "bad",
      parts: [],
    });
    const results = (await sync([bad, start]).expect(200)).body.data.results;
    expect(results.map((r) => r.status)).toEqual(["FAILED", "SYNCED"]);
    expect(
      (
        await sync([
          operation(wo, "PAUSE_WORK_ORDER", { reason: "Pause" }),
        ]).expect(200)
      ).body.data.results[0].status,
    ).toBe("CONFLICT");
    const current = await detail(wo.id);
    for (const time of [
      new Date(Date.now() + 60000),
      new Date(Date.now() - 4 * 3600000),
    ]) {
      expect(
        (
          await sync([
            operation(
              current,
              "PAUSE_WORK_ORDER",
              { reason: "Pause" },
              { occurredAt: time.toISOString() },
            ),
          ]).expect(200)
        ).body.data.results[0].status,
      ).toBe("CONFLICT");
    }
    const other = await assigned();
    const pending = operation(other);
    await api()
      .patch(`${base}/${other.id}/assign`)
      .set("Authorization", auth("manager"))
      .send({ assignedTechnicianId: ids.otherTech })
      .expect(200);
    expect(
      (await sync([pending]).expect(200)).body.data.results[0].status,
    ).toBe("CONFLICT");
  });

  it("can retry an unmet dependency and rolls back business writes if receipt persistence fails", async () => {
    const wo = await assigned();
    const start = operation(wo);
    const pause = operation(
      wo,
      "PAUSE_WORK_ORDER",
      { reason: "Waiting" },
      { dependsOn: start.operationUuid },
    );
    expect(
      (await sync([pause]).expect(200)).body.data.results[0],
    ).toMatchObject({ code: "DEPENDENCY_PENDING", retryable: true });
    await database.query(
      "ALTER TABLE sync_operations ADD CONSTRAINT test_receipt_failure CHECK(false) NOT VALID",
    );
    try {
      expect(
        (await sync([start]).expect(200)).body.data.results[0],
      ).toMatchObject({ status: "FAILED", retryable: true });
      expect((await detail(wo.id)).status).toBe("ASSIGNED");
      expect(
        await database.query(
          "SELECT id FROM sync_operations WHERE client_operation_uuid=$1",
          [start.operationUuid],
        ),
      ).toHaveLength(0);
    } finally {
      await database.query(
        "ALTER TABLE sync_operations DROP CONSTRAINT test_receipt_failure",
      );
    }
    expect(
      (await sync([start, pause]).expect(200)).body.data.results.map(
        (r) => r.status,
      ),
    ).toEqual(["SYNCED", "SYNCED"]);
  });

  it("enforces manager report access and validated date ranges", async () => {
    await api().get("/api/v1/reports/dashboard").expect(401);
    await api()
      .get("/api/v1/reports/dashboard")
      .set("Authorization", auth("tech"))
      .expect(403);
    for (const q of [
      { from: "2026-01-01" },
      { from: "2026-02-30", to: "2026-03-01" },
      { from: "2026-03-01", to: "2026-01-01" },
    ]) {
      await api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query(q)
        .expect(400);
    }
  });

  it("reports measured period hours, excludes planned PM, returns null when meter coverage is missing", async () => {
    const wo = await assigned();
    await database.query("UPDATE assets SET operating_hours=1000 WHERE id=$1", [
      wo.assetId,
    ]);
    for (const [type, failure, hours] of [
      ["CORRECTIVE_REPAIR", true, 2],
      ["CORRECTIVE_REPAIR", true, 4],
      ["PREVENTIVE_MAINTENANCE", false, 50],
    ]) {
      await database.query(
        `INSERT INTO asset_maintenance_history(asset_id,event_type,title,is_failure_counted,actual_repair_time_hours,breakdown_time,status_after)
        VALUES ($1,$2,'KPI test',$3,$4,'2026-01-15T00:00:00+07:00','OPERATIONAL')`,
        [wo.assetId, type, failure, hours],
      );
    }
    const get = () =>
      api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query({ assetId: wo.assetId, from: "2026-01-01", to: "2026-02-01" });
    const missing = (await get().expect(200)).body.data;
    expect(missing.items[0]).toMatchObject({
      totalFailures: 2,
      mttrHours: 3,
      mtbfHours: null,
      quality: "MISSING_METER_BOUNDARIES",
    });
    for (const [value, date] of [
      [100, "2026-01-01T00:00:00+07:00"],
      [300, "2026-02-01T00:00:00+07:00"],
    ]) {
      const sub = (
        await database.query(
          "INSERT INTO asset_reading_submissions(asset_id,created_by_id,measured_at,source) VALUES ($1,$2,$3,'MANUAL') RETURNING id",
          [wo.assetId, ids.manager, date],
        )
      )[0];
      await database.query(
        "INSERT INTO asset_readings(asset_id,submission_id,parameter,value,unit,measured_at) VALUES ($1,$2,'OPERATING_HOURS',$3,'h',$4)",
        [wo.assetId, sub.id, value, date],
      );
    }
    const measured = (await get().expect(200)).body.data;
    expect(measured.items[0]).toMatchObject({
      operatingHours: 200,
      mttrHours: 3,
      mtbfHours: 100,
      quality: "CALCULATED",
    });
    expect(measured.summary.mtbfHours).toBe(100);
    const life = (
      await api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query({ assetId: wo.assetId })
        .expect(200)
    ).body.data;
    expect(life.items[0].mtbfHours).toBe(500);
    const empty = (
      await api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query({ assetId: randomUUID() })
        .expect(200)
    ).body.data;
    expect(empty.items).toEqual([]);
    expect(empty.summary.mtbfHours).toBeNull();
  });

  it("updates the KPI cache when new cumulative readings arrive", async () => {
    const wo = await assigned();
    await database.query(
      "INSERT INTO asset_maintenance_history(asset_id,event_type,title,is_failure_counted,actual_repair_time_hours,status_after) VALUES ($1,'CORRECTIVE_REPAIR','Failure',true,4,'OPERATIONAL')",
      [wo.assetId],
    );
    const r = await api()
      .post("/api/v1/readings")
      .set("Authorization", auth("manager"))
      .send({
        assetId: wo.assetId,
        parameter: "OPERATING_HOURS",
        value: 200,
        measuredAt: new Date().toISOString(),
      })
      .expect(201);
    expect(r.body.data.reading.id).toBeDefined();
    const cache = (
      await database.query(
        "SELECT cached_mtbf_hours,cached_mttr_hours FROM assets WHERE id=$1",
        [wo.assetId],
      )
    )[0];
    expect(Number(cache.cached_mtbf_hours)).toBe(200);
    expect(Number(cache.cached_mttr_hours)).toBe(4);
    expect(
      (await app.get(HistoryService).calculateMetricsForAsset(wo.assetId))
        .mtbfHours,
    ).toBe(200);
  });

  it("keeps event-history cache and Reports consistent, including zero failures", async () => {
    const wo = await assigned();
    await database.query('UPDATE assets SET operating_hours=120 WHERE id=$1', [wo.assetId]);
    const history = app.get(HistoryService);
    expect((await history.calculateMetricsForAsset(wo.assetId)).mtbfHours).toBeNull();
    await history.recordEventHistory({ assetId: wo.assetId, eventType: MaintenanceEventType.BREAKDOWN,
      title: 'External failure event', actualRepairTimeHours: 3, isFailureCounted: true });
    const cache = (await database.query('SELECT cached_mtbf_hours,cached_mttr_hours FROM assets WHERE id=$1',[wo.assetId]))[0];
    expect(Number(cache.cached_mtbf_hours)).toBe(120);
    expect(Number(cache.cached_mttr_hours)).toBe(3);
    const report = (await api().get('/api/v1/reports/kpi/mttr-mtbf').set('Authorization',auth('manager')).query({assetId:wo.assetId}).expect(200)).body.data.items[0];
    const direct = await history.calculateMetricsForAsset(wo.assetId);
    expect(report.mttrHours).toBe(direct.mttrHours);
    expect(report.mtbfHours).toBe(direct.mtbfHours);
  });

  it("creates deduplicated overdue inbox alerts, scopes reads and resolves completed obligations", async () => {
    const wo = await assigned();
    const alerts = app.get(NotificationsService);
    await Promise.all([alerts.sweep(), alerts.sweep()]);
    const rows = await database.query(
      "SELECT id,user_id FROM notifications WHERE ref_id=$1",
      [wo.id],
    );
    expect(rows.map((r) => r.user_id).sort()).toEqual(
      [ids.admin, ids.manager, ids.tech].sort(),
    );
    const alert = rows.find((r) => r.user_id === ids.tech);
    await api()
      .patch(`/api/v1/notifications/${alert.id}/read`)
      .set("Authorization", auth("otherTech"))
      .expect(404);
    await api()
      .patch(`/api/v1/notifications/${alert.id}/read`)
      .set("Authorization", auth("tech"))
      .expect(200);
    await api()
      .patch(`/api/v1/notifications/${alert.id}/read`)
      .set("Authorization", auth("tech"))
      .expect(200);
    const inbox = (
      await api()
        .get("/api/v1/notifications")
        .set("Authorization", auth("tech"))
        .expect(200)
    ).body.data;
    expect(inbox.items.some((n) => n.id === alert.id && n.is_read)).toBe(true);
    await api()
      .patch(`${base}/${wo.id}/status`)
      .set("Authorization", auth("manager"))
      .send({ status: "CANCELLED", reason: "Not required" })
      .expect(200);
    await alerts.sweep();
    expect(
      (
        await database.query(
          "SELECT resolved_at FROM notifications WHERE ref_id=$1",
          [wo.id],
        )
      ).every((r) => r.resolved_at),
    ).toBe(true);
  });

  it("deduplicates calendar schedule alerts and resolves them when disabled", async () => {
    const wo = await assigned();
    const schedule = (
      await api()
        .post("/api/v1/schedules")
        .set("Authorization", auth("manager"))
        .send({
          assetId: wo.assetId,
          title: "Overdue PM",
          scheduleType: "TIME_BASED",
          intervalDays: 30,
          nextDueDate: "2026-01-01",
        })
        .expect(201)
    ).body.data;
    const alerts = app.get(NotificationsService);
    await alerts.sweep();
    await alerts.sweep();
    expect(
      await database.query("SELECT id FROM notifications WHERE ref_id=$1", [
        schedule.id,
      ]),
    ).toHaveLength(2);
    await api()
      .patch(`/api/v1/schedules/${schedule.id}/activation`)
      .set("Authorization", auth("manager"))
      .send({ isActive: false, expectedRevision: 1 })
      .expect(200);
    await alerts.sweep();
    expect(
      (
        await database.query(
          "SELECT resolved_at FROM notifications WHERE ref_id=$1",
          [schedule.id],
        )
      ).every((r) => r.resolved_at),
    ).toBe(true);
  });

  it("aggregates 1000 Work Orders in PostgreSQL without materializing all rows in the API", async () => {
    const wo = await assigned();
    await database.query(
      `INSERT INTO work_orders(work_order_code,title,asset_id,created_by_id,type,status,priority)
      SELECT 'LOAD-'||$1||'-'||n,'Load fixture',$2,$3,'PREVENTIVE','OPEN','MEDIUM' FROM generate_series(1,1000) n`,
      [wo.id, wo.assetId, ids.manager],
    );
    await database.query(
      `INSERT INTO assets(asset_code,name,category)
      SELECT 'LA-'||$1||'-'||n,'Load asset','test' FROM generate_series(1,300) n`,
      [wo.id],
    );
    const started = Date.now();
    const r = (
      await api()
        .get("/api/v1/reports/dashboard")
        .set("Authorization", auth("manager"))
        .query({ assetId: wo.assetId })
        .expect(200)
    ).body.data;
    expect(r.totalAssets).toBe(1);
    expect(r.totalWorkOrders).toBe(1001);
    expect(r.workOrderStatus.find((x) => x.status === "OPEN").count).toBe(1000);
    expect(r.workOrderStatus.find((x) => x.status === "ASSIGNED").count).toBe(
      1,
    );
    expect(r.workOrderType.find((x) => x.type === "PREVENTIVE").count).toBe(1001);
    expect(r.topConsumedParts).toEqual([]);
    const inactiveDash = (
      await api()
        .get("/api/v1/reports/dashboard")
        .set("Authorization", auth("manager"))
        .query({ assetId: ids.inactiveAsset })
        .expect(200)
    ).body.data;
    expect(inactiveDash.totalAssets).toBe(0);
    expect(inactiveDash.assetStatus).toEqual([]);
    console.log(`Dashboard 1001 Work Orders: ${Date.now() - started}ms`);
    const beginKpi = Date.now();
    const report = (
      await api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query({ limit: 100 })
        .expect(200)
    ).body.data;
    expect(report.meta.total).toBeGreaterThanOrEqual(300);
    expect(report.meta.totalPages).toBe(Math.ceil(report.meta.total / 100));
    expect(report.meta.hasNextPage).toBe(true);
    expect(report.meta.hasPrevPage).toBe(false);
    expect(report.items).toHaveLength(100);
    const searched = (
      await api()
        .get("/api/v1/reports/kpi/mttr-mtbf")
        .set("Authorization", auth("manager"))
        .query({ search: "WO-TEST-INACTIVE" })
        .expect(200)
    ).body.data;
    expect(searched.meta.total).toBe(0);
    expect(searched.items).toEqual([]);
    console.log(`KPI ${report.meta.total} assets: ${Date.now() - beginKpi}ms`);
  });
});
