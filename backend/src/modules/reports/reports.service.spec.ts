import { BadRequestException, ValidationPipe } from "@nestjs/common";
import { KpiReportQuery, ReportQuery } from "./reports.dto";
import { ReportsService } from "./reports.service";

describe("ReportsService & Query DTOs", () => {
  const pipe = new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  const validateReportQuery = (value: unknown) =>
    pipe.transform(value, { type: "query", metatype: ReportQuery });

  const validateKpiQuery = (value: unknown) =>
    pipe.transform(value, { type: "query", metatype: KpiReportQuery });

  let db: { query: jest.Mock };
  let service: ReportsService;

  beforeEach(() => {
    db = { query: jest.fn() };
    service = new ReportsService(db as any);
  });

  describe("Query DTO validation & normalization", () => {
    it("ignores empty strings and ALL sentinel values in query params", async () => {
      const dto = await validateKpiQuery({
        from: " ",
        to: "",
        assetId: "ALL",
        locationId: "all",
        search: "  AST-150  ",
        sortOrder: "desc",
        sortBy: "failures",
      });
      expect(dto.from).toBeUndefined();
      expect(dto.to).toBeUndefined();
      expect(dto.assetId).toBeUndefined();
      expect(dto.locationId).toBeUndefined();
      expect(dto.search).toBe("AST-150");
      expect(dto.sortOrder).toBe("DESC");
      expect(dto.sortBy).toBe("failures");
    });

    it("rejects invalid dates, UUIDs, pagination bounds, and unknown sort fields", async () => {
      for (const bad of [
        { from: "2026-02-30", to: "2026-03-01" },
        { assetId: "not-a-uuid" },
        { locationId: "123" },
        { page: "0" },
        { limit: "101" },
      ]) {
        await expect(validateReportQuery(bad)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }

      for (const badKpi of [
        { sortBy: "unknownField" },
        { sortOrder: "RANDOM" },
      ]) {
        await expect(validateKpiQuery(badKpi)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      }
    });
  });

  describe("Date range validation", () => {
    it("rejects unpaired, reversed, or >366-day ranges", async () => {
      await expect(
        service.kpi({ from: "2026-11-01", page: 1, limit: 20 }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.dashboard({ to: "2026-12-01", page: 1, limit: 20 }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.kpi({
          from: "2026-12-01",
          to: "2026-11-01",
          page: 1,
          limit: 20,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.kpi({
          from: "2025-01-01",
          to: "2026-01-03",
          page: 1,
          limit: 20,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe("kpi()", () => {
    it("computes summary from totals, excludes inactive assets, and returns full pagination meta", async () => {
      db.query.mockResolvedValue([
        {
          total: 300,
          summary: {
            failures: 485,
            repair: 2085.1,
            downtime: 3673.51,
            hours: 2804950,
            missingMeters: 0,
          },
          items: [
            {
              id: "asset-1",
              asset_code: "AST-001",
              name: "Máy Phay CNC",
              failures: 2,
              repair: "8.50",
              downtime: "12.25",
              hours: "1000.00",
            },
            {
              id: "asset-2",
              asset_code: "AST-002",
              name: "Máy Tiện CNC",
              failures: 0,
              repair: "0",
              downtime: "0",
              hours: "1146.00",
            },
          ],
        },
      ]);

      const res = await service.kpi({ page: 2, limit: 20 });

      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain("is_active = true");
      expect(sql).toContain("ORDER BY asset_code ASC, id ASC");
      expect(params).toEqual([null, null, null, null, 20, 20, null]);

      expect(res.summary).toEqual({
        totalFailures: 485,
        totalRepairTimeHours: 2085.1,
        totalDowntimeHours: 3673.51,
        operatingHours: 2804950,
        mttrHours: 4.3,
        mtbfHours: 5783.4,
        availabilityPercentage: 99.93,
        quality: "CALCULATED",
        missingMeterAssets: 0,
      });

      expect(res.items).toEqual([
        {
          assetId: "asset-1",
          assetCode: "AST-001",
          assetName: "Máy Phay CNC",
          totalFailures: 2,
          totalRepairTimeHours: 8.5,
          totalDowntimeHours: 12.25,
          operatingHours: 1000,
          mttrHours: 4.25,
          mtbfHours: 500,
          availabilityPercentage: 99.16,
          quality: "CALCULATED",
        },
        {
          assetId: "asset-2",
          assetCode: "AST-002",
          assetName: "Máy Tiện CNC",
          totalFailures: 0,
          totalRepairTimeHours: 0,
          totalDowntimeHours: 0,
          operatingHours: 1146,
          mttrHours: null,
          mtbfHours: null,
          availabilityPercentage: null,
          quality: "NO_FAILURES",
        },
      ]);

      expect(res.meta).toEqual({
        total: 300,
        page: 2,
        limit: 20,
        totalPages: 15,
        hasNextPage: true,
        hasPrevPage: true,
      });
    });

    it("supports search escaping, custom sorting, and missing meter boundaries in date ranges", async () => {
      db.query.mockResolvedValue([
        {
          total: 1,
          summary: {
            failures: 3,
            repair: 9,
            downtime: 14.5,
            hours: null,
            missingMeters: 1,
          },
          items: [
            {
              id: "asset-1",
              asset_code: "AST_100%",
              name: "Máy Ép",
              failures: 3,
              repair: 9,
              downtime: 14.5,
              hours: null,
            },
          ],
        },
      ]);

      const res = await service.kpi({
        from: "2026-06-01",
        to: "2026-12-08",
        search: "AST_100%",
        sortBy: "mttrHours",
        sortOrder: "DESC",
        page: 1,
        limit: 20,
      });

      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain(
        "ORDER BY CASE WHEN failures > 0 THEN repair / failures ELSE NULL END DESC NULLS LAST, asset_code ASC, id ASC",
      );
      expect(params[0]).toEqual(new Date("2026-06-01T00:00:00+07:00"));
      expect(params[1]).toEqual(new Date("2026-12-08T00:00:00+07:00"));
      expect(params[6]).toBe("%AST\\_100\\%%");

      expect(res.summary).toMatchObject({
        totalFailures: 3,
        totalRepairTimeHours: 9,
        totalDowntimeHours: 14.5,
        operatingHours: null,
        mttrHours: 3,
        mtbfHours: null,
        availabilityPercentage: null,
        quality: "MISSING_METER_BOUNDARIES",
        missingMeterAssets: 1,
      });
      expect(res.meta).toEqual({
        total: 1,
        page: 1,
        limit: 20,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      });
    });
  });

  describe("dashboard()", () => {
    it("returns totals, distributions, and deterministic top lists while excluding inactive assets", async () => {
      db.query.mockResolvedValue([
        {
          total_assets: 300,
          total_orders: 1000,
          assets: [
            { status: "DOWN", count: 50 },
            { status: "MAINTENANCE", count: 50 },
            { status: "OPERATIONAL", count: 200 },
          ],
          statuses: [{ status: "CLOSED", count: 806 }],
          priorities: [{ priority: "MEDIUM", count: 312 }],
          types: [{ type: "CORRECTIVE", count: 465 }],
          top_failures: [
            {
              asset_id: "a1",
              asset_code: "AST-290",
              name: "Máy Tiện CNC",
              failures: 7,
            },
          ],
          top_parts: [],
        },
      ]);

      const res = await service.dashboard({
        from: "2026-06-01",
        to: "2026-12-08",
        page: 1,
        limit: 20,
      });

      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain("is_active = true");
      expect(sql).toContain(
        "ORDER BY failures DESC,s.asset_code ASC,h.asset_id ASC LIMIT 5",
      );
      expect(sql).toContain(
        "ORDER BY quantity DESC,p.part_code ASC,p.id ASC LIMIT 5",
      );
      expect(params).toEqual([
        new Date("2026-06-01T00:00:00+07:00"),
        new Date("2026-12-08T00:00:00+07:00"),
        null,
        null,
      ]);

      expect(res).toMatchObject({
        totalAssets: 300,
        totalWorkOrders: 1000,
        assetStatus: [
          { status: "DOWN", count: 50 },
          { status: "MAINTENANCE", count: 50 },
          { status: "OPERATIONAL", count: 200 },
        ],
        workOrderType: [{ type: "CORRECTIVE", count: 465 }],
        topFailureAssets: [
          {
            asset_id: "a1",
            asset_code: "AST-290",
            name: "Máy Tiện CNC",
            failures: 7,
          },
        ],
        topConsumedParts: [],
        period: { from: "2026-06-01", to: "2026-12-08" },
      });
    });
  });
});
