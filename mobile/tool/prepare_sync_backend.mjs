// Upgrade only the isolated mobile DB using the team's existing migrations.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
const output = `${root}/mobile/build/verification`;
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'));
  let running = false;
  try { await fetch('http://127.0.0.1:3000/api/v1/auth/me', { signal: AbortSignal.timeout(2000) }); running = true; } catch {}
  assert.equal(running, false, 'Stop the local backend before upgrading.');
  mkdirSync(output, { recursive: true });
  const backup = `sv05-before-sync-${Date.now()}.dump`;
  const args = ['exec', 'smart_cmms_postgres', 'pg_dump', '-U', process.env.DB_USERNAME || 'postgres',
    '-d', process.env.DB_NAME, '--format=custom', `--file=/tmp/${backup}`];
  assert.equal(spawnSync('docker', args, { windowsHide: true, timeout: 60000 }).status, 0, 'Backup failed; no migration applied.');
  assert.equal(spawnSync('docker', ['cp', `smart_cmms_postgres:/tmp/${backup}`, `${output}/${backup}`],
    { windowsHide: true, timeout: 60000 }).status, 0, 'Could not retain backup; no migration applied.');
  assert.ok(statSync(`${output}/${backup}`).size > 0);
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  const applied = [];
  const apply = async file => { await db.query(readFileSync(`${root}/backend/src/database/migrations/${file}`, 'utf8')); applied.push(file); };
  try {
    await db.connect();
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
    // Old migrations may recreate obsolete enums. Never replay them after normalization.
    const normalized = (await db.query("SELECT to_regtype('public.assets_status_enum') IS NOT NULL AND to_regtype('public.asset_status_enum') IS NULL AS ready")).rows[0].ready;
    if (!normalized) {
      for (const file of ['20261113_work_order_status_history.sql', '20261113_material_requests.sql',
        '20261113_work_order_completion.sql', '20261115_asset_history_and_zentech_schema.sql',
        '20261123_maintenance_schedules.sql', '20261123_normalize_asset_enums_and_roles.sql']) await apply(file);
    }
    await apply('20261128_sv03_sync_reports_notifications.sql');
    assert.ok((await db.query("SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='maintenance_schedules' AND column_name='cycle') AS ready")).rows[0].ready, 'PM migration missing.');
    writeFileSync(`${output}/sync-migration-report.json`, JSON.stringify({ checkedAt: new Date().toISOString(),
      database: process.env.DB_NAME, backup, applied }, null, 2));
    console.log(`PASS: ${applied.length} team migrations applied to isolated mobile DB; backup retained: ${backup}`);
  } finally { await db.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
