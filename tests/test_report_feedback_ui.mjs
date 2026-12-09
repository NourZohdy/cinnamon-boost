import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import cache from '../src/report/cache.js'; import analyze from '../src/report/analyze.js';
const tick = async () => { await setImmediate(); await setImmediate(); };
async function run(initial) {
 const dom = new JSDOM('<html><head></head><body></body></html>', { runScripts: 'outside-only', url: 'https://annotation.dlnlp.ai/cinnamon/cb-report/' }); const w = dom.window; w.stop = () => {};
 const data = { ...initial }; let lists = 0;
 const api = { base: 'https://annotation.dlnlp.ai/cinnamon', whoami: async () => ({ id: 9 }), projects: async () => [{ id: 2, title: 'A' }, { id: 3, title: 'B' }], listTasks: async (_id, cb) => { lists++; cb([], 0); return []; } };
 w.CinnamonBoost = { reportApi: { createApi: () => api }, reportAnalyze: analyze, reportCache: cache }; w.chrome = { storage: { local: { get: async k => ({ [k]: data[k] }), set: async obj => Object.assign(data, obj) } } };
 w.eval(readFileSync('src/report/report.js', 'utf8')); await tick(); return { dom, w, data, el: id => w.document.getElementById(id), lists: () => lists };
}
const first = await run({}); assert.deepEqual([...first.data['cinnamonBoost.report.team']], [2, 3]); assert.equal(first.el('setup').hidden, true); assert.equal(first.lists(), 2); first.dom.window.close();
const key = cache.cacheKey({ base: 'https://annotation.dlnlp.ai/cinnamon', userId: 9, projects: [2] });
const page = await run({ 'cinnamonBoost.report.team': [2], [key]: { savedAt: 1, tasks: {} } });
for (const way of ['back', 'cancel', 'escape']) { page.el('change').click(); await tick(); assert.equal(page.el('setup').hidden, false); if (way === 'escape') page.w.document.dispatchEvent(new page.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); else page.el(way === 'back' ? 'setup-back' : 'setup-cancel').click(); assert.equal(page.el('setup').hidden, true); assert.equal(page.el('report').hidden, false); }
page.el('deep-refresh').click(); assert.equal(page.el('deep-dialog').hidden, false); page.el('deep-cancel').click(); assert.equal(page.lists(), 0); assert.equal(page.el('deep-dialog').hidden, true); page.dom.window.close();
console.log('report feedback UI passed');
