import { BadRequestException, Logger, NotFoundException, ValidationPipe } from "@nestjs/common";
import { PmPageDto } from "../schedules/dto/schedule.dto";
import { NotificationsService } from "./notifications.service";

describe("NotificationsService", () => {
  const userId = "00000000-0000-4000-8000-000000000001";
  const notificationId = "00000000-0000-4000-8000-000000000002";

  let query: jest.Mock;
  let transaction: jest.Mock;
  let service: NotificationsService;
  const originalCronEnv = process.env.NOTIFICATIONS_CRON_ENABLED;

  beforeEach(() => {
    query = jest.fn();
    transaction = jest.fn();
    service = new NotificationsService({ query, transaction } as any);
  });

  afterEach(() => {
    if (originalCronEnv === undefined) {
      delete process.env.NOTIFICATIONS_CRON_ENABLED;
    } else {
      process.env.NOTIFICATIONS_CRON_ENABLED = originalCronEnv;
    }
    jest.restoreAllMocks();
  });

  describe("list", () => {
    it("returns paginated notifications, unread count, and meta", async () => {
      const items = [
        {
          id: notificationId,
          type: "WORK_ORDER_OVERDUE",
          title: "Quá hạn: Bảo dưỡng máy CNC",
          body: "Kiểm tra tiến độ và xử lý phiếu/lịch quá hạn.",
          is_read: false,
          ref_table: "work_orders",
          ref_id: "00000000-0000-4000-8000-000000000003",
          created_at: "2026-12-07T08:00:00.000Z",
          read_at: null,
          resolved_at: null,
        },
      ];
      query.mockResolvedValueOnce([{ total: 25, unread: 4, items }]);

      const result = await service.list(userId, 2, 10);

      expect(query).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenCalledWith(expect.any(String), [userId, 10, 10]);
      expect(result).toEqual({
        items,
        unread: 4,
        meta: { total: 25, page: 2, limit: 10 },
      });
    });

    it("computes zero offset on first page and handles empty inbox", async () => {
      query.mockResolvedValueOnce([{ total: 0, unread: 0, items: [] }]);

      const result = await service.list(userId, 1, 20);

      expect(query).toHaveBeenCalledWith(expect.any(String), [userId, 20, 0]);
      expect(result).toEqual({
        items: [],
        unread: 0,
        meta: { total: 0, page: 1, limit: 20 },
      });
    });
  });

  describe("read", () => {
    it("marks notification as read when TypeORM returns [rows, affectedCount]", async () => {
      const updated = {
        id: notificationId,
        is_read: true,
        read_at: "2026-12-07T09:00:00.000Z",
      };
      query.mockResolvedValueOnce([[updated], 1]);

      const result = await service.read(notificationId, userId);

      expect(query).toHaveBeenCalledWith(expect.any(String), [
        notificationId,
        userId,
      ]);
      expect(result).toEqual(updated);
    });

    it("supports flat row array format returned by query driver", async () => {
      const updated = {
        id: notificationId,
        is_read: true,
        read_at: "2026-12-07T09:00:00.000Z",
      };
      query.mockResolvedValueOnce([updated]);

      await expect(service.read(notificationId, userId)).resolves.toEqual(
        updated,
      );
    });

    it.each([[[[], 0]], [[]], [[undefined]]])(
      "throws NotFoundException when notification is missing or owned by another user (%j)",
      async (driverResponse) => {
        query.mockResolvedValueOnce(driverResponse);

        await expect(service.read(notificationId, userId)).rejects.toThrow(
          NotFoundException,
        );
      },
    );
  });

  describe("sweep and tick", () => {
    it("acquires PM advisory lock, upserts overdue notifications, and resolves cleared ones", async () => {
      const managerQuery = jest.fn().mockResolvedValue([]);
      transaction.mockImplementationOnce(async (cb) =>
        cb({ query: managerQuery }),
      );

      await service.sweep();

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(managerQuery).toHaveBeenNthCalledWith(
        1,
        "SELECT pg_advisory_xact_lock(712031, 1)",
      );
      expect(managerQuery).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining("INSERT INTO notifications"),
      );
      expect(managerQuery).toHaveBeenNthCalledWith(
        3,
        expect.stringContaining("UPDATE notifications n SET resolved_at"),
      );
    });

    it("skips sweep when NOTIFICATIONS_CRON_ENABLED is false", async () => {
      process.env.NOTIFICATIONS_CRON_ENABLED = "false";
      const sweepSpy = jest.spyOn(service, "sweep").mockResolvedValue();

      await service.tick();

      expect(sweepSpy).not.toHaveBeenCalled();
    });

    it("prevents concurrent sweeps while a previous tick is running", async () => {
      let resolveSweep!: () => void;
      const sweepSpy = jest.spyOn(service, "sweep").mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveSweep = resolve;
          }),
      );

      const firstTick = service.tick();
      const secondTick = service.tick();
      expect(sweepSpy).toHaveBeenCalledTimes(1);

      resolveSweep();
      await Promise.all([firstTick, secondTick]);
    });

    it("logs an error and resets running guard when sweep throws", async () => {
      const errorSpy = jest
        .spyOn(Logger.prototype, "error")
        .mockImplementation(() => undefined);
      const sweepSpy = jest
        .spyOn(service, "sweep")
        .mockRejectedValueOnce(new Error("DB unavailable"))
        .mockResolvedValueOnce();

      await expect(service.tick()).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledWith(
        "Overdue alert sweep failed; next minute will retry",
      );

      await service.tick();
      expect(sweepSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe("PmPageDto query validation", () => {
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });

    it("uses default page and limit and validates bounds", async () => {
      const defaults = await pipe.transform(
        {},
        { type: "query", metatype: PmPageDto },
      );
      expect(defaults.page).toBe(1);
      expect(defaults.limit).toBe(20);

      for (const invalid of [{ page: "0" }, { limit: "101" }, { page: "1.5" }]) {
        await expect(
          pipe.transform(invalid, { type: "query", metatype: PmPageDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }
    });
  });
});
