// 'Tab while typing': save the text, open the next segment, play it. Run: node tests/test_typing_tab.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
async function test(name, fn) { await fn(); count++; console.log('ok -', name); }
async function page(settings) {
  const f = fakeLS({ settings }); await f.flush();
  const [b, a] = f.regions, log = [], box = f.d.querySelector('textarea');
  const select = f.ann.selectArea; f.ann.selectArea = r => { log.push('open ' + r.id); select(r); };
  box.addEventListener('blur', () => log.push('left the box, ' + f.regions.find(r => r.selected)?.id + ' open'));
  const start = r => { select(r); f.advance(600); log.length = 0; box.value = 'نص'; box.focus(); };
  const tab = (options = {}) => { const e = new f.w.KeyboardEvent('keydown', { key: 'Tab', code: 'Tab', bubbles: true, cancelable: true, ...options }); box.dispatchEvent(e); return e; };
  return { f, a, b, log, box, start, tab };
}

await test('off by default: Tab keeps its normal meaning in the box', async () => {
  const p = await page(); p.start(p.a);
  assert.equal(p.tab().defaultPrevented, false);
  assert.deepEqual(p.log, []);
  p.f.dom.window.close();
});

await test('on: the box is left while its own segment is still open, then the next one opens and plays', async () => {
  const p = await page({ typingTab: true }); p.start(p.a);
  assert.equal(p.tab().defaultPrevented, true);
  assert.deepEqual(p.log, ['left the box, a open', 'open b']);
  assert.deepEqual(p.f.calls.play.at(-1), [5, 7]);
  assert.equal(p.f.calls.add, 0, 'LS adds the text itself when the segment is left; pressing Add too would add it twice');
  p.start(p.b);
  p.tab({ shiftKey: true });
  assert.deepEqual(p.log, ['left the box, b open', 'open a']);
  assert.deepEqual(p.f.calls.task, []);
  p.f.dom.window.close();
});

await test('on: at the last segment, with Ctrl, held down, or without an open segment nothing is left or opened', async () => {
  const p = await page({ typingTab: true }); p.start(p.b);
  assert.equal(p.tab().defaultPrevented, false, 'last segment');
  p.start(p.a);
  assert.equal(p.tab({ ctrlKey: true }).defaultPrevented, false);
  p.tab({ repeat: true });
  assert.deepEqual(p.log, []);
  p.a.selected = false;
  assert.equal(p.tab().defaultPrevented, false);
  assert.deepEqual(p.log, []);
  assert.deepEqual(p.f.errors, []); p.f.dom.window.close();
});
console.log(`${count} tests passed`);
