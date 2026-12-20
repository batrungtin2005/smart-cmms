// Honest integration gate: a failed Web login blocks Web-created/approved work.
// Does not bypass the UI, rewrite API requests, or replace Web actions with API calls.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { loadEnvFile } from 'node:process';
import { spawnSync } from 'node:child_process';
import { chromeTestPage } from './chrome_test_client.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
if (existsSync(join(root, '.env'))) loadEnvFile(join(root, '.env'));
const base = process.env.MOBILE_API_BASE_URL;
const webUrl = process.env.MOBILE_WEB_BASE_URL;
const runLabel = process.env.MOBILE_LAN_RUN || 'week7-20261219';
assert.match(runLabel, /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/, 'MOBILE_LAN_RUN must be a simple folder name.');
const output = join(root, 'mobile/build/verification', runLabel);
const report = { startedAt: new Date().toISOString(), mode: 'real-web-lan-integration-gate',
  runLabel, api: base, web: webUrl, checks: [], blockers: [], fullFlowAccepted: false,
  physicalAndroidTested: false, iosTested: false };
let page;
function save() { writeFileSync(join(output, 'web-lan-report.json'), JSON.stringify(report, null, 2)); }
function check(name) { report.checks.push(name); save(); console.log(`PASS: ${name}`); }
async function api(path, body, token) {
  const response = await fetch(`${base}/${path}`, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, json: await response.json() };
}
async function main() {
  assert.ok(base && webUrl, 'Set MOBILE_API_BASE_URL and MOBILE_WEB_BASE_URL to the actual LAN URLs.');
  const host = new URL(base).hostname;
  assert.match(host, /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/, 'Use a private LAN IP, not localhost.');
  assert.equal(new URL(webUrl).hostname, host, 'Web and API must use the selected LAN IP.');
  assert.equal(process.env.DB_NAME, 'smart_cmms_mobile_dev', 'Only the isolated mobile test DB is supported.');
  assert.equal(process.env.DB_PORT, '5433', 'Use the isolated database port.');
  assert.ok(process.env.DEFAULT_ADMIN_PASSWORD && process.env.MOBILE_TECH_PASSWORD, 'Configure private local test credentials.');
  mkdirSync(output, { recursive: true });
  const git = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8', windowsHide: true });
  assert.equal(git.status, 0); report.sourceCommit = git.stdout.trim();
  const sources = ['frontend/src/pages/Login.tsx', 'frontend/src/services/api-client.ts',
    'backend/src/modules/auth/dto/login.dto.ts', 'backend/src/main.ts'];
  report.sourceHashes = Object.fromEntries(sources.map(p => [p,
    createHash('sha256').update(readFileSync(join(root, p))).digest('hex')]));
  save();

  const admin = await api('auth/login', { username: 'admin', password: process.env.DEFAULT_ADMIN_PASSWORD });
  assert.equal(admin.status, 200, 'Admin API control login failed.');
  assert.equal((await api('auth/me', null, admin.json.data.accessToken)).status, 200);
  check('Admin credentials work with the real username DTO over LAN');
  const tech = await api('auth/login', { username: process.env.MOBILE_TECH_USERNAME || 'mobile_tech', password: process.env.MOBILE_TECH_PASSWORD });
  assert.equal(tech.status, 200, 'Technician API login failed.');
  assert.equal(tech.json.data.user.role.name, 'TECHNICIAN');
  assert.equal((await api('auth/me', null, tech.json.data.accessToken)).status, 200);
  check('Technician credentials and authenticated profile work over LAN');

  page = await chromeTestPage(process.env.MOBILE_CHROME_DEBUG_URL);
  await page.call('Network.enable'); await page.call('Page.enable');
  await page.call('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.call('Page.navigate', { url: `${webUrl}/login` });
  await page.until("document.querySelector('input[type=password]') && document.querySelector('button[type=submit]')", 'Web login form did not render.');
  check('Real Web login form renders in Chrome through the LAN URL');

  let loginId, requestKeys;
  let resolveLogin;
  const loginResult = new Promise(resolve => { resolveLogin = resolve; });
  page.on('Network.requestWillBeSent', event => {
    if (event.request.method === 'POST' && event.request.url === `${base}/auth/login`) {
      loginId = event.requestId;
      // Only record field names, never the password/request content.
      try { requestKeys = Object.keys(JSON.parse(event.request.postData || '{}')).sort(); } catch { requestKeys = []; }
    }
  });
  page.on('Network.responseReceived', event => {
    if (event.requestId === loginId) resolveLogin({ status: event.response.status, requestId: loginId });
  });
  await page.evaluate(`(() => {
    const set = (input, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', {bubbles: true}));
    };
    set(document.querySelector('input[type=email], input[type=text]'), ${JSON.stringify(admin.json.data.user.email)});
    set(document.querySelector('input[type=password]'), ${JSON.stringify(process.env.DEFAULT_ADMIN_PASSWORD)});
    return true;
  })()`);
  await page.evaluate("document.querySelector('button[type=submit]').click()");
  let timer;
  const result = await Promise.race([loginResult, new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Web did not send a login request to the selected LAN backend.')), 15000);
  })]).finally(() => clearTimeout(timer));
  report.webLogin = { httpStatus: result.status, requestFields: requestKeys };
  if (result.status >= 400) {
    await page.until("document.querySelector('button[type=submit]')?.disabled === false", 'Web login did not leave its loading state.');
    const response = await page.call('Network.getResponseBody', { requestId: result.requestId });
    try { report.webLogin.validationMessages = JSON.parse(response.body).message; } catch { report.webLogin.validationMessages = 'Non-JSON error response'; }
    report.blockers.push({ owner: 'SV04', stage: 'Web Admin login',
      summary: 'Web sends email while the backend DTO requires username; the real backend rejects the form.',
      affected: ['Web creates and assigns work', 'Web approves materials', 'Web accepts CLOSED'] });
    report.status = 'blocked';
  } else {
    check('Real Web login request succeeds');
    report.status = 'preflight-passed-full-flow-still-required';
    report.blockers.push({ owner: 'SV05', stage: 'Full UI workflow',
      summary: 'Run the documented create/assign/material/offline/approve/CLOSED flow before accepting end-to-end integration.' });
  }
  // Clear both inputs before screenshots so neither credentials nor entered identities appear.
  await page.evaluate(`(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    document.querySelectorAll('input').forEach(input => {
      setter.call(input, ''); input.dispatchEvent(new Event('input', {bubbles: true})); input.blur();
    }); return true;
  })()`);
  await page.until("[...document.querySelectorAll('input')].every(i => i.value === '')", 'Inputs were not cleared before the screenshot.');
  await page.evaluate("document.querySelectorAll('input').forEach(i => i.removeAttribute('placeholder')); true");
  await page.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
  const screenshot = await page.call('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(output, 'web-login-result.png'), Buffer.from(screenshot.data, 'base64'));
  report.screenshot = 'web-login-result.png';
  report.finishedAt = new Date().toISOString(); save();
  console.log(`RESULT: ${report.status}. No credentials/tokens stored in the report.`);
  if (!report.fullFlowAccepted) process.exitCode = 2;
}
main().catch(error => {
  // Assertions describe stages, never requests, response tokens or expressions.
  let message = error.message || 'Integration gate failed.';
  for (const secret of [process.env.DEFAULT_ADMIN_PASSWORD, process.env.MOBILE_TECH_PASSWORD]) {
    if (secret) message = message.replaceAll(secret, '[redacted]');
  }
  report.status = 'failed'; report.error = message;
  mkdirSync(output, { recursive: true }); save(); console.error(report.error); process.exitCode = 1;
}).finally(async () => { if (page) await page.close(); });
