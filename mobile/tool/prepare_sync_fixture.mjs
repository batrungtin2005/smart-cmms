// Fresh, labelled fixtures for the Flutter live Sync API acceptance test.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
const base = process.env.MOBILE_API_BASE_URL || 'http://127.0.0.1:3000/api/v1';
async function call(path, token, method = 'GET', body) {
  const r = await fetch(`${base}/${path}`, { method, headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  assert.ok(r.ok, `${method} ${path}: HTTP ${r.status}`);
  return (await r.json()).data;
}
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'));
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD, database: process.env.DB_NAME });
  try {
    await db.connect();
    assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
    const admin = await call('auth/login', null, 'POST', { username: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD });
    const tech = await call('auth/login', null, 'POST', { username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD });
    const asset = (await db.query("SELECT id FROM assets WHERE asset_code='AST-MOBILE-QR-001' AND is_active=true")).rows[0];
    assert.ok(asset, 'Prepare mobile asset fixture first.');
    let other = (await db.query("SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='TECHNICIAN' AND u.is_active=true AND u.id<>$1 LIMIT 1", [tech.user.id])).rows[0];
    if (!other) {
      const role = (await db.query("SELECT id FROM roles WHERE name='TECHNICIAN'")).rows[0];
      const username = `sv05_sync_other_${Date.now()}`;
      other = await call('auth/users', admin.accessToken, 'POST', { username, email: `${username}@smartcmms.test`,
        password: randomUUID(), fullName: 'Kỹ thuật viên thử xung đột SV05', roleId: role.id });
    }
    const stamp = Date.now();
    const rawPart = await call('parts', admin.accessToken, 'POST', { partCode: `PART-MOBILE-SYNC-${stamp}`,
      name: 'Vòng bi thử đồng bộ SV05', category: 'Dữ liệu thử SV05', unit: 'Cái', unitPrice: 12500, currentStock: 10 });
    const part = rawPart.data || rawPart;
    const orders = {};
    for (const key of ['chain', 'cancel', 'approve', 'lost', 'conflict', 'reassigned', 'android', 'androidConflict']) {
      const wo = await call('work-orders', admin.accessToken, 'POST', { assetId: asset.id,
        title: `[SV05 SYNC ${stamp}] ${key}`, priority: 'CRITICAL', type: 'INSPECTION', description: 'Dữ liệu thử đồng bộ tuần 4–5 trên database mobile riêng.' });
      const assigned = await call(`work-orders/${wo.id}/assign`, admin.accessToken, 'PATCH', { assignedTechnicianId: tech.user.id });
      orders[key] = { id: assigned.id, code: assigned.workOrderCode, title: assigned.title };
    }
    const output = `${root}/mobile/build/verification`;
    mkdirSync(output, { recursive: true });
    writeFileSync(`${output}/sync-live-fixture.json`, JSON.stringify({ createdAt: new Date().toISOString(),
      database: process.env.DB_NAME, base, technicianId: tech.user.id, otherTechnicianId: other?.id ?? null,
      partId: part.id, partCode: part.partCode, initialStock: 10, orders }, null, 2));
    console.log('PASS: Created 8 labelled Work Orders and one separate part for Flutter/Android sync acceptance. No tokens saved.');
  } finally { await db.end(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
