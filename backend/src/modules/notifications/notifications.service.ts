import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DataSource } from "typeorm";
import { lockPm } from "../schedules/pm.types";

// The due date belongs to the cycle; changing the deadline produces a new alert key.
const eligible = `WITH overdue AS (
  SELECT 'work_orders'::text ref_table,id ref_id,'WORK_ORDER_OVERDUE'::notification_type_enum type,
    title,assigned_technician_id technician, 'wo:'||id||':'||scheduled_end_date dedup_key
  FROM work_orders WHERE scheduled_end_date<(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
    AND status NOT IN ('CLOSED','CANCELLED')
  UNION ALL
  SELECT 'maintenance_schedules',s.id,'SCHEDULE_OVERDUE'::notification_type_enum,s.title,NULL::uuid,
    'pm:'||s.id||':'||s.cycle||':'||s.next_due_date FROM maintenance_schedules s JOIN assets a ON a.id=s.asset_id
  WHERE s.is_active AND a.is_active AND a.status<>'DECOMMISSIONED' AND s.schedule_type='TIME_BASED'
    AND s.next_due_date<(clock_timestamp() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
), recipients AS (
  SELECT o.*,u.id user_id FROM overdue o CROSS JOIN users u JOIN roles r ON r.id=u.role_id
  WHERE u.is_active AND (r.name IN ('ADMIN','MAINTENANCE_MANAGER') OR (r.name='TECHNICIAN' AND u.id=o.technician))
)`;

@Injectable()
export class NotificationsService {
  private running = false;
  private readonly logger = new Logger(NotificationsService.name);
  constructor(private readonly db: DataSource) {}
  @Cron("15 * * * * *", { timeZone: "Asia/Ho_Chi_Minh" })
  async tick() {
    if (process.env.NOTIFICATIONS_CRON_ENABLED === "false" || this.running)
      return;
    this.running = true;
    try {
      await this.sweep();
    } catch {
      this.logger.error("Overdue alert sweep failed; next minute will retry");
    } finally {
      this.running = false;
    }
  }
  async sweep() {
    await this.db.transaction(async (m) => {
      await lockPm(m);
      await m.query(`${eligible} INSERT INTO notifications (user_id,type,title,body,ref_table,ref_id,dedup_key)
        SELECT user_id,type,left('Quá hạn: '||title,255),'Kiểm tra tiến độ và xử lý phiếu/lịch quá hạn.',ref_table,ref_id,dedup_key FROM recipients
        ON CONFLICT (user_id,dedup_key) WHERE dedup_key IS NOT NULL DO UPDATE SET resolved_at=NULL`);
      await m.query(`${eligible} UPDATE notifications n SET resolved_at=clock_timestamp()
        WHERE n.dedup_key IS NOT NULL AND n.resolved_at IS NULL AND NOT EXISTS
          (SELECT 1 FROM recipients r WHERE r.user_id=n.user_id AND r.dedup_key=n.dedup_key)`);
    });
  }
  async list(userId: string, page: number, limit: number) {
    const [result] = await this.db.query(
      `SELECT
      (SELECT count(*)::int FROM notifications WHERE user_id=$1) total,
      (SELECT count(*)::int FROM notifications WHERE user_id=$1 AND NOT is_read AND resolved_at IS NULL) unread,
      COALESCE((SELECT jsonb_agg(x) FROM (SELECT id,type,title,body,is_read,ref_table,ref_id,created_at,read_at,resolved_at
        FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT $2 OFFSET $3) x),'[]') items`,
      [userId, limit, (page - 1) * limit],
    );
    return {
      items: result.items,
      unread: result.unread,
      meta: { total: result.total, page, limit },
    };
  }
  async read(id: string, userId: string) {
    const rows = await this.db.query(
      `UPDATE notifications SET is_read=true,read_at=COALESCE(read_at,clock_timestamp()) WHERE id=$1 AND user_id=$2 RETURNING id,is_read,read_at`,
      [id, userId],
    );
    // TypeORM UPDATE with RETURNING produces [rows, affectedCount].
    const item = Array.isArray(rows[0]) ? rows[0][0] : rows[0];
    if (!item) throw new NotFoundException();
    return item;
  }
}
