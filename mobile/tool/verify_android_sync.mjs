// Native Android acceptance on the project emulator; preserves existing outbox.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { command, shell, screenshot, nodes, tap } from './verify_android_auth.mjs';
import { press, seek, top, signIn, workScreen, label, emulatorWarnings } from './android_work_order_ui.mjs';
const output = fileURLToPath(new URL('../build/verification/', import.meta.url));
const apk = fileURLToPath(new URL('../build/app/outputs/flutter-apk/app-debug.apk', import.meta.url));
const base = process.env.MOBILE_API_BASE_URL || 'http://127.0.0.1:3000/api/v1';
const checks = [];
let context;
function report(status = 'running', error) {
  if (context) writeFileSync(`${output}/sync-android-report.json`, JSON.stringify({ ...context,
    checkedAt: new Date().toISOString(), status, checks, emulatorWarnings, ...(error ? { error } : {}) }, null, 2));
}
function pass(name) { checks.push(name); console.log(`PASS: ${name}`); report(); }
async function api(path, token, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(`${base}/${path}`, { method, headers: { 'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(15000) });
  assert.ok(r.ok, `${method} ${path}: HTTP ${r.status}`);
  return (await r.json()).data;
}
async function eventually(read, predicate, message) {
  for (let i = 0; i < 60; i++) { const value = await read(); if (predicate(value)) return value; await delay(1000); }
  throw Error(message);
}
async function network(enabled) {
  shell('svc', 'wifi', enabled ? 'enable' : 'disable'); shell('svc', 'data', enabled ? 'enable' : 'disable');
  await delay(enabled ? 3000 : 1500);
}
async function navigate(target) {
  await press('Công việc được giao', { exact: false });
  await press('Khẩn cấp'); await press(target.code, { exact: false, scroll: true });
}
async function backHome() { await press('Quay lại'); await press('Quay lại'); }
function snapshot(name) {
  shell('am', 'force-stop', 'com.example.smart_cmms_mobile');
  const file = `${output}/sync-android-${name}.db`;
  for (const suffix of ['', '-wal', '-shm']) {
    const destination = file + suffix;
    if (existsSync(destination)) unlinkSync(destination);
    try { writeFileSync(destination, command(['exec-out', 'run-as', 'com.example.smart_cmms_mobile', 'cat', `databases/smart_cmms_offline_v1.db${suffix}`], { binary: true, label: 'copy project app SQLite' })); }
    catch (error) { if (!suffix) throw error; }
  }
  const db = new DatabaseSync(file);
  try { return db.prepare('SELECT uuid,target_id,status,resolved,envelope FROM operations ORDER BY sequence').all(); }
  finally { db.close(); }
}
function verifyInstalled() {
  const installed = shell('pm', 'path', 'com.example.smart_cmms_mobile').trim().split(/\r?\n/)[0].replace(/^package:/, '');
  assert.ok(installed.startsWith('/data/app/') && installed.endsWith('/base.apk'));
  assert.equal(shell('sha256sum', installed).match(/^[0-9a-f]{64}/i)?.[0].toLowerCase(), context.apiApkSha256);
}
async function recoveryButton(uuid) {
  await top();
  for (let i = 0; i < 20; i++) {
    const visible = nodes(await workScreen());
    const uuidNode = visible.find(n => label(n).startsWith('Mã thao tác:') && label(n).includes(uuid));
    if (uuidNode) {
      const rect = uuidNode.bounds.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.slice(1).map(Number);
      if (rect && rect[3] > rect[1] && rect[1] >= 140 && rect[3] < 1180) {
        const button = visible.filter(n => n.clickable === 'true' && label(n) === 'Lấy dữ liệu máy chủ')
          .map(n => ({ node: n, rect: n.bounds.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.slice(1).map(Number) }))
          // Flutter may expose selectable UUID bounds as the entire Card.
          .filter(n => n.rect && n.rect[3] <= 1216 && n.rect[3] > n.rect[1] &&
            (n.rect[1] >= rect[1] && n.rect[3] <= rect[3] || n.rect[1] >= rect[3] && n.rect[1] - rect[3] < 280))
          .sort((a, b) => a.rect[1] - b.rect[1])[0];
        if (button) return button.node;
      }
    }
    shell('input', 'swipe', '675', '1100', '675', '600', '700');
  }
  throw Error('Expected the visible recovery control belonging to this exact operation.');
}
async function finishRecovery(db, initial) {
  const button = await recoveryButton(context.conflictOperationUuid);
  screenshot('sync-conflict-android.png');
  tap(button); await seek('Lấy dữ liệu máy chủ?'); await press('Lấy dữ liệu máy chủ');
  await delay(2000); screenshot('sync-reconciled-android.png');
  const final = snapshot('final'), recovered = final.find(o => o.uuid === context.conflictOperationUuid);
  assert.equal(recovered.resolved, 1); assert.equal(recovered.status, 'CONFLICT');
  assert.ok(initial.every(o => final.some(item => item.uuid === o.uuid)), 'Existing outbox history must be retained.');
  assert.equal(Number((await db.query('SELECT count(*) AS n FROM sync_operations WHERE client_operation_uuid=$1', [context.operationUuid])).rows[0].n), 1);
  context.preservedExistingUUIDs = initial.length; context.finalOperationCount = final.length;
  pass('Explicit conflict recovery archives the rejected intent, loads server state and preserves prior outbox history');
  report('passed');
}
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  assert.match(process.env.ANDROID_SERIAL || 'emulator-5554', /^emulator-\d+$/);
  const fixture = JSON.parse(readFileSync(`${output}/sync-live-fixture.json`, 'utf8'));
  assert.equal(fixture.database, process.env.DB_NAME);
  const target = fixture.orders.android, conflict = fixture.orders.androidConflict;
  const login = await api('auth/login', null, { username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD });
  const token = login.accessToken;
  assert.equal(login.user.id, fixture.technicianId);
  if (process.argv.includes('--resume-recovery')) {
    const saved = JSON.parse(readFileSync(`${output}/sync-android-report.json`, 'utf8'));
    assert.equal(saved.apiApkSha256, createHash('sha256').update(readFileSync(apk)).digest('hex'));
    assert.equal(saved.targetId, target.id); assert.equal(saved.conflictId, conflict.id);
    assert.equal(saved.checks.length, 4); assert.ok(saved.conflictOperationUuid);
    context = { ...saved, resumedRecovery: true }; delete context.error;
    checks.push(...saved.checks); verifyInstalled(); report();
    const initialDb = new DatabaseSync(`${output}/sync-android-initial.db`);
    const initial = initialDb.prepare('SELECT uuid FROM operations ORDER BY sequence').all(); initialDb.close();
    await network(true); await signIn(); await press('Trạng thái đồng bộ');
    const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
      database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
    try {
      await db.connect();
      assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
      const receipt = (await db.query('SELECT user_id,target_id,status FROM sync_operations WHERE client_operation_uuid=$1', [saved.conflictOperationUuid])).rows[0];
      assert.equal(receipt.status, 'CONFLICT'); assert.equal(receipt.user_id, fixture.technicianId); assert.equal(receipt.target_id, conflict.id);
      await finishRecovery(db, initial);
    } finally { await db.end(); }
    return;
  }
  for (const wo of [target, conflict]) {
    assert.ok(wo.title.startsWith('[SV05 SYNC '));
    assert.equal((await api(`work-orders/${wo.id}`, token)).status, 'ASSIGNED', 'Prepare fresh sync fixtures.');
  }
  context = { startedAt: new Date().toISOString(), mode: 'native-android-live-sync', database: process.env.DB_NAME,
    androidApiLevel: Number(shell('getprop', 'ro.build.version.sdk').trim()),
    apiApkSha256: createHash('sha256').update(readFileSync(apk)).digest('hex'), targetId: target.id, conflictId: conflict.id };
  report();
  if (process.argv.includes('--skip-install')) {
    verifyInstalled();
    context.installation = 'preinstalled-hash-verified';
  } else { console.log('Stage: installing current APK'); command(['install', '-r', apk]); }
  context.stage = 'sign-in'; report(); console.log('Stage: restoring the project account');
  await network(true); await signIn();
  const initial = snapshot('initial'); context.initialOperationCount = initial.length;
  context.stage = 'download'; report(); console.log('Stage: downloading both uniquely identified Work Orders');
  await signIn(); await navigate(conflict); await backHome(); await navigate(target);
  pass('Updated APK opens with the existing account and downloads current Sync API versions');
  await network(false); await press('Bắt đầu làm', { scroll: true });
  await seek('Có thay đổi chỉ lưu trên máy, chờ đồng bộ.', { scroll: true });
  assert.equal((await api(`work-orders/${target.id}`, token)).status, 'ASSIGNED');
  const pending = snapshot('pending').find(o => o.target_id === target.id);
  assert.equal(pending.status, 'PENDING'); context.operationUuid = pending.uuid;
  await signIn(); await navigate(target); await seek('Có thay đổi chỉ lưu trên máy, chờ đồng bộ.', { scroll: true });
  screenshot('sync-offline-restored-android.png'); await backHome(); await press('Trạng thái đồng bộ');
  pass('Offline Start survives process restart with one persistent UUID and no server mutation');
  await network(true);
  const started = await eventually(() => api(`work-orders/${target.id}`, token), wo => wo.status === 'IN_PROGRESS', 'Automatic reconnect sync did not reach the server.');
  context.sequenceAfterSync = started.syncSequence;
  await delay(2000); // Allow the local receipt transaction to finish after HTTP.
  const synced = snapshot('synced').find(o => o.uuid === pending.uuid); assert.equal(synced.status, 'SYNCED');
  await signIn(); await press('Trạng thái đồng bộ'); await seek(pending.uuid, { scroll: true }); screenshot('sync-success-android.png');
  await top(); await press('Đồng bộ ngay'); await delay(1500);
  assert.equal((await api(`work-orders/${target.id}`, token)).syncSequence, started.syncSequence);
  pass('Reconnect auto-sync marks the same UUID SYNCED; manual sync does not repeat the mutation');
  await press('Quay lại'); await navigate(conflict); await network(false); await press('Bắt đầu làm', { scroll: true });
  await seek('Có thay đổi chỉ lưu trên máy, chờ đồng bộ.', { scroll: true });
  const stale = snapshot('conflict-pending').find(o => o.target_id === conflict.id);
  assert.equal(stale.status, 'PENDING'); context.conflictOperationUuid = stale.uuid;
  await signIn(); await press('Trạng thái đồng bộ');
  await api(`work-orders/${conflict.id}/status`, token, { status: 'IN_PROGRESS' }, 'PATCH');
  await network(true);
  const db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  try {
    await db.connect(); assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, 'smart_cmms_mobile_dev');
    await eventually(() => db.query('SELECT status FROM sync_operations WHERE client_operation_uuid=$1', [stale.uuid]), r => r.rows[0]?.status === 'CONFLICT', 'Expected a version conflict receipt.');
    await seek(stale.uuid, { scroll: true }); screenshot('sync-conflict-android.png');
    pass('A change by another client returns CONFLICT instead of overwriting the server');
    await finishRecovery(db, initial);
  } finally { await db.end(); }
}
main().catch(error => { console.error(error.message); report('failed', error.message); process.exitCode = 1; })
  .finally(async () => { try { await network(true); } catch {} });
