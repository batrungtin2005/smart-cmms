import { BadRequestException, Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import {
  KPI_SORT_FIELDS,
  KpiReportQuery,
  KpiSortField,
  ReportQuery,
} from "./reports.dto";
import { reliability, roundHours } from "./reliability";

const KPI_ORDER_COLUMNS: Record<KpiSortField, string> = {
  assetCode: "asset_code",
  failures: "failures",
  repairHours: "repair",
  downtimeHours: "downtime",
  operatingHours: "hours",
  mttrHours: "CASE WHEN failures > 0 THEN repair / failures ELSE NULL END",
  mtbfHours:
    "CASE WHEN failures > 0 AND hours IS NOT NULL AND hours >= 0 THEN hours / failures ELSE NULL END",
};

@Injectable()
export class ReportsService {
  constructor(private readonly db: DataSource) {}

  private bounds(q: ReportQuery) {
    const rawFrom = q?.from?.trim();
    const rawTo = q?.to?.trim();
    if (Boolean(rawFrom) !== Boolean(rawTo)) {
      throw new BadRequestException(
        "Provide both from and to, or neither for lifetime",
      );
    }
    const from = rawFrom ? new Date(`${rawFrom}T00:00:00+07:00`) : null;
    const to = rawTo ? new Date(`${rawTo}T00:00:00+07:00`) : null;
    if (
      from &&
      to &&
      (!Number.isFinite(from.getTime()) ||
        !Number.isFinite(to.getTime()) ||
        to <= from ||
        to.getTime() - from.getTime() > 366 * 86400000)
    ) {
      throw new BadRequestException(
        "Range must be positive and at most 366 days",
      );
    }
    return [from, to, q?.assetId ?? null, q?.locationId ?? null] as const;
  }

  async kpi(q: KpiReportQuery) {
    const [from, to, assetId, locationId] = this.bounds(q);
    const page = Math.max(1, Number(q?.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(q?.limit) || 20));
    const rawSearch = q?.search?.trim() || "";
    const search = rawSearch
      ? `%${rawSearch.replace(/[\\%_]/g, "\\$&")}%`
      : null;
    const sortBy: KpiSortField =
      q?.sortBy && (KPI_SORT_FIELDS as readonly string[]).includes(q.sortBy)
        ? q.sortBy
        : "assetCode";
    const sortOrder: "ASC" | "DESC" = q?.sortOrder === "DESC" ? "DESC" : "ASC";
    const orderExpr = KPI_ORDER_COLUMNS[sortBy];
    const orderClause =
      sortBy === "assetCode"
        ? `asset_code ${sortOrder}, id ASC`
        : `${orderExpr} ${sortOrder} NULLS LAST, asset_code ASC, id ASC`;

    // Aggregate before joining, so readings/history cannot multiply each other.
    const rows = await this.db.query(
      `WITH selected AS (
      SELECT id,asset_code,name,operating_hours FROM assets
      WHERE is_active = true
        AND ($3::uuid IS NULL OR id=$3)
        AND ($4::uuid IS NULL OR location_id=$4)
        AND ($7::text IS NULL OR asset_code ILIKE $7 ESCAPE '\\' OR name ILIKE $7 ESCAPE '\\')
    ), failures AS (
      SELECT h.asset_id,count(*)::int failures,sum(h.actual_repair_time_hours) repair,sum(h.downtime_hours) downtime
      FROM asset_maintenance_history h JOIN selected a ON a.id=h.asset_id
      WHERE h.is_failure_counted AND ($1::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)>=$1)
        AND ($2::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)<$2)
      GROUP BY h.asset_id
    ), metrics AS (
      SELECT a.id,a.asset_code,a.name,COALESCE(f.failures,0) failures,COALESCE(f.repair,0) repair,COALESCE(f.downtime,0) downtime,
        CASE WHEN $1::timestamptz IS NULL THEN a.operating_hours
          WHEN end_meter.value>=start_meter.value THEN end_meter.value-start_meter.value ELSE NULL END AS hours
      FROM selected a LEFT JOIN failures f ON a.id=f.asset_id
      LEFT JOIN asset_readings start_meter ON start_meter.asset_id=a.id AND start_meter.parameter='OPERATING_HOURS'
        AND start_meter.is_current_version AND start_meter.measured_at=$1
      LEFT JOIN asset_readings end_meter ON end_meter.asset_id=a.id AND end_meter.parameter='OPERATING_HOURS'
        AND end_meter.is_current_version AND end_meter.measured_at=$2
    ) SELECT (SELECT count(*)::int FROM metrics) total,
      (SELECT jsonb_build_object('failures',COALESCE(sum(failures),0),'repair',COALESCE(sum(repair),0),'downtime',COALESCE(sum(downtime),0),
        'hours',CASE WHEN count(*)>0 AND count(hours)=count(*) THEN sum(hours) ELSE NULL END,
        'missingMeters',count(*) FILTER(WHERE hours IS NULL)) FROM metrics) summary,
      COALESCE((SELECT jsonb_agg(p) FROM (SELECT * FROM metrics ORDER BY ${orderClause} LIMIT $5 OFFSET $6) p),'[]') items`,
      [from, to, assetId, locationId, limit, (page - 1) * limit, search],
    );
    const convert = (row: any) => {
      const failures = Number(row.failures);
      const rawRepair = Number(row.repair);
      const rawDowntime = Number(row.downtime);
      const rawHours = row.hours === null ? null : Number(row.hours);
      return {
        totalFailures: failures,
        totalRepairTimeHours: roundHours(rawRepair),
        totalDowntimeHours: roundHours(rawDowntime),
        operatingHours: rawHours === null ? null : roundHours(rawHours),
        ...reliability(failures, rawRepair, rawHours),
      };
    };
    const total = Number(rows[0].total);
    const totalPages = Math.ceil(total / limit);
    return {
      period: {
        from: q?.from ?? null,
        to: q?.to ?? null,
        timezone: "Asia/Ho_Chi_Minh",
        failureDate: "breakdown_time (created_at fallback for legacy)",
        basis: "accepted failure history; measured operating hours",
      },
      summary: {
        ...convert(rows[0].summary),
        missingMeterAssets: Number(rows[0].summary.missingMeters),
      },
      items: rows[0].items.map((r: any) => ({
        assetId: r.id,
        assetCode: r.asset_code,
        assetName: r.name,
        ...convert(r),
      })),
      meta: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    };
  }

  async dashboard(q: ReportQuery) {
    const params = this.bounds(q);
    const [result] = await this.db.query(
      `WITH selected AS (
      SELECT id,asset_code,name,status FROM assets
      WHERE is_active = true AND ($3::uuid IS NULL OR id=$3) AND ($4::uuid IS NULL OR location_id=$4)
    ), orders AS (
      SELECT wo.* FROM work_orders wo JOIN selected a ON a.id=wo.asset_id
      WHERE ($1::timestamptz IS NULL OR wo.created_at>=$1) AND ($2::timestamptz IS NULL OR wo.created_at<$2)
    ) SELECT
      (SELECT count(*)::int FROM selected) AS total_assets,
      (SELECT count(*)::int FROM orders) AS total_orders,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT status,count(*)::int count FROM selected GROUP BY status ORDER BY status) x),'[]') AS assets,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT status,count(*)::int count FROM orders GROUP BY status ORDER BY status) x),'[]') AS statuses,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT priority,count(*)::int count FROM orders GROUP BY priority ORDER BY priority) x),'[]') AS priorities,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT type,count(*)::int count FROM orders GROUP BY type ORDER BY type) x),'[]') AS types,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT h.asset_id,s.asset_code,s.name,count(*)::int failures
        FROM asset_maintenance_history h JOIN selected s ON s.id=h.asset_id
        WHERE h.is_failure_counted AND ($1::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)>=$1)
          AND ($2::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)<$2)
        GROUP BY h.asset_id,s.asset_code,s.name ORDER BY failures DESC,s.asset_code ASC,h.asset_id ASC LIMIT 5) x),'[]') AS top_failures,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT p.id,p.part_code,p.name,p.unit,sum(i.quantity)::int quantity,
        sum(i.quantity*i.unit_price) cost FROM material_request_items i JOIN material_requests r ON r.id=i.request_id
        JOIN parts p ON p.id=i.part_id JOIN work_orders wo ON wo.id=r.work_order_id JOIN selected s ON s.id=wo.asset_id
        WHERE r.status='APPROVED' AND i.transaction_id IS NOT NULL
          AND ($1::timestamptz IS NULL OR r.resolved_at>=$1) AND ($2::timestamptz IS NULL OR r.resolved_at<$2)
        GROUP BY p.id ORDER BY quantity DESC,p.part_code ASC,p.id ASC LIMIT 5) x),'[]') AS top_parts`,
      [...params],
    );
    return {
      totalAssets: Number(result.total_assets ?? 0),
      totalWorkOrders: Number(result.total_orders ?? 0),
      assetStatus: result.assets,
      workOrderStatus: result.statuses,
      workOrderPriority: result.priorities,
      workOrderType: result.types,
      topFailureAssets: result.top_failures,
      topConsumedParts: result.top_parts,
      period: { from: q?.from ?? null, to: q?.to ?? null },
      basis: {
        assets: "current snapshot",
        orders: "created_at",
        failures: "accepted history by breakdown date",
        parts: "approved warehouse issues by resolved_at",
      },
    };
  }
}
