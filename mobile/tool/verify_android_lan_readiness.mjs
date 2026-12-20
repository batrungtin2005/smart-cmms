// Native LAN readiness only; it never claims that blocked Web actions passed.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { spawnSync } from 'node:child_process';
import { command, shell, openApp, submit, waitFor, screenshot } from './verify_android_auth.mjs';
import { signIn, press, workScreen, emulatorWarnings } from './android_work_order_ui.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const runLabel = process.env.MOBILE_LAN_RUN || 'week7-20261219';
assert.match(runLabel, /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/, 'MOBILE_LAN_RUN must be a simple folder name.');
const output = join(root, 'mobile/build/verification', runLabel);
const apk = join(root, 'mobile/build/app/outputs/flutter-apk/app-debug.apk');
const pkg = 'com.example.smart_cmms_mobile';
const base = process.env.MOBILE_API_BASE_URL;
const report = { startedAt: new Date().toISOString(), mode: 'native-android-lan-readiness',
  runLabel, base, serial: process.env.ANDROID_SERIAL, checks: [], fullWebMobileFlowAccepted: false,
  physicalAndroidTested: false, iosTested: false, emulatorWarnings };
function save() { writeFileSync(join(output, 'android-lan-report.json'), JSON.stringify(report, null, 2)); }
async function stage(name, action) {
  report.stage = name; save(); console.log(`Stage: ${name}`);
  await action(); report.checks.push(name); save(); console.log(`PASS: ${name}`);
}
async function network(enabled) {
  shell('svc', 'wifi', enabled ? 'enable' : 'disable');
  shell('svc', 'data', enabled ? 'enable' : 'disable');
  await delay(enabled ? 3000 : 1500);
}
async function main() {
  assert.equal(process.env.ANDROID_SERIAL, 'emulator-5556', 'Use the dedicated project emulator.');
  assert.match(new URL(base).hostname, /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/);
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev');
  assert.equal(process.env.DB_PORT, '5433');
  assert.ok(existsSync(apk), 'Build the debug APK with the same LAN API_BASE_URL first.');
  mkdirSync(output, { recursive: true });
  report.apkSha256 = createHash('sha256').update(readFileSync(apk)).digest('hex');
  const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true });
  assert.equal(git.status, 0); report.sourceCommit = git.stdout.trim();
  report.androidApiLevel = Number(shell('getprop', 'ro.build.version.sdk').trim());
  const profile = `${process.env.MOBILE_TECH_USERNAME || 'mobile_tech'}@smartcmms.test`;
  await stage('Install and verify the actual LAN APK without clearing app data', async () => {
    command(['install', '-r', apk]);
    const installed = shell('pm', 'path', pkg).trim().replace(/^package:/, '');
    assert.ok(installed.endsWith('/base.apk'));
    const copy = join(output, 'installed-lan.apk');
    command(['pull', installed, copy]);
    assert.equal(createHash('sha256').update(readFileSync(copy)).digest('hex'), report.apkSha256);
  });
  await network(true);
  await stage('Sign in afresh from the native Android login form over LAN', async () => {
    await openApp();
    let xml = '';
    for (let i = 0; i < 12; i++) {
      xml = await workScreen();
      if (xml.includes('ĐĂNG NHẬP') || xml.includes('Đăng xuất')) break;
      await delay(1000);
    }
    assert.ok(xml.includes('ĐĂNG NHẬP') || xml.includes('Đăng xuất'), 'Android did not reach login/home.');
    if (xml.includes('Đăng xuất')) {
      assert.ok(xml.includes(profile), 'Do not log out an unrelated account.');
      await press('Đăng xuất');
      await waitFor(value => value.includes('ĐĂNG NHẬP'), 'Login form did not appear after project logout.');
    }
    await submit(process.env.MOBILE_TECH_USERNAME || 'mobile_tech', process.env.MOBILE_TECH_PASSWORD);
    await waitFor(xml => xml.includes(profile), 'Fresh Android LAN login did not reach the technician profile.');
    screenshot(`${runLabel}/android-lan-home.png`);
  });
  await stage('Restart restores the session and downloads assigned work over LAN', async () => {
    await openApp();
    await waitFor(xml => xml.includes(profile), 'Android session did not restore over LAN.');
    await press('Công việc được giao');
    await waitFor(xml => xml.includes('Công việc được giao') && xml.includes('Tất cả') &&
      (xml.includes('WO-') || xml.includes('Chưa có công việc phù hợp')), 'Assigned work list did not load.');
    screenshot(`${runLabel}/android-lan-assigned.png`);
  });
  await stage('Offline assigned cache survives another process restart', async () => {
    await network(false); await signIn();
    await press('Công việc được giao');
    await waitFor(xml => xml.includes('Dữ liệu đã tải về'), 'Offline assigned list did not show its saved-data timestamp.');
    screenshot(`${runLabel}/android-lan-offline.png`);
    shell('am', 'force-stop', pkg);
    const dbFile = join(output, 'lan-cache.db');
    command(['exec-out', 'run-as', pkg, 'ls', 'databases/smart_cmms_offline_v1.db']);
    writeFileSync(dbFile, command(['exec-out', 'run-as', pkg, 'cat', 'databases/smart_cmms_offline_v1.db'], { binary: true }));
    for (const suffix of ['-wal', '-shm']) {
      try { writeFileSync(dbFile + suffix, command(['exec-out', 'run-as', pkg, 'cat', `databases/smart_cmms_offline_v1.db${suffix}`], { binary: true })); }
      catch { /* A clean force-stop may leave no WAL/SHM. */ }
    }
    const db = new DatabaseSync(dbFile, { readOnly: true });
    try {
      const rows = db.prepare("SELECT account,data FROM cache WHERE kind='assigned'").all();
      const selected = rows.filter(row => JSON.parse(row.account)[0] === base);
      assert.ok(selected.length > 0, 'No assigned cache exists for the actual LAN scope.');
      report.lanCache = { pages: selected.length,
        visibleWorkOrders: selected.reduce((n, row) => n + JSON.parse(row.data).items.length, 0) };
    } finally { db.close(); }
  });
  report.status = 'passed-readiness-only'; report.finishedAt = new Date().toISOString(); save();
  console.log('PASS: Android LAN readiness. Full Web-created/approved/CLOSED flow is still blocked separately.');
}
main().catch(error => {
  let message = error.message || 'Android LAN readiness failed.';
  if (process.env.MOBILE_TECH_PASSWORD) message = message.replaceAll(process.env.MOBILE_TECH_PASSWORD, '[redacted]');
  report.status = 'failed'; report.error = message;
  mkdirSync(output, { recursive: true }); save(); console.error(message); process.exitCode = 1;
}).finally(async () => {
  if (process.env.ANDROID_SERIAL !== 'emulator-5556') return;
  try { await network(true); report.networkRestored = true; save(); await openApp(); }
  catch { console.error('Restore emulator network manually if unavailable.'); }
});
