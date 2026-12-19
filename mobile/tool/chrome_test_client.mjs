// Small CDP client for the dedicated local test Chrome, with no npm dependency.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function chromeTestPage(endpoint = 'http://127.0.0.1:9227') {
  const parsed = new URL(endpoint);
  assert.ok(['127.0.0.1', 'localhost'].includes(parsed.hostname),
    'Use a dedicated local Chrome debugging endpoint.');
  const response = await fetch(`${endpoint}/json/new?about:blank`, {
    method: 'PUT', signal: AbortSignal.timeout(5000),
  });
  assert.equal(response.status, 200, 'Test Chrome is unavailable.');
  const target = await response.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(Error('Test Chrome connection failed.')), { once: true });
  });
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(String(event.data));
    if (message.id) {
      const request = pending.get(message.id);
      if (!request) return;
      pending.delete(message.id); clearTimeout(request.timer);
      if (message.error) request.reject(Error(`Chrome ${request.method}: ${message.error.message}`));
      else request.resolve(message.result);
    } else {
      for (const listener of listeners.get(message.method) || []) listener(message.params);
    }
  });
  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const requestId = ++id;
      const timer = setTimeout(() => { pending.delete(requestId); reject(Error(`Chrome timeout: ${method}`)); }, 15000);
      pending.set(requestId, { resolve, reject, timer, method });
      socket.send(JSON.stringify({ id: requestId, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    // Never include expressions in failures: form filling may contain a secret.
    assert.ok(!result.exceptionDetails, 'The browser test expression failed.');
    return result.result.value;
  }
  return {
    call, evaluate,
    on(method, listener) {
      const entries = listeners.get(method) || []; entries.push(listener); listeners.set(method, entries);
    },
    async until(expression, message, attempts = 40) {
      for (let i = 0; i < attempts; i++) {
        if (await evaluate(`Boolean(${expression})`)) return;
        await delay(250);
      }
      throw Error(message);
    },
    async close() {
      for (const request of pending.values()) { clearTimeout(request.timer); request.reject(Error('Test page closed.')); }
      pending.clear(); socket.close();
      await fetch(`${endpoint}/json/close/${target.id}`, { signal: AbortSignal.timeout(5000) }).catch(() => {});
    },
  };
}
