// 'Next to do' in the segment list, and its key. Run: node tests/test_next_todo.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
async function test(name, fn) { await fn(); count++; console.log('ok -', name); }
const pageTime = sec => `00:${String(sec).padStart(2, '0')}.00`;
async function page(states, settings) {
  const f = fakeLS({ settings }); await f.flush();
  f.regions.splice(0, f.regions.length, ...states.map((_, i) => ({ id: 'r' + i, type: 'audioregion', start: i * 2 + 1, end: i * 2 + 2, selected: false, results: [] })));
  const text = { done: '✓ Complete', todo: '⚠ Missing: micro-dialect' };
  f.d.querySelector('form').insertAdjacentHTML('afterbegin', `<div><div>Segments: ${states.length}</div><div>${states.map((s, i) => `<button type="button" class="seg">Segment ${i + 1} ${pageTime(i * 2 + 1)}–${pageTime(i * 2 + 2)} ${text[s]}</button>`).join('')}</div></div>`);
  f.d.querySelectorAll('.seg').forEach((b, i) => b.addEventListener('click', () => f.ann.selectArea(f.regions[i])));
  f.advance(600); await f.flush();
  return { f, button: () => f.d.querySelector('.so-segs-todo'), open: () => f.regions.findIndex(r => r.selected),
    press: (el = f.d.body) => { const e = new f.w.KeyboardEvent('keydown', { key: 'g', code: 'KeyG', bubbles: true, cancelable: true }); el.dispatchEvent(e); f.advance(600); return e; } };
}

await test('opens and plays the next one to do, then starts again from the first', async () => {
  const p = await page(['todo', 'done', 'todo', 'done']);
  const opened = [];
  for (let i = 0; i < 3; i++) { p.button().click(); p.f.advance(600); opened.push(p.open()); }
  assert.deepEqual(opened, [0, 2, 0]);
  assert.deepEqual(p.f.calls.play.at(-1), [1, 2]);
  assert.deepEqual(p.f.errors, []); p.f.dom.window.close();
});

await test('off when nothing is left to do', async () => {
  const p = await page(['done', 'done']);
  assert.equal(p.button().disabled, true);
  p.f.dom.window.close();
});

await test('the key is unset at first; once chosen it works, but not while typing', async () => {
  let p = await page(['done', 'todo']);
  assert.equal(p.press().defaultPrevented, false);
  assert.equal(p.open(), -1);
  p.f.dom.window.close();
  p = await page(['done', 'todo'], { keys: { nextTodo: 'KeyG' } });
  const box = p.f.d.querySelector('textarea'); box.focus();
  assert.equal(p.press(box).defaultPrevented, false);
  assert.equal(p.open(), -1);
  box.blur();
  assert.equal(p.press().defaultPrevented, true);
  assert.equal(p.open(), 1);
  p.f.dom.window.close();
});
console.log(`${count} tests passed`);
