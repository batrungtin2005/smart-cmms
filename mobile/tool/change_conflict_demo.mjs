// Advance only a labelled SV05 demo Work Order while the mobile app is offline.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(`${root}/.env`)) loadEnvFile(`${root}/.env`);
const fixture = JSON.parse(readFileSync(`${root}/mobile/build/verification/sync-live-fixture.json`, 'utf8'));
const key = process.argv[2] || 'android';
async function main() {
  assert.ok(['android', 'androidConflict'].includes(key), 'Choose android or androidConflict only.');
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'));
  assert.equal(fixture.database, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(fixture.base).hostname));
  const job = fixture.orders[key];
  assert.ok(job && job.title.startsWith('[SV05 SYNC '));
  async function call(path, { token, method = 'GET', body } = {}) {
    const response = await fetch(`${fixture.base}/${path}`, { method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
    assert.equal(response.status, 200, `${method} ${path}: unexpected HTTP status`);
    return (await response.json()).data;
  }
  const login = await call('auth/login', { method: 'POST', body: {
    username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD,
  } });
  assert.equal(login.user.role.name, 'TECHNICIAN');
  const token = login.accessToken;
  const before = await call(`work-orders/${job.id}`, { token });
  assert.equal(before.title, job.title);
  assert.equal(before.workOrderCode, job.code);
  assert.equal(before.assignedTechnicianId, login.user.id);
  assert.equal(before.status, 'IN_PROGRESS', 'Start/resume this demo Work Order online, then queue Pause offline first.');
  await call(`work-orders/${job.id}/status`, { token, method: 'PATCH',
    body: { status: 'ON_HOLD', reason: 'Đối chiếu máy chủ — demo CONFLICT SV05' } });
  await call(`work-orders/${job.id}/status`, { token, method: 'PATCH', body: { status: 'IN_PROGRESS' } });
  const after = await call(`work-orders/${job.id}`, { token });
  assert.ok(after.syncSequence > before.syncSequence);
  writeFileSync(`${root}/mobile/build/verification/conflict-demo-change.json`, JSON.stringify({
    checkedAt: new Date().toISOString(), database: fixture.database, key, workOrderId: job.id, code: job.code,
    beforeSequence: before.syncSequence, afterSequence: after.syncSequence, status: after.status,
  }, null, 2));
  console.log(`PASS: ${job.code} advanced from sequence ${before.syncSequence} to ${after.syncSequence}. Reconnect mobile and open Sync status.`);
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
