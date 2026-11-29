import { EntityManager } from "typeorm";
export const roundHours = (value: number) => Number(value.toFixed(2));
/** Failure repair time excludes pauses; planned PM/inspection never increases failures. */
export function reliability(
  failures: number,
  repairHours: number,
  operatingHours: number | null,
) {
  const measured =
    operatingHours !== null &&
    Number.isFinite(operatingHours) &&
    operatingHours >= 0;
  const mttr = failures > 0 ? repairHours / failures : null;
  const mtbf = failures > 0 && measured ? operatingHours / failures : null;
  return {
    mttrHours: mttr === null ? null : roundHours(mttr),
    mtbfHours: mtbf === null ? null : roundHours(mtbf),
    availabilityPercentage:
      mttr !== null && mtbf !== null && mttr + mtbf > 0
        ? roundHours((100 * mtbf) / (mtbf + mttr))
        : null,
    quality: !measured
      ? "MISSING_METER_BOUNDARIES"
      : failures === 0
        ? "NO_FAILURES"
        : "CALCULATED",
  };
}

/** Numeric cache columns are legacy; API uses null + quality when no failure is observed. */
export async function refreshReliabilityCache(
  manager: EntityManager,
  assetId: string,
) {
  await manager.query(
    `WITH metrics AS (
    SELECT count(*)::int failures, COALESCE(sum(actual_repair_time_hours),0) repair,
      max(breakdown_time) last_failure FROM asset_maintenance_history
    WHERE asset_id=$1 AND is_failure_counted=true
  ) UPDATE assets SET total_failures=metrics.failures,total_repair_time_hours=metrics.repair,
    cached_mttr_hours=CASE WHEN metrics.failures>0 THEN metrics.repair/metrics.failures ELSE 0 END,
    cached_mtbf_hours=CASE WHEN metrics.failures>0 THEN operating_hours/metrics.failures ELSE 0 END,
    last_failure_date=metrics.last_failure,metrics_last_updated_at=clock_timestamp(),updated_at=clock_timestamp()
    FROM metrics WHERE id=$1`,
    [assetId],
  );
}
