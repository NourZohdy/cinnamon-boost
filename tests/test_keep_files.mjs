// 'Keep more files': videos that another tool on the page downloads are kept. Run: node tests/test_keep_files.mjs
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers';
import { ReadableStream } from 'node:stream/web';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
async function test(name, fn) { await fn(); count++; console.log('ok -', name); }
const origin = 'https://annotation.dlnlp.ai', video = id => `${origin}/data/local-files/?d=${id}.mp4`;
const settle = async f => { for (let i = 0; i < 20; i++) { await new Promise(resolve => setImmediate(resolve)); await f.flush(); } };
function page(settings, ids, { type = 'video/mp4', status = 200 } = {}) {
  let downloads = 0;
  const f = fakeLS({ settings, allowedNativeUrls: ids.map(video), initialRoutes: ids.map(id => [video(id), () => { downloads++; return new Response('video ' + id, { status, headers: { 'Content-Type': type } }); }]) });
  f.w.Response = Response;                                      // the real one can stream a body
  const kept = () => [...f.cache.keys()].map(url => /d%3D(.+?)\.mp4|d%3D(.+?)%252Emp4/.exec(url)?.[1] ?? url);
  return { f, kept, downloads: () => downloads, waiting: () => JSON.parse(f.w.localStorage.getItem('cinnamonBoost.waiting') || '[]').length,
    async read(id) { const text = await (await f.w.fetch(video(id), { cache: 'force-cache' })).text(); await settle(f); return text; },
    async open(id) { const xhr = new f.w.XMLHttpRequest(); xhr.open('GET', video(id)); await settle(f); return xhr.url; } };
}
const on = { moreVideos: true, preload: 0 };

await test('off by default: a downloaded video is not kept', async () => {
  const p = page({ preload: 0 }, ['a']);
  assert.equal(await p.read('a'), 'video a');
  assert.deepEqual(p.kept(), []);
  p.f.dom.window.close();
});

await test('on: the tool gets its video, and the task then opens from this computer', async () => {
  const p = page(on, ['a']);
  assert.equal(await p.read('a'), 'video a');
  assert.deepEqual(p.kept(), ['a']);
  assert.equal(p.waiting(), 1);
  assert.match(await p.open('a'), /^blob:/);
  assert.equal(p.downloads(), 1);
  assert.equal(p.waiting(), 0, 'opened, so no longer protected');
  p.f.dom.window.close();
});

await test('error pages and failed or partial downloads are not kept', async () => {
  for (const wrong of [{ type: 'text/html' }, { status: 206 }, { status: 403 }]) {
    const p = page(on, ['a'], wrong);
    await p.read('a');
    assert.deepEqual(p.kept(), [], JSON.stringify(wrong));
    p.f.dom.window.close();
  }
  const p = page(on, ['a']);
  p.f.routes.set(video('a'), () => new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(3)); c.error(new Error('cut off')); } }), { headers: { 'Content-Type': 'video/mp4' } }));
  p.f.disk.put = async (url, response) => { await response.arrayBuffer(); throw new Error('must not finish'); };
  await assert.rejects(p.read('a')); await settle(p.f);
  assert.deepEqual(p.kept(), []);
  assert.equal(p.waiting(), 0);
  p.f.dom.window.close();
});

await test('12 files at most; the newest 6 waiting to be opened go last, so the next tasks always have room', async () => {
  const ids = Array.from({ length: 20 }, (_, i) => 'v' + i), p = page(on, ids);
  for (const id of ids.slice(0, 10)) await p.read(id);
  assert.equal(p.kept().length, 10);
  assert.equal(p.waiting(), 6);
  await p.open('v4');
  const save = async id => { await p.f.w.CinnamonBoost.ctx.cache.saveToCache(p.f.w.CinnamonBoost.helpers.mediaKey(video(id), origin), new Blob(['x'], { type: 'video/mp4' })); await settle(p.f); };
  for (const id of ['v10', 'v11', 'v12', 'v13']) await save(id);       // the next tasks, downloaded ahead
  assert.deepEqual(p.kept(), ['v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10', 'v11', 'v12', 'v13']);
  for (let i = 14; i < 20; i++) await save('v' + i);
  assert.deepEqual(p.kept(), ['v5', 'v6', 'v7', 'v8', 'v9', 'v13', 'v14', 'v15', 'v16', 'v17', 'v18', 'v19']);
  p.f.dom.window.close();
});

await test('switched off again, or with a long list from before: the next tasks still have room', async () => {
  const ids = Array.from({ length: 24 }, (_, i) => 'v' + i), key = (p, id) => p.f.w.CinnamonBoost.helpers.mediaKey(video(id), origin);
  for (const [moreVideos, max] of [[false, 6], [true, 12]]) {
    const p = page({ moreVideos, preload: 0 }, ids);
    p.f.w.localStorage.setItem('cinnamonBoost.waiting', JSON.stringify(ids.slice(0, max).map(id => key(p, id))));
    for (const id of ids.slice(0, max + 4)) { await p.f.w.CinnamonBoost.ctx.cache.saveToCache(key(p, id), new Blob(['x'], { type: 'video/mp4' })); await settle(p.f); }
    assert.equal(p.kept().length, max);
    assert.deepEqual(p.kept().slice(-4), ids.slice(max, max + 4), 'the open task and the next three');
    p.f.dom.window.close();
  }
});

await test('damaged saved data does not stop a task from opening', async () => {
  const p = page(on, ['a']);
  await p.read('a');
  p.f.w.localStorage.setItem('cinnamonBoost.waiting', '{"a":1}');
  assert.match(await p.open('a'), /^blob:/);
  p.f.dom.window.close();
});

console.log(`\n${count} tests passed`);
