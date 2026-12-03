// Scheduler slots must be unique per kind: a duplicate throws inside the feature's start(), which aborts
// startUI() before scheduler.start() and silently freezes every live toolbar update. Run: node tests/test_scheduler_slots.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../src/page/', import.meta.url);
const files = ['', 'features/'].flatMap(dir => readdirSync(new URL(dir, root)).filter(f => f.endsWith('.js')).map(f => dir + f));
const seen = new Map();
for (const file of files) {
  const src = readFileSync(new URL(file, root), 'utf8');
  for (const m of src.matchAll(/\bon(Frame|Tick|Poll)\s*(?:\?\.)?\(\s*(\d+)\s*,/g)) {
    const key = `${m[1]} ${m[2]}`;
    assert.ok(!seen.has(key), `scheduler ${m[1].toLowerCase()} slot ${m[2]} used twice: ${seen.get(key)} and ${file}`);
    seen.set(key, file);
  }
}
assert.ok(seen.size > 5, 'expected to find scheduler registrations');
console.log(`scheduler slots unique (${seen.size} registrations)`);

// A throwing slot must not stop the scheduler: the frame loop used to schedule its next frame only after the
// pass, so one exception (e.g. a Label Studio node destroyed mid task switch) froze every onFrame feature for good.
{
  const vm = await import('node:vm');
  const timeouts = [], intervals = [], warnings = [];
  const window = { CinnamonBoost: { helpers: { isAliveNode: () => true, liveHtx: () => null } } };
  const sandbox = { window, document: { hidden: false }, console: { warn: (...a) => warnings.push(a.join(' ')) },
    setTimeout: fn => timeouts.push(fn), setInterval: fn => intervals.push(fn), requestAnimationFrame: fn => fn() };
  vm.runInNewContext(readFileSync(new URL('runtime.js', root), 'utf8'), sandbox);
  const s = window.CinnamonBoost.createScheduler();
  const ran = { frameOk: 0, tickOk: 0, pollOk: 0 };
  s.onFrame(0, () => { throw new Error('dead node'); });
  s.onFrame(1, () => { ran.frameOk++; });
  s.onTick(0, () => { throw new Error('dead node'); });
  s.onTick(1, () => { ran.tickOk++; });
  s.onPoll(0, () => { throw new Error('dead node'); });
  s.onPoll(1, () => { ran.pollOk++; });
  assert.doesNotThrow(() => s.start(), 'a throwing poll slot must not abort start()');
  for (let i = 0; i < 5; i++) { assert.ok(timeouts.length, 'the frame loop must keep scheduling after a throwing slot'); timeouts.shift()(); }
  for (const fn of intervals) fn();
  assert.ok(ran.frameOk >= 5, `later frame slots keep running (${ran.frameOk})`);
  assert.equal(ran.tickOk, 1, 'later tick slots still run in the same pass');
  assert.equal(ran.pollOk, 2, 'later poll slots still run (start + interval)');
  assert.ok(warnings.length >= 1 && warnings.length <= 3, `each failing slot is reported once, not every frame (${warnings.length})`);
  console.log('scheduler survives throwing slots');
}
