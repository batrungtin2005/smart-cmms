import { BadRequestException, Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { ReportQuery } from "./reports.dto";
import { reliability } from "./reliability";

@Injectable()
export class ReportsService {
  constructor(private readonly db: DataSource) {}
  private bounds(q: ReportQuery) {
    if (!!q.from !== !!q.to)
      throw new BadRequestException(
        "Provide both from and to, or neither for lifetime",
      );
    const from = q.from ? new Date(q.from + "T00:00:00+07:00") : null;
    const to = q.to ? new Date(q.to + "T00:00:00+07:00") : null;
    if (from && (to <= from || to.getTime() - from.getTime() > 366 * 86400000))
      throw new BadRequestException(
        "Range must be positive and at most 366 days",
      );
    return [from, to, q.assetId ?? null, q.locationId ?? null];
  }
  async kpi(q: ReportQuery) {
    const params = this.bounds(q);
    // Aggregate before joining, so readings/history cannot multiply each other.
    const rows = await this.db.query(
      `WITH selected AS (
      SELECT id,asset_code,name,operating_hours FROM assets WHERE ($3::uuid IS NULL OR id=$3) AND ($4::uuid IS NULL OR location_id=$4)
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
      COALESCE((SELECT jsonb_agg(p) FROM (SELECT * FROM metrics ORDER BY asset_code,id LIMIT $5 OFFSET $6) p),'[]') items`,
      [...params, q.limit, (q.page - 1) * q.limit],
    );
    const convert = (row: any) => ({
      totalFailures: Number(row.failures),
      totalRepairTimeHours: Number(row.repair),
      totalDowntimeHours: Number(row.downtime),
      operatingHours: row.hours === null ? null : Number(row.hours),
      ...reliability(
        Number(row.failures),
        Number(row.repair),
        row.hours === null ? null : Number(row.hours),
      ),
    });
    return {
      period: {
        from: q.from ?? null,
        to: q.to ?? null,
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
      meta: { total: rows[0].total, page: q.page, limit: q.limit },
    };
  }
  async dashboard(q: ReportQuery) {
    const params = this.bounds(q);
    const [result] = await this.db.query(
      `WITH selected AS (
      SELECT id,status FROM assets WHERE ($3::uuid IS NULL OR id=$3) AND ($4::uuid IS NULL OR location_id=$4)
    ), orders AS (
      SELECT wo.* FROM work_orders wo JOIN selected a ON a.id=wo.asset_id
      WHERE ($1::timestamptz IS NULL OR wo.created_at>=$1) AND ($2::timestamptz IS NULL OR wo.created_at<$2)
    ) SELECT
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT status,count(*)::int count FROM selected GROUP BY status ORDER BY status) x),'[]') AS assets,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT status,count(*)::int count FROM orders GROUP BY status ORDER BY status) x),'[]') AS statuses,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT priority,count(*)::int count FROM orders GROUP BY priority ORDER BY priority) x),'[]') AS priorities,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT h.asset_id,a.asset_code,a.name,count(*)::int failures
        FROM asset_maintenance_history h JOIN assets a ON a.id=h.asset_id JOIN selected s ON s.id=a.id
        WHERE h.is_failure_counted AND ($1::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)>=$1)
          AND ($2::timestamptz IS NULL OR COALESCE(h.breakdown_time,h.created_at)<$2)
        GROUP BY h.asset_id,a.asset_code,a.name ORDER BY failures DESC,h.asset_id LIMIT 5) x),'[]') AS top_failures,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT p.id,p.part_code,p.name,p.unit,sum(i.quantity)::int quantity,
        sum(i.quantity*i.unit_price) cost FROM material_request_items i JOIN material_requests r ON r.id=i.request_id
        JOIN parts p ON p.id=i.part_id JOIN work_orders wo ON wo.id=r.work_order_id JOIN selected s ON s.id=wo.asset_id
        WHERE r.status='APPROVED' AND i.transaction_id IS NOT NULL
          AND ($1::timestamptz IS NULL OR r.resolved_at>=$1) AND ($2::timestamptz IS NULL OR r.resolved_at<$2)
        GROUP BY p.id ORDER BY quantity DESC,p.id LIMIT 5) x),'[]') AS top_parts`,
      params,
    );
    return {
      assetStatus: result.assets,
      workOrderStatus: result.statuses,
      workOrderPriority: result.priorities,
      topFailureAssets: result.top_failures,
      topConsumedParts: result.top_parts,
      period: { from: q.from ?? null, to: q.to ?? null },
      basis: {
        assets: "current snapshot",
        orders: "created_at",
        failures: "accepted history by breakdown date",
        parts: "approved warehouse issues by resolved_at",
      },
    };
  }
}
