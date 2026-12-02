import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildFileList } from '../scripts/package.mjs';

const require = createRequire(import.meta.url);
const { isAliveNode, liveHtx } = require('../src/page/helpers.js');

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

// Concurrent /api/tasks/<id> GETs are coalesced, and POST invalidates task cache
await Promise.all([
  fakeWin.fetch('/cinnamon/api/tasks/100199'),
  fakeWin.fetch('/cinnamon/api/tasks/100199/'),
]);
assert.equal(upstreamCalls, 3);

await fakeWin.fetch('/cinnamon/api/tasks/100199/annotations/', { method: 'POST', body: '{}' });
await fakeWin.fetch('/cinnamon/api/tasks/100199');
assert.equal(upstreamCalls, 5);

// 403 on /api/dm/views is cached briefly to avoid retry storms
const v1 = await fakeWin.fetch('/cinnamon/api/dm/views?tabID=0&project=18');
const v2 = await fakeWin.fetch('/cinnamon/api/dm/views?tabID=0&project=18');
assert.equal(v1.status, 403);
assert.equal(v2.status, 403);
assert.equal(upstreamCalls, 6);

// Multi-project / multi-country isolation: different project IDs must never share cached responses
await fakeWin.fetch('/cinnamon/api/projects/18');
await fakeWin.fetch('/cinnamon/api/projects/18');
await fakeWin.fetch('/cinnamon/api/projects/42');
assert.equal(upstreamCalls, 8);

await fakeWin.fetch('/cinnamon/api/users?project=18');
await fakeWin.fetch('/cinnamon/api/users?project=42');
assert.equal(upstreamCalls, 10);

await fakeWin.fetch('/cinnamon/api/tasks?page=1&page_size=100&project=18&view=0');
await fakeWin.fetch('/cinnamon/api/tasks?page=1&page_size=100&project=42&view=0');
assert.equal(upstreamCalls, 12);

// 3. declarativeNetRequest rules & packaging
const directory = fileURLToPath(new URL('..', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
const rules = JSON.parse(readFileSync(new URL('../src/rules.json', import.meta.url), 'utf8'));
assert.equal(rules.length, 4);
const packagedFiles = buildFileList(directory, manifest);
assert.ok(packagedFiles.includes('src/rules.json'));
assert.ok(packagedFiles.includes('src/page/features/network.js'));

console.log('MobX liveness, network optimizer, and DNR rules tests passed');
