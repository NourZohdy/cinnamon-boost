import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import apiModule from '../src/report/api.js';
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, url: 'https://annotation.dlnlp.ai/cinnamon/api/tasks', headers: { get: () => 'application/json' }, json: async () => data });
const calls = [];
const api = apiModule.createApi({ fetch: async (url, options) => { calls.push([url, options]); return response(url.includes('page=1') ? Array.from({ length: 100 }, (_, id) => ({ id, project: 2 })) : [{ id: 100, project: 2 }]); } });
assert.equal((await api.listTasks(2)).length, 101); assert.equal(calls.length, 2);
assert.equal(calls[0][1].credentials, 'include'); assert.equal(calls[0][1].cache, 'no-store');
const failing = apiModule.createApi({ fetch: async url => response(url.includes('page=1') ? Array(100).fill({}) : {}, url.includes('page=1') ? 200 : 500) });
await assert.rejects(failing.listTasks(2), e => e.kind === 'network');
for (const [status, kind] of [[401, 'login'], [403, 'denied']]) {
  const client = apiModule.createApi({ fetch: async () => response({}, status) });
  await assert.rejects(client.listTasks(12), e => e.kind === kind && (kind !== 'denied' || e.project === 12));
}
let active = 0, max = 0;
const limited = apiModule.createApi({ fetch: async () => { active++; max = Math.max(max, active); await new Promise(resolve => setTimeout(resolve, 5)); active--; return response({}); } });
await Promise.all(Array.from({ length: 12 }, (_, id) => limited.taskDetail(id)));
assert.equal(max, 3);
const exact = []; const exactApi = apiModule.createApi({ fetch: async url => { exact.push(url); return url.includes('page=1') ? response({ total: 100, tasks: Array.from({ length: 100 }, (_, id) => ({ id })) }) : response({}, 404); } });
assert.equal((await exactApi.listTasks(3)).length, 100); assert.equal(exact.length, 1);
console.log('report API tests passed');
const controller = new AbortController(); controller.abort();
const aborted = apiModule.createApi({ fetch: async (_url, { signal }) => { if (signal?.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' }); return response({}); } });
await assert.rejects(aborted.taskDetail(1, 2, controller.signal), e => e.kind === 'cancelled');
await assert.rejects(aborted.listTasks(2, () => {}, controller.signal), e => e.kind === 'cancelled');

const liveAbort = new AbortController(); let receivedSignal;
const pending = apiModule.createApi({ fetch: (_url, { signal }) => { receivedSignal = signal; return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true })); } });
const pendingRequest = pending.taskDetail(4, 2, liveAbort.signal);
await setImmediate();
assert.equal(receivedSignal, liveAbort.signal); liveAbort.abort();
await assert.rejects(pendingRequest, e => e.kind === 'cancelled');
