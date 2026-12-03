import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildFileList } from '../scripts/package.mjs';

const require = createRequire(import.meta.url);
const { isAliveNode, liveHtx, parallelFetchMedia } = require('../src/page/helpers.js');

// 1. MobX State Tree liveness guards
assert.equal(isAliveNode(null), false);
assert.equal(isAliveNode(undefined), false);
assert.equal(isAliveNode({ $treenode: { isAlive: false } }), false);
assert.equal(isAliveNode({ $treenode: { isAlive: true } }), true);
assert.equal(isAliveNode({ plain: true }), true);

const deadHtx = { $treenode: { isAlive: false } };
const aliveHtx = { $treenode: { isAlive: true } };
assert.equal(liveHtx({ Htx: deadHtx }), null);
assert.equal(liveHtx({ Htx: aliveHtx }), aliveHtx);
assert.equal(liveHtx({}), null);

// 2. Network optimizer (src/page/features/network.js)
let upstreamCalls = 0;
const fakeWin = {
  location: {
    origin: 'https://annotation.dlnlp.ai',
    href: 'https://annotation.dlnlp.ai/cinnamon/projects/18/data?tab=0',
  },
  Request,
  Response,
  Headers,
  URL,
  CinnamonBoost: { features: {} },
  fetch: async url => {
    upstreamCalls++;
    const status = String(url).includes('/api/dm/views') ? 403 : 200;
    return new Response(JSON.stringify({ ok: true, upstreamCalls }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  },
};
fakeWin.window = fakeWin;
vm.runInNewContext(
  readFileSync(new URL('../src/page/features/network.js', import.meta.url), 'utf8'),
  fakeWin
);
fakeWin.CinnamonBoost.features.network.start({ window: fakeWin });

// ui-policy is cached for TTL
await fakeWin.fetch('/cinnamon/security/ui-policy');
await fakeWin.fetch('/cinnamon/security/ui-policy');
assert.equal(upstreamCalls, 1);

// api/dm/project?interaction=timer is deduplicated and cached
await Promise.all([
  fakeWin.fetch('/cinnamon/api/dm/project?interaction=timer&project=18'),
  fakeWin.fetch('/cinnamon/api/dm/project?interaction=timer&project=18'),
]);
assert.equal(upstreamCalls, 2);

// Tasks, projects, and users always pass straight through to nativeFetch (no stale data for admins/professors)
await fakeWin.fetch('/cinnamon/api/tasks/100199');
await fakeWin.fetch('/cinnamon/api/tasks/100199');
assert.equal(upstreamCalls, 4);

// POST clears cached polling endpoints so subsequent GET hits upstream again
await fakeWin.fetch('/cinnamon/tasks/100199/annotations/', { method: 'POST', body: '{}' });
await fakeWin.fetch('/cinnamon/security/ui-policy');
assert.equal(upstreamCalls, 6);

// 403 on /api/dm/views is cached briefly to avoid retry storms
const v1 = await fakeWin.fetch('/cinnamon/api/dm/views?tabID=0&project=18');
const v2 = await fakeWin.fetch('/cinnamon/api/dm/views?tabID=0&project=18');
assert.equal(v1.status, 403);
assert.equal(v2.status, 403);
assert.equal(upstreamCalls, 7);

// Projects, users, and task lists always stay live
await fakeWin.fetch('/cinnamon/api/projects/18');
await fakeWin.fetch('/cinnamon/api/projects/18');
await fakeWin.fetch('/cinnamon/api/projects/42');
await fakeWin.fetch('/cinnamon/api/users?project=18');
await fakeWin.fetch('/cinnamon/api/tasks?page=1&page_size=100&project=18&view=0');
assert.equal(upstreamCalls, 12);

// 3. declarativeNetRequest rules & packaging
const directory = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const rules = JSON.parse(readFileSync(new URL('../src/rules.json', import.meta.url), 'utf8'));
// The general build has 4 rules; Turbo adds vendor-cache redirects. Both must block Sentry and redirect the fonts.
assert.equal(new Set(rules.map(r => r.id)).size, rules.length, 'rule ids must be unique');
for (const filter of ['||o227124.ingest.sentry.io/', '||browser.sentry-cdn.com/']) {
  assert.ok(rules.some(r => r.condition?.urlFilter === filter && r.action?.type === 'block'), `missing block rule for ${filter}`);
}
for (const font of ['Figtree-Regular.ttf', 'Figtree-SemiBold.ttf']) {
  assert.ok(rules.some(r => r.condition?.urlFilter?.includes(`/static/fonts/${font}`) && r.action?.type === 'redirect'), `missing redirect for ${font}`);
}
const packagedFiles = buildFileList(directory, manifest);
assert.ok(packagedFiles.includes('src/rules.json'));
assert.ok(packagedFiles.includes('src/page/features/network.js'));

console.log('MobX liveness, network optimizer, and DNR rules tests passed');

// 4. parallelFetchMedia: 206 parallel Range stitching + transient retry
{
  const totalBytes = 350000;
  const src = new Uint8Array(totalBytes);
  for (let i = 0; i < totalBytes; i++) src[i] = (i * 31) & 0xff;
  let failedOnce = false;
  let rangeCalls = 0;
  const progressEvents = [];
  const mockFetch = async (_url, opts) => {
    const range = opts?.headers?.Range;
    const m = /^bytes=(\d+)-(\d+)$/.exec(range || '');
    assert.ok(m, 'Expected Range header');
    rangeCalls++;
    const start = Number(m[1]);
    const end = Math.min(Number(m[2]), totalBytes - 1);
    if (start > 0 && !failedOnce) {
      failedOnce = true;
      throw new Error('simulated transient chunk failure');
    }
    const slice = src.slice(start, end + 1);
    return new Response(slice, {
      status: 206,
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Range': `bytes ${start}-${end}/${totalBytes}`,
      },
    });
  };
  const blob = await parallelFetchMedia(mockFetch, 'https://annotation.dlnlp.ai/cinnamon/data/local-files/?d=a.mp4', {
    concurrency: 3,
    chunkSize: 100000,
    maxRetries: 2,
    onProgress: (loaded, total) => progressEvents.push([loaded, total]),
  });
  assert.ok(blob instanceof Blob);
  assert.equal(blob.size, totalBytes);
  assert.ok(rangeCalls >= 5, 'Expected initial chunk + parallel chunks + 1 retry');
  assert.ok(progressEvents.length >= 4);
  const out = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual(out, src);
}

// 5. parallelFetchMedia: 200 OK non-Range fallback
{
  const payload = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const blob = await parallelFetchMedia(
    async () => new Response(payload, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '6' } }),
    'https://annotation.dlnlp.ai/cinnamon/data/local-files/?d=b.mp4',
    { chunkSize: 1024 }
  );
  assert.equal(blob.size, 6);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), payload);
}

// 6. parallelFetchMedia: AbortSignal returns null cleanly
{
  const controller = new AbortController();
  controller.abort();
  const res = await parallelFetchMedia(
    async () => new Response(new Uint8Array([1, 2]), { status: 200, headers: { 'Content-Type': 'video/mp4' } }),
    'https://annotation.dlnlp.ai/cinnamon/data/local-files/?d=c.mp4',
    { signal: controller.signal }
  );
  assert.equal(res, null);
}

// 7. parallelFetchMedia: rejects non-media response
await assert.rejects(
  () => parallelFetchMedia(
    async () => new Response('<html>login</html>', { status: 200, headers: { 'Content-Type': 'text/html' } }),
    'https://annotation.dlnlp.ai/cinnamon/data/local-files/?d=d.mp4'
  ),
  /Not a media file/
);

console.log('parallelFetchMedia tests passed');
