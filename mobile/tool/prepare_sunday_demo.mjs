// Seed the team's SQL/data only into the isolated Sunday PostgreSQL container.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { createHash } from 'node:crypto';
import pg from 'pg';
const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
Object.assign(process.env, { DB_HOST: '127.0.0.1', DB_PORT: '5433', DB_NAME: 'smart_cmms_mobile_dev',
  REDIS_HOST: '127.0.0.1', REDIS_PORT: '6380', MOBILE_API_BASE_URL: 'http://127.0.0.1:3001/api/v1' });
const output = `${root}/mobile/build/verification`;
const reportFile = `${output}/sunday-environment.json`;
const container = 'smart_cmms_sv05_sunday_postgres';
function run(executable, args, options = {}) {
  const r = spawnSync(executable, args, { cwd: root, env: process.env, windowsHide: true,
    encoding: 'utf8', timeout: 180000, maxBuffer: 4 * 1024 * 1024, ...options });
  assert.equal(r.status, 0, `Command failed: ${executable} ${args[0]}. No credentials printed.`);
  return r.stdout.trim();
}
async function main() {
  mkdirSync(output, { recursive: true });
  assert.ok(process.env.DB_PASSWORD, 'Configure private credentials in the local .env.');
  // Refuse to seed if product source differs from the fetched develop baseline.
  run('git', ['diff', '--exit-code', 'origin/develop', '--', 'mobile/lib', 'backend/src']);
  run('docker', ['compose', '--env-file', `${root}/.env`, '-f', `${root}/mobile/tool/sunday-demo.compose.yml`,
    '-p', 'smart-cmms-sv05-sunday', 'up', '-d', '--wait']);
  const inspected = JSON.parse(run('docker', ['inspect', container]))[0];
  assert.equal(inspected.Config.Labels['com.docker.compose.project'], 'smart-cmms-sv05-sunday');
  assert.equal(inspected.NetworkSettings.Ports['5432/tcp'][0].HostPort, '5433');
  const volume = inspected.Mounts.find(m => m.Destination === '/var/lib/postgresql/data')?.Name;
  assert.equal(volume, 'smart_cmms_sv05_sunday_pg_20261213');
  const db = new pg.Client({ host: '127.0.0.1', port: 5433, database: 'smart_cmms_mobile_dev',
    user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  try {
    await db.connect();
    assert.equal((await db.query('SELECT current_database() name')).rows[0].name, 'smart_cmms_mobile_dev');
    const before = (await db.query('SELECT (SELECT count(*)::int FROM assets) assets, (SELECT count(*)::int FROM work_orders) work_orders, (SELECT count(*)::int FROM sync_operations) sync_operations')).rows[0];
    if (existsSync(reportFile)) {
      const prior = JSON.parse(readFileSync(reportFile, 'utf8'));
      assert.deepEqual(prior.initialCounts, { assets: 0, work_orders: 0, sync_operations: 0 });
      assert.equal(prior.dbPort, 5433); assert.equal(prior.database, 'smart_cmms_mobile_dev');
      assert.equal(prior.seeded, true); assert.ok(before.assets >= 300 && before.work_orders >= 1000);
      console.log('RESUME: Same Sunday environment retained. No reseed or deletion performed.'); return;
    }
    assert.deepEqual(before, { assets: 0, work_orders: 0, sync_operations: 0 }, 'Fresh Sunday tables required. Existing data is never reset.');
    const sourceFiles = ['backend/src/database/smart_cmms_db.sql', 'devops/seed/seed_1000_work_orders.sql'];
    const context = { startedAt: new Date().toISOString(), developCommit: run('git', ['rev-parse', 'origin/develop']),
      containerId: inspected.Id, containerCreatedAt: inspected.Created, volume,
      database: 'smart_cmms_mobile_dev', dbPort: 5433, redisPort: 6380,
      apiBaseUrl: process.env.MOBILE_API_BASE_URL, initialCounts: before, seeded: false,
      sourceHashes: Object.fromEntries(sourceFiles.map(f => [f, createHash('sha256').update(readFileSync(`${root}/${f}`)).digest('hex')])) };
    writeFileSync(reportFile, JSON.stringify(context, null, 2));
    run(process.execPath, [`${root}/backend/dist/database/seeds/seed-zentech.js`]);
    run('docker', ['cp', `${root}/devops/seed/seed_1000_work_orders.sql`, `${container}:/tmp/sv06-seed1000.sql`]);
    run('docker', ['exec', container, 'psql', '-v', 'ON_ERROR_STOP=1', '-U', process.env.DB_USERNAME || 'postgres',
      '-d', 'smart_cmms_mobile_dev', '-f', '/tmp/sv06-seed1000.sql']);
    const after = (await db.query("SELECT (SELECT count(*)::int FROM assets) assets, (SELECT count(*)::int FROM parts) parts, (SELECT count(*)::int FROM work_orders WHERE work_order_code LIKE 'WO-SEED-%') seed_work_orders, (SELECT count(*)::int FROM asset_maintenance_history) history")).rows[0];
    assert.equal(after.assets, 300); assert.equal(after.parts, 60); assert.equal(after.seed_work_orders, 1000);
    Object.assign(context, { seeded: true, seededAt: new Date().toISOString(), seededCounts: after });
    writeFileSync(reportFile, JSON.stringify(context, null, 2));
    console.log(`PASS: Clean isolated Sunday database seeded: ${after.assets} assets, ${after.parts} parts, ${after.seed_work_orders} Work Orders.`);
  } finally { await db.end(); }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; });
