// Sunday acceptance on the project emulator, using the production debug APK.
// Never clears app data; physical Android acceptance is recorded separately.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { command, shell, screenshot, nodes, tap, enterText, waitFor } from './verify_android_auth.mjs';
import { press, seek, fill, top, signIn, workScreen, label, hideKeyboard, emulatorWarnings } from './android_work_order_ui.mjs';

const output = fileURLToPath(new URL('../build/verification/', import.meta.url));
const apk = fileURLToPath(new URL('../build/sunday/smart-cmms-develop-bbba308-api3001-debug.apk', import.meta.url));
const reportFile = `${output}/sunday-android-report.json`;
const pkg = 'com.example.smart_cmms_mobile';
const partName = 'Vòng bi thử đồng bộ SV05';
const base = process.env.MOBILE_API_BASE_URL || 'http://127.0.0.1:3001/api/v1';
let context, db, token, fixture;
function save(status = 'running', error) {
  if (context) writeFileSync(reportFile, JSON.stringify({ ...context, status,
    checkedAt: new Date().toISOString(), emulatorWarnings, ...(error ? { error } : {}) }, null, 2));
}
async function stage(name, action) {
  if (context.checks.includes(name)) return;
  context.stage = name; save(); console.log(`Stage: ${name}`);
  await action(); context.checks.push(name); save(); console.log(`PASS: ${name}`);
}
async function api(path, body, method = body ? 'POST' : 'GET', auth = token, expected = 200) {
  const r = await fetch(`${base}/${path}`, { method, headers: { 'Content-Type': 'application/json',
    ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000) });
  assert.equal(r.status, expected, `${method} ${path}: HTTP ${r.status}`);
  return (await r.json()).data;
}
async function eventually(read, predicate, message) {
  for (let i = 0; i < 60; i++) { const v = await read(); if (predicate(v)) return v; await delay(1000); }
  throw Error(message);
}
async function network(on) {
  shell('svc', 'wifi', on ? 'enable' : 'disable'); shell('svc', 'data', on ? 'enable' : 'disable');
  await delay(on ? 3000 : 1500);
}
function snapshot(name) {
  shell('am', 'force-stop', pkg);
  const file = `${output}/sunday-${name}.db`;
  for (const suffix of ['', '-wal', '-shm']) {
    if (existsSync(file + suffix)) unlinkSync(file + suffix);
    try { writeFileSync(file + suffix, command(['exec-out', 'run-as', pkg, 'cat',
      `databases/smart_cmms_offline_v1.db${suffix}`], { binary: true, label: 'snapshot project SQLite' })); }
    catch (e) { if (!suffix) throw e; }
  }
  const sqlite = new DatabaseSync(file);
  try { return sqlite.prepare('SELECT uuid,target_id,type,status,resolved,payload,envelope FROM operations ORDER BY sequence').all(); }
  finally { sqlite.close(); }
}
function verifyInstalled(hash) {
  const path = shell('pm', 'path', pkg).trim().split(/\r?\n/)[0].replace(/^package:/, '');
  assert.ok(path.startsWith('/data/app/') && path.endsWith('/base.apk'));
  assert.equal(shell('sha256sum', path).match(/^[0-9a-f]{64}/i)?.[0], hash);
  assert.match(shell('dumpsys', 'package', pkg), /versionCode=1\b/);
}
async function navigate(order) {
  await press('Công việc được giao', { exact: false }); await press('Khẩn cấp');
  await press(order.code, { exact: false, scroll: true });
}
async function queuePage() { await signIn(); await press('Trạng thái đồng bộ'); }
async function scanAsset(cached) {
  await press('Quét mã QR thiết bị');
  const asset = JSON.parse(readFileSync(`${output}/assets-api-report.json`, 'utf8'));
  let xml = await waitFor(x => x.includes(asset.name) || x.includes('permission_allow_foreground_only_button') || x.includes('permission_allow_button'), 'Camera result/permission unavailable.');
  if (!xml.includes(asset.name)) {
    tap(nodes(xml).find(n => n['resource-id']?.endsWith('/permission_allow_foreground_only_button') || n['resource-id']?.endsWith('/permission_allow_button')));
  }
  await waitFor(x => x.includes(asset.name) && x.includes('Chi tiết tài sản'), 'Expected the fixture QR decoded by Android camera.');
  if (cached) await seek('Dữ liệu đã lưu trên máy', { scroll: true });
  await seek(cached ? 'Lịch sử đã lưu trên máy' : 'Tổng cộng', { scroll: true });
  screenshot(cached ? 'sunday-offline-qr-history.png' : 'sunday-online-qr-history.png');
  await top(); await press('Về trang chính');
}
async function changeServer(order) {
  const before = await api(`work-orders/${order.id}`);
  assert.equal(before.status, 'IN_PROGRESS');
  await api(`work-orders/${order.id}/status`, { status: 'ON_HOLD', reason: 'SV05 Saturday isolated conflict fixture' }, 'PATCH');
  const after = await api(`work-orders/${order.id}/status`, { status: 'IN_PROGRESS' }, 'PATCH');
  assert.ok(after.syncSequence > before.syncSequence);
  return { before: before.syncSequence, after: after.syncSequence };
}
async function receipt(uuid) {
  return (await db.query('SELECT status,target_id,user_id FROM sync_operations WHERE client_operation_uuid=$1', [uuid])).rows[0];
}
async function recoveryButton(uuid, text) {
  await top();
  const rect = n => n.bounds.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.slice(1).map(Number);
  for (let i = 0; i < 30; i++) {
    const visible = nodes(await workScreen());
    const index = visible.findIndex(n => label(n).startsWith('Mã thao tác:') && label(n).includes(uuid));
    if (index >= 0) {
      // Flutter's reading order keeps each card's actions after its UUID.
      // The UUID itself may be clipped while the action below it is visible.
      const next = visible.findIndex((n, j) => j > index && label(n).startsWith('Mã thao tác:'));
      const scoped = visible.slice(index + 1, next < 0 ? undefined : next).find(n => {
        const area = rect(n);
        return n.clickable === 'true' && n.enabled !== 'false' && label(n) === text && area &&
          area[1] >= 140 && area[3] < 1216 && area[3] > area[1];
      });
      if (scoped) return scoped;
    }
    const card = visible.find(n => label(n).startsWith('Mã thao tác:') && label(n).includes(uuid));
    const area = card && rect(card);
    if (area && area[3] > area[1] && area[1] >= 140) {
      const button = visible.filter(n => n.clickable === 'true' && label(n) === text)
        .map(n => ({ node: n, area: rect(n) }))
        .filter(n => n.area && n.area[3] > n.area[1] && n.area[3] < 1216 && n.area[1] >= 140 &&
          (n.area[1] >= area[1] && n.area[3] <= area[3] || n.area[1] >= area[3] && n.area[1] - area[3] < 300))
        .sort((a, b) => a.area[1] - b.area[1])[0];
      if (button) return button.node;
    }
    shell('input', 'swipe', '675', '1100', '675', '670', '700');
  }
  throw Error(`Recovery button unavailable for exact UUID ${uuid}.`);
}
async function main() {
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.equal(process.env.DB_PORT, '5433');
  assert.equal(new URL(base).port, '3001');
  assert.equal(process.env.ANDROID_SERIAL, 'emulator-5556');
  assert.ok(['localhost', '127.0.0.1'].includes(process.env.DB_HOST || 'localhost'));
  assert.ok(['localhost', '127.0.0.1'].includes(new URL(base).hostname));
  assert.match(process.env.ANDROID_SERIAL || 'emulator-5554', /^emulator-\d+$/);
  fixture = JSON.parse(readFileSync(`${output}/sync-live-fixture.json`, 'utf8'));
  assert.equal(fixture.database, process.env.DB_NAME);
  const target = fixture.orders.android, discard = fixture.orders.androidConflict;
  assert.ok([target, discard].every(o => o.title.startsWith('[SV05 SYNC ')));
  const hash = createHash('sha256').update(readFileSync(apk)).digest('hex');
  if (process.argv.includes('--resume')) {
    context = JSON.parse(readFileSync(reportFile, 'utf8'));
    assert.equal(context.apkSha256, hash); assert.equal(context.targetId, target.id);
    assert.equal(context.discardId, discard.id); delete context.error; context.resumed = true;
    verifyInstalled(hash);
  } else {
    assert.ok(!existsSync(reportFile), 'Keep the previous run; use --resume with the same fixtures, or archive its report before a fresh run.');
    context = { startedAt: new Date().toISOString(), mode: 'native-sunday-clean-develop', version: '1.0.0+1',
      androidApiLevel: Number(shell('getprop', 'ro.build.version.sdk').trim()), apkSha256: hash,
      targetId: target.id, discardId: discard.id, base, fixtureCreatedAt: fixture.createdAt,
      workOrders: { material: target, discard }, part: { id: fixture.partId, code: fixture.partCode },
      physicalAndroidTested: false, iosTested: false, checks: [] };
  }
  const login = await api('auth/login', { username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD }, 'POST', null);
  assert.equal(login.user.id, fixture.technicianId); token = login.accessToken;
  db = new pg.Client({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME, user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD });
  await db.connect();
  assert.equal((await db.query('SELECT current_database() AS name')).rows[0].name, process.env.DB_NAME);

  await stage('Install the versioned APK without clearing existing app data', async () => {
    command(['install', '-r', apk]);
    verifyInstalled(hash);
    await network(true); await signIn();
    context.initialUUIDs = snapshot('initial').map(o => o.uuid);
    assert.equal(context.initialUUIDs.length, 0, 'Sunday starts on the dedicated fresh AVD with an empty outbox.');
    assert.ok(!snapshot('initial-check').some(o => [target.id, discard.id].includes(o.target_id)));
  });
  await stage('Download QR history, both jobs and the exact part search online', async () => {
    await network(true); await signIn(); await scanAsset(false);
    for (const order of [discard, target]) {
      await signIn(); await navigate(order);
      const before = await api(`work-orders/${order.id}`); assert.ok(['ASSIGNED', 'IN_PROGRESS'].includes(before.status));
      if (before.status === 'ASSIGNED') await press('Bắt đầu làm', { scroll: true });
      await eventually(() => api(`work-orders/${order.id}`), v => v.status === 'IN_PROGRESS', 'Online start did not reach the backend.');
    }
    await press('Thêm phụ tùng', { scroll: true }); await fill('Tìm mã hoặc tên phụ tùng', fixture.partCode);
    await press('Tìm phụ tùng'); await seek(partName, { scroll: true });
    await signIn();
  });
  await stage('Offline camera QR and history work; material request survives app restart', async () => {
    await network(false);
    const existing = snapshot('before-material').find(o => o.target_id === target.id && o.type === 'REQUEST_MATERIALS');
    await signIn();
    if (!existing) {
      await scanAsset(true); await navigate(target);
      await press('Thêm phụ tùng', { scroll: true }); await fill('Tìm mã hoặc tên phụ tùng', fixture.partCode);
      await press('Tìm phụ tùng'); await press(partName, { exact: false, scroll: true });
      await fill('Số lượng', '6'); await fill('Ghi chú yêu cầu vật tư', 'SV05 Sunday native offline');
      await press('Gửi yêu cầu vật tư', { scroll: true });
      await seek('Thay đổi vật tư này đang chờ đồng bộ.', { scroll: true });
    }
    const rows = snapshot('offline-material');
    const pending = rows.filter(o => o.target_id === target.id && o.status === 'PENDING');
    assert.equal(pending.length, 1); assert.equal(pending[0].type, 'REQUEST_MATERIALS');
    context.materialUuid = pending[0].uuid; save();
    await signIn(); await navigate(target); await seek('Thay đổi vật tư này đang chờ đồng bộ.', { scroll: true });
    screenshot('sunday-offline-material-restored.png');
    assert.equal(snapshot('restarted').find(o => o.uuid === context.materialUuid).status, 'PENDING');
    assert.equal((await db.query('SELECT count(*)::int n FROM material_requests WHERE work_order_id=$1', [target.id])).rows[0].n, 0);
  });
  await stage('A concurrent server change returns a real CONFLICT receipt', async () => {
    if ((await receipt(context.materialUuid))?.status !== 'CONFLICT') {
      context.materialSequences = await changeServer(target); save();
    }
    await queuePage(); await network(true);
    const rejected = await eventually(() => receipt(context.materialUuid), v => v?.status === 'CONFLICT', 'Material operation did not reach CONFLICT.');
    assert.equal(rejected.target_id, target.id); assert.equal(rejected.user_id, fixture.technicianId);
    await delay(2000); await recoveryButton(context.materialUuid, 'Thử lại (Retry)');
    screenshot('sunday-material-conflict.png');
  });
  await stage('Retry creates a new UUID and one material request, preserving the conflict receipt', async () => {
    await network(true);
    const existing = snapshot('before-retry').find(o => JSON.parse(o.payload).retryOf === context.materialUuid);
    await queuePage();
    if (!existing) {
      tap(await recoveryButton(context.materialUuid, 'Thử lại (Retry)'));
      await seek('Thử lại thao tác?'); await press('Thử lại');
    }
    await eventually(() => db.query('SELECT count(*)::int n FROM material_requests WHERE work_order_id=$1', [target.id]), r => r.rows[0].n === 1, 'Retry did not create exactly one request.');
    await delay(3000); const rows = snapshot('retried');
    const old = rows.find(o => o.uuid === context.materialUuid);
    assert.equal(old.status, 'CONFLICT'); assert.equal(old.resolved, 1);
    const replacement = rows.find(o => JSON.parse(o.payload).retryOf === old.uuid);
    assert.ok(replacement); assert.notEqual(replacement.uuid, old.uuid); assert.equal(replacement.status, 'SYNCED');
    context.retryUuid = replacement.uuid;
    assert.equal((await receipt(old.uuid)).status, 'CONFLICT'); assert.equal((await receipt(replacement.uuid)).status, 'SYNCED');
    await queuePage(); await seek(replacement.uuid, { scroll: true }); screenshot('sunday-retry-synced.png');
  });
  await stage('Discard archives a second real conflict and retains prior outbox history', async () => {
    let pending = snapshot('before-discard').find(o => o.target_id === discard.id && o.type === 'PAUSE_WORK_ORDER');
    if (!pending) {
      await network(true); await signIn(); await navigate(discard); await network(false);
      await press('Tạm dừng công việc', { scroll: true });
      // Android merges this card's heading into the empty EditText semantics.
      // Its confirmation action remains a separately accessible control.
      await seek('Xác nhận tạm dừng', { exact: true, scroll: true });
      const input = nodes(await workScreen()).find(n => n.class === 'android.widget.EditText');
      assert.ok(input); tap(input); await enterText('SV05 Sunday discard'); await hideKeyboard();
      await press('Xác nhận tạm dừng', { scroll: true });
      // Wait for the local transaction/UI acknowledgement before force-stop.
      await seek('Có thay đổi chỉ lưu trên máy, chờ đồng bộ.', { scroll: true });
      pending = snapshot('discard-pending').find(o => o.target_id === discard.id && o.type === 'PAUSE_WORK_ORDER');
    }
    assert.ok(pending); context.discardUuid = pending.uuid; save();
    if ((await receipt(pending.uuid))?.status !== 'CONFLICT') {
      context.discardSequences = await changeServer(discard); save();
    }
    await queuePage(); await network(true);
    await eventually(() => receipt(pending.uuid), v => v?.status === 'CONFLICT', 'Pause operation did not reach CONFLICT.');
    if (!pending.resolved) {
      await delay(2000); tap(await recoveryButton(pending.uuid, 'Hủy thao tác (Discard)'));
      await seek('Hủy thao tác trên máy?'); await press('Hủy thao tác'); await delay(2500);
    }
    screenshot('sunday-discard-complete.png');
    const final = snapshot('final'), archived = final.find(o => o.uuid === pending.uuid);
    assert.equal(archived.status, 'CONFLICT'); assert.equal(archived.resolved, 1);
    assert.ok(context.initialUUIDs.every(uuid => final.some(o => o.uuid === uuid)));
    assert.equal((await api(`work-orders/${discard.id}`)).status, 'IN_PROGRESS');
    assert.equal((await receipt(pending.uuid)).status, 'CONFLICT');
    context.preservedPriorOperations = context.initialUUIDs.length; context.finalOperationCount = final.length;
  });
  await stage('Material remains PENDING and stock is unchanged until warehouse approval', async () => {
    const requests = (await db.query('SELECT id,status FROM material_requests WHERE work_order_id=$1', [target.id])).rows;
    assert.equal(requests.length, 1); assert.equal(requests[0].status, 'PENDING');
    const items = (await db.query('SELECT part_id,quantity FROM material_request_items WHERE request_id=$1', [requests[0].id])).rows;
    assert.equal(items.length, 1); assert.equal(items[0].part_id, fixture.partId); assert.equal(items[0].quantity, 6);
    assert.equal(Number((await db.query('SELECT current_stock FROM parts WHERE id=$1', [fixture.partId])).rows[0].current_stock), 10);
    context.materialRequest = { ...requests[0], items }; context.stockAfter = 10;
    await signIn(); await navigate(target); await seek('Chờ duyệt', { scroll: true });
    screenshot('sunday-material-pending-warehouse.png');
  });
  await stage('Warehouse approval and technician completion persist without a second stock deduction', async () => {
    await network(true); await signIn(); await navigate(target);
    const admin = await api('auth/login', { username: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD }, 'POST', null);
    let current = await api(`work-orders/${target.id}`);
    if (current.status === 'IN_PROGRESS') {
      await fill('Nguyên nhân', 'Vong bi mon');
      await fill('Cách xử lý', 'Thay vong bi');
      await fill('Ghi chú thêm', 'Da chay thu');
      const request = (await db.query('SELECT status FROM material_requests WHERE id=$1', [context.materialRequest.id])).rows[0];
      if (request.status === 'PENDING') {
        assert.equal((await seek('Hoàn thành', { exact: true, scroll: true })).enabled, 'false');
        await api(`material-requests/${context.materialRequest.id}/approve`, null, 'PATCH', admin.accessToken);
      } else assert.equal(request.status, 'APPROVED');
      await press('Cập nhật công việc'); await seek('Đã cấp vật tư', { scroll: true });
      screenshot('sunday-material-approved.png');
      await press('Hoàn thành', { scroll: true }); await seek('Xác nhận kết quả', { scroll: true });
      await press('Xác nhận hoàn thành', { scroll: true });
      await seek('Đã hoàn thành, chờ quản lý nghiệm thu.', { scroll: true });
      current = await api(`work-orders/${target.id}`);
    }
    assert.equal(current.status, 'COMPLETED');
    const normalized = text => (text || '').replace(/\s/g, '').toLowerCase();
    assert.equal(normalized(current.rootCause), 'vongbimon');
    assert.equal(normalized(current.solution), 'thayvongbi');
    assert.equal(current.parts.find(p => p.partId === fixture.partId).quantityUsed, 6);
    const stock = Number((await db.query('SELECT current_stock FROM parts WHERE id=$1', [fixture.partId])).rows[0].current_stock);
    assert.equal(stock, 4); context.stockAfterApprovalAndCompletion = stock;
    await signIn(); await navigate(target);
    await seek('Đã hoàn thành, chờ quản lý nghiệm thu.', { scroll: true });
    screenshot('sunday-completed-after-restart.png');
  });
  await stage('Manager acceptance closes the job and the mobile detail refreshes as read-only', async () => {
    const admin = await api('auth/login', { username: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD }, 'POST', null);
    const before = await api(`work-orders/${target.id}`);
    if (before.status !== 'CLOSED') {
      assert.equal(before.status, 'COMPLETED');
      await api(`work-orders/${target.id}/verify`, { decision: 'ACCEPT', verificationNotes: 'SV05 Sunday clean-data demo accepted' }, 'PATCH', admin.accessToken);
    }
    await signIn(); await navigate(target); await press('Cập nhật công việc');
    await seek('Công việc đã được nghiệm thu.', { scroll: true });
    const closed = await api(`work-orders/${target.id}`); assert.equal(closed.status, 'CLOSED');
    assert.equal(Number((await db.query('SELECT current_stock FROM parts WHERE id=$1', [fixture.partId])).rows[0].current_stock), 4);
    assert.equal((await db.query('SELECT count(*)::int n FROM material_requests WHERE work_order_id=$1', [target.id])).rows[0].n, 1);
    context.finalServerStatus = closed.status;
    context.warehouseAndManagerActions = 'real Admin APIs; web UI not exercised';
    screenshot('sunday-closed-read-only.png');
  });
  save('passed'); console.log('PASS: Sunday native emulator demo complete. Physical Android/iOS acceptance remains pending.');
}
main().catch(e => { console.error(e.message); save('failed', e.message); process.exitCode = 1; })
  .finally(async () => { try { await network(true); } catch {} if (db) await db.end(); });
