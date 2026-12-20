import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request = require("supertest");
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { SchedulesController } from "./schedules.controller";
import { SchedulesService } from "./schedules.service";

describe("SchedulesController HTTP contract", () => {
  let app: INestApplication;
  const service = {
    create: jest.fn(),
    list: jest.fn(),
    detail: jest.fn(),
    update: jest.fn(),
    activation: jest.fn(),
    workOrders: jest.fn(),
  };
  const actor = { id: "manager", role: { name: "MAINTENANCE_MANAGER" } };
  const id = "00000000-0000-4000-8000-000000000001";
  const base = "/schedules";
  const path = base + "/" + id;
  const body = {
    assetId: "00000000-0000-4000-8000-000000000002",
    title: "Inspect belt",
    scheduleType: "TIME_BASED",
    intervalDays: 30,
    nextDueDate: "2027-02-01",
  };
  const api = () => request(app.getHttpServer());

  beforeAll(async () => {
    // Stub authentication only. Role checks, parameter pipes and DTO validation stay active.
    const module = await Test.createTestingModule({
      controllers: [SchedulesController],
      providers: [{ provide: SchedulesService, useValue: service }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(context: ExecutionContext) {
          const req = context.switchToHttp().getRequest();
          req.user = req.headers["x-test-role"]
            ? { id: "other", role: { name: req.headers["x-test-role"] } }
            : actor;
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("creates a schedule with the authenticated manager and DTO defaults", async () => {
    service.create.mockResolvedValue({ id, revision: 1 });
    await api()
      .post(base)
      .send({ ...body, title: "  Inspect belt  " })
      .expect(201, { id, revision: 1 });
    expect(service.create).toHaveBeenCalledWith(
      {
        ...body,
        priority: "MEDIUM",
        advanceNoticeDays: 3,
      },
      actor,
    );
  });

  it("rejects a forged creator instead of passing it to the service", async () => {
    await api()
      .post(base)
      .send({ ...body, createdById: id })
      .expect(400);
    expect(service.create).not.toHaveBeenCalled();
  });

  it("distinguishes due schedules from the full list and normalizes filters", async () => {
    const page = { items: [{ id }], meta: { total: 1 } };
    service.list.mockResolvedValue(page);
    const filter = { page: "2", limit: "5", active: "1", priority: "high" };
    const expected = { page: 2, limit: 5, active: "true", priority: "HIGH" };
    await api().get(base).query(filter).expect(200, page);
    await api()
      .get(base + "/due")
      .query(filter)
      .expect(200, page);
    expect(service.list).toHaveBeenNthCalledWith(1, expected, actor);
    expect(service.list).toHaveBeenNthCalledWith(2, expected, actor, true);
    expect(service.detail).not.toHaveBeenCalled();
  });

  it("lets admins read a schedule by UUID", async () => {
    service.detail.mockResolvedValue({ id });
    await api().get(path).set("x-test-role", "ADMIN").expect(200, { id });
    expect(service.detail).toHaveBeenCalledWith(id, {
      id: "other",
      role: { name: "ADMIN" },
    });
  });

  it("passes the schedule ID and expected revision on full replacement", async () => {
    service.update.mockResolvedValue({ id, revision: 5 });
    const update = { ...body, expectedRevision: 4 };
    await api().patch(path).send(update).expect(200, { id, revision: 5 });
    expect(service.update).toHaveBeenCalledWith(
      id,
      expect.objectContaining(update),
      actor,
    );
  });

  it("passes an explicit false to the activation route", async () => {
    const toggle = { isActive: false, expectedRevision: 3 };
    service.activation.mockResolvedValue({ id, isActive: false });
    await api()
      .patch(path + "/activation")
      .send(toggle)
      .expect(200, { id, isActive: false });
    expect(service.activation).toHaveBeenCalledWith(id, toggle, actor);
    expect(service.update).not.toHaveBeenCalled();
  });

  it("rejects missing revisions and string booleans before mutation", async () => {
    await api().patch(path).send(body).expect(400);
    await api()
      .patch(path + "/activation")
      .send({ isActive: "false", expectedRevision: 1 })
      .expect(400);
    expect(service.update).not.toHaveBeenCalled();
    expect(service.activation).not.toHaveBeenCalled();
  });

  it("scopes work order pagination to a valid schedule ID", async () => {
    const page = { items: [{ id: "wo" }] };
    service.workOrders.mockResolvedValue(page);
    await api()
      .get(base + "/invalid/work-orders")
      .expect(400);
    await api()
      .get(path + "/work-orders?limit=101")
      .expect(400);
    await api()
      .get(path + "/work-orders?page=3")
      .expect(200, page);
    expect(service.workOrders).toHaveBeenCalledTimes(1);
    expect(service.workOrders).toHaveBeenCalledWith(
      id,
      { page: 3, limit: 20 },
      actor,
    );
  });

  it.each(["TECHNICIAN", "WAREHOUSE_KEEPER"])(
    "denies %s read and write access",
    async (role) => {
      await api()
        .get(base + "/due")
        .set("x-test-role", role)
        .expect(403);
      await api().post(base).set("x-test-role", role).send(body).expect(403);
      expect(service.list).not.toHaveBeenCalled();
      expect(service.create).not.toHaveBeenCalled();
    },
  );
});
