-- Requires the 20261123 PM and enum normalization migrations. No demo data.
BEGIN;
SET LOCAL lock_timeout = '10s';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedup_key TEXT NULL;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_notification_recipient_key ON notifications(user_id,dedup_key) WHERE dedup_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notification_inbox ON notifications(user_id,created_at DESC,id);
CREATE INDEX IF NOT EXISTS idx_history_failure_date ON asset_maintenance_history(asset_id,breakdown_time) WHERE is_failure_counted;
CREATE INDEX IF NOT EXISTS idx_wo_overdue ON work_orders(scheduled_end_date) WHERE status NOT IN ('CLOSED','CANCELLED');
CREATE INDEX IF NOT EXISTS idx_wo_created ON work_orders(created_at,asset_id);
CREATE INDEX IF NOT EXISTS idx_material_issued_date ON material_requests(resolved_at,work_order_id) WHERE status='APPROVED';
COMMIT;
