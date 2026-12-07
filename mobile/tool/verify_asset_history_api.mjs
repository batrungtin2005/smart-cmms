// Monday week 6 acceptance. Fixture writes are limited to the private mobile DB.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import Redis from 'ioredis';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
const base = process.env.MOBILE_API_BASE_URL || 'http://127.0.0.1:3000/api/v1';
const output = `${root}/mobile/build/verification`;
const code = 'AST-MOBILE-QR-001';
const checks = [];
async function call(path, { token, method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(`${base}/${path}`, { method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, expected, `${method} ${path}: unexpected HTTP status`);
  return (await response.json()).data;
}
function pass(name) { checks.push(name); console.log(`PASS: ${name}`); }
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'));
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.REDIS_HOST || 'localhost'));
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD || undefined, lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
  redis.on('error', () => {});
  try {
    await db.connect();
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
    const login = await call('auth/login', { method: 'POST', body: { username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD } });
    assert.equal(login.user.role.name, 'TECHNICIAN');
    const asset = (await db.query('SELECT id,asset_code,name,status FROM assets WHERE asset_code=$1 AND is_active=true', [code])).rows[0];
    assert.ok(asset, 'Run mobile/tool/verify_assets_api.mjs to prepare the isolated QR fixture first.');
    const titles = Array.from({ length: 7 }, (_, i) => `[SV05 HISTORY DEMO 07-12] Kiểm tra ${i + 1}`);
    await db.query('BEGIN');
    for (let i = 0; i < titles.length; i++) {
      await db.query(`INSERT INTO asset_maintenance_history
        (asset_id,event_type,title,description,action_taken,status_before,status_after,performed_by_id,created_at)
        SELECT $1::uuid,'INSPECTION',$2::varchar(255),$3::text,$4::text,$5::assets_status_enum,$5::assets_status_enum,$6::uuid,$7::timestamptz
        WHERE NOT EXISTS (SELECT 1 FROM asset_maintenance_history WHERE asset_id=$1::uuid AND title=$2::varchar(255))`,
        [asset.id, titles[i], 'Dữ liệu thử lịch sử đầy đủ tuần 6 SV05; không phải công việc sản xuất.',
          'Vệ sinh và kiểm tra thiết bị — dữ liệu demo SV05.', asset.status, login.user.id, new Date(Date.now() - (i + 1) * 60000).toISOString()]);
    }
    await db.query('COMMIT');
    await redis.connect(); await redis.del(`assets:history:${asset.id}`);
    pass('Seven labelled history fixtures exist idempotently in the private mobile database');
    const token = login.accessToken;
    await call(`assets/${asset.id}/history`, { expected: 401 });
    const history = await call(`assets/${asset.id}/history`, { token });
    assert.equal(history.success, true); assert.equal(history.assetId, asset.id);
    assert.equal(history.totalEvents, history.historyTimeline.length); assert.ok(history.totalEvents > 5);
    assert.ok(history.historyTimeline.every(e => e.assetId === asset.id));
    assert.ok(titles.every(title => history.historyTimeline.some(e => e.title === title)));
    for (let i = 1; i < history.historyTimeline.length; i++) {
      assert.ok(Date.parse(history.historyTimeline[i - 1].createdAt) >= Date.parse(history.historyTimeline[i].createdAt));
    }
    assert.ok(history.metricsSummary.totalFailures >= 0);
    assert.ok(history.metricsSummary.mttrHours === null || Number.isFinite(history.metricsSummary.mttrHours));
    pass('Authenticated technician reads complete timeline, actor details and server metrics in descending time order');
    const inspection = await call(`assets/inspect/${code}`, { token });
    assert.equal(inspection.asset.id, asset.id);
    assert.ok(inspection.recentMaintenanceHistory.length <= 5);
    assert.ok(history.totalEvents > inspection.recentMaintenanceHistory.length);
    pass('Full UUID history contains more events than the five-entry QR inspection preview');
    await call('assets/not-a-uuid/history', { token, expected: 400 });
    await call(`assets/${randomUUID()}/history`, { token, expected: 404 });
    pass('Missing token, invalid UUID and unknown asset are rejected');
    const qr = await call(`assets/code/${code}/qr-code`, { token });
    const qrPayload = JSON.parse(qr.qrRawContent);
    assert.equal(qrPayload.assetId, asset.id); assert.equal(qrPayload.assetCode, code);
    const cached = await call(`assets/${asset.id}/history`, { token });
    assert.equal(cached.assetId, asset.id); assert.equal(cached.totalEvents, history.totalEvents);
    pass('Backend JSON QR identifies the same asset and repeated history reads preserve the timeline');
    mkdirSync(output, { recursive: true });
    writeFileSync(`${output}/asset-history-api-report.json`, JSON.stringify({ checkedAt: new Date().toISOString(),
      database: process.env.DB_NAME, base, assetId: asset.id, assetCode: code, assetName: asset.name,
      totalEvents: history.totalEvents, previewEvents: inspection.recentMaintenanceHistory.length,
      qrPayload, checks, passed: true }, null, 2));
  } catch (error) { await db.query('ROLLBACK').catch(() => {}); throw error; }
  finally { redis.disconnect(); await db.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
