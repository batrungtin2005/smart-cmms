// Week 6 Tuesday: use the team's seedAssets(), never a parallel mobile dataset.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import Redis from 'ioredis';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
const base = process.env.MOBILE_API_BASE_URL || 'http://127.0.0.1:3000/api/v1';
const output = `${root}/mobile/build/verification`;
const codes = Array.from({ length: 300 }, (_, i) => `AST-${String(i + 1).padStart(3, '0')}`);
const checks = [];
const require = createRequire(import.meta.url);
function pass(message) { checks.push(message); console.log(`PASS: ${message}`); }
async function call(path, { token, method = 'GET', body, expected = 200 } = {}) {
  const response = await fetch(`${base}/${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, expected, `${method} ${path}: unexpected HTTP status`);
  const json = await response.json();
  if (expected === 200) assert.equal(json.success, true);
  return json.data;
}
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  for (const host of [new URL(base).hostname, process.env.DB_HOST || 'localhost', process.env.REDIS_HOST || 'localhost']) {
    assert.ok(['localhost', '127.0.0.1'].includes(host), 'Only the isolated localhost mobile environment is supported.');
  }
  mkdirSync(output, { recursive: true });
  const fixturePath = `${output}/qr-300-fixture.json`;
  writeFileSync(fixturePath, JSON.stringify({ passed: false, checkedAt: new Date().toISOString() }));
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  const redis = new Redis({ host: process.env.REDIS_HOST || 'localhost', port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD || undefined, lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
  redis.on('error', () => {});
  let backup = null;
  try {
    await db.connect();
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
    const existing = await db.query('SELECT asset_code,is_active FROM assets WHERE asset_code=ANY($1)', [codes]);
    assert.ok(existing.rows.every(r => r.is_active), 'Existing inactive seed assets are not reactivated by this test.');
    if (existing.rowCount < 300) {
      assert.ok(existsSync(`${root}/backend/dist/database/seeds/seed-assets.js`), 'Run npm run build:backend first.');
      assert.ok((await db.query('SELECT id FROM locations LIMIT 1')).rowCount, 'Prepare at least one local factory location first.');
      backup = `sv05-before-qr-300-${Date.now()}.dump`;
      for (const args of [
        ['exec', 'smart_cmms_postgres', 'pg_dump', '-U', process.env.DB_USERNAME || 'postgres', '-d', process.env.DB_NAME,
          '--format=custom', `--file=/tmp/${backup}`],
        ['cp', `smart_cmms_postgres:/tmp/${backup}`, `${output}/${backup}`],
      ]) {
        assert.equal(spawnSync('docker', args, { windowsHide: true, timeout: 60000, stdio: 'pipe' }).status, 0,
          'Backup failed; no seed applied. Docker must be available.');
      }
      assert.ok(statSync(`${output}/${backup}`).size > 0);
      const { seedAssets } = require(`${root}/backend/dist/database/seeds/seed-assets.js`);
      await db.query('BEGIN');
      await seedAssets(db, 300);
      await db.query('COMMIT');
      await redis.connect();
      // Invalidate asset-list keys only. Keep sessions, history and other data.
      for await (const keys of redis.scanStream({ match: 'assets:list:*', count: 100 })) {
        if (keys.length) await redis.del(...keys);
      }
      pass('Backed up the private DB and loaded AST-001..AST-300 with the existing backend seedAssets');
    } else {
      pass('Reused all 300 existing seed assets without rewriting devices, stock or history');
    }
    const rows = (await db.query(`SELECT a.id,a.asset_code AS code,a.name,a.category,a.status,a.criticality,
      a.manufacturer,a.model,a.serial_number AS "serialNumber",a.operating_hours AS "operatingHours",
      a.specifications,l.name AS location FROM assets a LEFT JOIN locations l ON l.id=a.location_id
      WHERE a.asset_code=ANY($1) AND a.is_active=true ORDER BY a.asset_code`, [codes])).rows;
    assert.deepEqual(rows.map(r => r.code), codes);
    assert.equal(new Set(rows.map(r => r.id)).size, 300);
    const login = await call('auth/login', { method: 'POST', body: {
      username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD,
    } });
    assert.equal(login.user.role.name, 'TECHNICIAN');
    assert.equal(login.user.isActive, true);
    const token = login.accessToken;
    const me = await call('auth/me', { token });
    assert.equal(me.id, login.user.id);
    await call('assets/inspect/AST-001', { expected: 401 });
    pass('A real TECHNICIAN can sign in and restore the profile; inspection requires authentication');
    const seen = new Set();
    let page = 1;
    let pages;
    do {
      const list = await call(`assets?page=${page}&limit=25&sortBy=assetCode&sortOrder=ASC`, { token });
      assert.equal(list.meta.page, page);
      assert.equal(list.meta.limit, 25);
      assert.ok(Array.isArray(list.data));
      pages ??= list.meta.totalPages;
      assert.equal(list.meta.totalPages, pages, 'Dataset changed while paging.');
      assert.ok(pages > 0 && pages < 100);
      for (const asset of list.data) {
        assert.ok(!seen.has(asset.assetCode), 'Duplicate asset across pages.');
        seen.add(asset.assetCode);
      }
      page++;
    } while (page <= pages);
    assert.ok(codes.every(code => seen.has(code)), 'Pagination must include the entire 300-asset seed.');
    pass(`Paginated through ${pages} backend pages; none of the 300 seed devices is missing or duplicated`);
    const assets = new Array(rows.length);
    let next = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < rows.length) {
        const index = next++;
        const row = rows[index];
        const label = await call(`assets/${row.id}/qr-code`, { token });
        const payload = JSON.parse(label.qrRawContent);
        assert.equal(payload.app, 'SMART_CMMS');
        assert.equal(payload.v, '1.0');
        assert.equal(payload.assetId, row.id);
        assert.equal(payload.assetCode, row.code);
        assert.equal(payload.name, row.name);
        assert.match(label.qrDataUrl, /^data:image\/png;base64,/);
        const png = Buffer.from(label.qrDataUrl.split(',')[1], 'base64');
        assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        assets[index] = { ...row, operatingHours: Number(row.operatingHours), qrRawContent: label.qrRawContent,
          qrDataUrl: label.qrDataUrl };
        if ((index + 1) % 50 === 0) console.log(`Backend QR labels: ${index + 1}/300`);
      }
    }));
    pass('All 300 backend JSON labels and actual PNG images match database UUIDs, codes and Vietnamese names');
    for (const code of ['AST-001', 'AST-005', 'AST-006', 'AST-150', 'AST-300']) {
      const asset = assets.find(a => a.code === code);
      writeFileSync(`${output}/qr-300-${code}.png`, Buffer.from(asset.qrDataUrl.split(',')[1], 'base64'));
    }
    writeFileSync(fixturePath, JSON.stringify({ checkedAt: new Date().toISOString(), database: process.env.DB_NAME,
      base, passed: true, count: assets.length, backup, seedSource: 'backend/src/database/seeds/seed-assets.ts:seedAssets',
      pages, checks, assets }, null, 2));
    console.log('Saved qr-300-fixture.json and sample PNGs; no credentials or tokens included.');
  } catch (error) { await db.query('ROLLBACK').catch(() => {}); throw error; }
  finally { redis.disconnect(); await db.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
