import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import apiModule from '../src/report/api.js';
const read = path => readFileSync(path, 'utf8');
let listener, fetchCalls = [];
const context = { URL,
  window: { addEventListener() {}, location: { reload() {} } }, location: { origin: 'https://annotation.dlnlp.ai' },
  performance: { now: () => 0 }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  fetch: async (url, options) => { fetchCalls.push({ url, options }); return { status: 200, url, headers: { get: () => 'application/json' }, text: async () => '{"ok":true}' }; },
  chrome: { runtime: { onMessage: { addListener: fn => listener = fn }, sendMessage: async () => {}, getManifest: () => ({ version: '1' }) }, storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } },
};
vm.runInNewContext(read('src/background.js'), context);
assert.equal(typeof listener, 'function');
const send = msg => new Promise(resolve => { const result = listener(msg, {}, resolve); if (result !== true) resolve(undefined); });
await send({ type: 'cb-report-fetch', url: 'https://annotation.dlnlp.ai/cinnamon/projects/' });
assert.equal(fetchCalls.length, 0);
const bridgeReply = await send({ type: 'cb-report-fetch', url: 'https://annotation.dlnlp.ai/cinnamon/api/projects' });
assert.equal(bridgeReply.status, 200); assert.equal(bridgeReply.text, '{"ok":true}');
assert.equal(fetchCalls[0].options.credentials, 'include'); assert.equal(fetchCalls[0].options.cache, 'no-store');

async function page({ tabs, reply, fail = false }) {
  const dom = new JSDOM(read('src/report/report.html'), { runScripts: 'outside-only', url: 'https://example.test/' });
  const w = dom.window; let injected, sent;
  w.CinnamonBoost = { reportApi: { createApi: options => { injected = options.fetch; return apiModule.createApi(options); } }, reportAnalyze: {} };
  w.chrome = { tabs: { query: async () => tabs, sendMessage: async (id, message) => { sent = { id, message }; if (fail) throw Error('no receiver'); return reply; }, create: async () => {} }, storage: { local: { get: async () => ({}) } } };
  w.eval(read('src/report/report.js')); await setImmediate(); await setImmediate();
  return { dom, fetcher: injected, sent: () => sent };
}
const good = await page({ tabs: [{ id: 2, active: false, lastAccessed: 5 }, { id: 3, active: true, lastAccessed: 1 }], reply: { status: 403, url: 'https://annotation.dlnlp.ai/cinnamon/api/projects', contentType: 'application/json', text: '{"value":1}' } });
const response = await good.fetcher('https://annotation.dlnlp.ai/cinnamon/api/projects');
assert.equal(response.status, 403); assert.equal(response.ok, false); assert.equal(response.headers.get('content-type'), 'application/json'); assert.equal((await response.json()).value, 1); assert.equal(good.sent().id, 3); good.dom.window.close();
const missing = await page({ tabs: [{ id: 2 }], fail: true });
await assert.rejects(missing.fetcher('https://annotation.dlnlp.ai/cinnamon/api/projects'), e => e.kind === 'notab');
assert.match(missing.dom.window.document.getElementById('error-message').textContent, /Open Label Studio in a tab/);
missing.dom.window.close();
const none = await page({ tabs: [] }); await assert.rejects(none.fetcher('https://annotation.dlnlp.ai/cinnamon/api/projects'), e => e.kind === 'notab'); none.dom.window.close();
console.log('report tab bridge tests passed');

