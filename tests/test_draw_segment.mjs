// 'Drawing makes a segment': a drag on the wave is a segment when the mouse is released. Run: node tests/test_draw_segment.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
async function test(name, fn) { await fn(); count++; console.log('ok -', name); }
async function page(settings) {
  const f = fakeLS({ settings }); await f.flush();
  const canvas = f.d.createElement('canvas'); f.d.querySelector('.wave').appendChild(canvas);
  const list = f.ws.regions.list, made = [], label = { selected: false, setSelected(on) { this.selected = on; } };
  f.ann.names.set('labels', { type: 'labels', children: [label] });
  f.audio.addRegion = h => { assert.equal(label.selected, true); h.isRegion = true; label.selected = false; made.push([h.start, h.end]); const r = { id: h.id, type: 'audioregion', start: h.start, end: h.end, selected: false, results: [] }; f.regions.push(r); return r; };
  const at = (type, x) => canvas.dispatchEvent(new f.w.MouseEvent(type, { button: 0, clientX: x, clientY: 60, bubbles: true, cancelable: true }));
  // LS adds its highlight while the mouse moves; `change` is what the drag does to the wave
  const drag = change => { at('pointerdown', 10); at('pointermove', 60); change(); at('pointerup', 60); at('click', 60); f.advance(700); };
  const draw = (start, end, extra) => drag(() => list.push({ id: `n${start}`, isRegion: false, start, end, selected: false, ...extra }));
  return { f, list, made, label, drag, draw, at, open: () => f.regions.find(r => r.selected)?.id };
}

await test('off by default: a drag leaves a highlight, as before', async () => {
  const p = await page(); p.draw(3.5, 4.5);
  assert.deepEqual(p.made, []); assert.equal(p.list.length, 1);
  p.f.dom.window.close();
});

await test('on: the drawn stretch becomes one segment and opens; older highlights stay highlights', async () => {
  const p = await page({ drawSegments: true });
  p.list.push({ id: 'old', isRegion: false, start: 8, end: 9, selected: false });
  p.draw(3.5, 4.5);
  assert.deepEqual(p.made, [[3.5, 4.5]]);
  assert.equal(p.open(), 'n3.5');
  assert.equal(p.label.selected, false, 'the label is switched off again');
  assert.equal(p.list.find(r => r.id === 'old').isRegion, false);
  assert.deepEqual(p.f.errors, []); p.f.dom.window.close();
});

await test('on: a very short drag, a moved highlight, a segment LS made itself and a plain click make nothing', async () => {
  const p = await page({ drawSegments: true });
  p.draw(3, 3.2);
  p.drag(() => { p.list[0].end = 4.5; });
  p.draw(6, 7, { isRegion: true });
  p.at('pointerdown', 10); p.at('pointerup', 10); p.at('click', 10); p.f.advance(700);
  assert.deepEqual(p.made, []);
  p.f.dom.window.close();
});
console.log(`${count} tests passed`);
