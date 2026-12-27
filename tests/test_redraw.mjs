// The page is only touched when something changed. Run: node tests/test_redraw.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
async function test(name, fn) { await fn(); count++; console.log('ok -', name); }

await test('the overview strip is redrawn when something visible changed, and only then', async () => {
  const f = fakeLS(); await f.flush();
  let scroll = 0;
  Object.assign(f.ws.visualizer, { getScrollLeft: () => scroll, setScrollLeft(v) { scroll = v; }, audio: { chunks: [[new Float32Array(1000).fill(0.5)]] } });
  f.resize(200);
  const redraws = change => { change?.(); f.canvasCalls.length = 0; f.advance(500); return f.canvasCalls.filter(([name]) => name === 'clearRect').length; };
  assert.equal(redraws(), 1, 'first drawing');
  assert.equal(redraws(), 0, 'nothing changed');
  assert.equal(redraws(() => { f.ws.currentTime = 0.01; }), 0, 'the play line moved less than a pixel');
  assert.equal(redraws(() => { f.ws.currentTime = 5; }), 1, 'the play line moved');
  assert.equal(redraws(() => { f.regions[0].selected = true; }), 1, 'a segment was selected');
  assert.equal(redraws(() => { f.regions[0].end = 8; }), 1, 'a segment was resized');
  assert.equal(redraws(() => { f.regions.pop(); }), 1, 'a segment was deleted');
  assert.equal(redraws(() => { f.ws.zoom = 4; }), 1, 'zoomed');
  assert.equal(redraws(() => { scroll = 0.5; }), 1, 'scrolled');
  assert.equal(redraws(() => f.resize(300)), 1, 'the window was resized');
  assert.equal(redraws(() => { f.ws.visualizer.audio = { chunks: [[new Float32Array(1000).fill(0.2)]] }; }), 1, 'another file');
  assert.equal(redraws(), 0, 'nothing changed again');
  f.dom.window.close();
});

await test('the segment list replaces only the rows that changed', async () => {
  const f = fakeLS(); await f.flush();
  f.regions.push({ id: 'c', type: 'audioregion', start: 8, end: 9, selected: false, results: [] });
  f.advance(500);
  const rows = () => [...f.d.querySelectorAll('.so-segs-item')], texts = () => rows().map(row => row.textContent);
  const before = rows();
  assert.deepEqual(texts(), ['10:01.0–0:03.0•', '20:05.0–0:07.0•', '30:08.0–0:09.0•']);
  f.ann.selectArea(f.regions[0]); f.advance(500);
  assert.deepEqual(rows().map((row, i) => row === before[i]), [true, false, true], 'only the opened segment');
  assert.equal(rows()[1].querySelector('.so-segs-row').getAttribute('aria-current'), 'true');
  before[2].querySelector('.so-segs-row').click();
  assert.deepEqual(f.calls.play.at(-1), [8, 9], 'a kept row still plays its own segment');
  f.regions.unshift({ id: 'd', type: 'audioregion', start: 0, end: 0.5, selected: false, results: [] }); f.advance(500);
  assert.deepEqual(texts(), ['10:00.0–0:00.5•', '20:01.0–0:03.0•', '30:05.0–0:07.0•', '40:08.0–0:09.0•'], 'numbers follow a new first segment');
  f.regions.splice(f.regions.findIndex(r => r.id === 'a'), 1); f.advance(500);
  assert.deepEqual(texts(), ['10:00.0–0:00.5•', '20:05.0–0:07.0•', '30:08.0–0:09.0•'], 'a deleted segment leaves');
  const last = f.regions.findIndex(r => r.id === 'c'), again = { ...f.regions[last], deleted: 0, deleteRegion() { this.deleted++; } };
  f.regions[last] = again; f.advance(500);                 // undo gives a new object with the same id and times
  rows()[2].querySelector('.so-segs-del').click(); rows()[2].querySelector('.so-segs-yes').click();
  assert.equal(again.deleted, 1, 'Delete acts on the segment that Label Studio has now');
  f.dom.window.close();
});

await test('a change in the page is followed by one layout pass, not by a second one for our own changes', async () => {
  const f = fakeLS(); await f.flush(); f.advance(500); await f.flush();
  let passes = 0;
  const query = f.d.querySelector;
  f.d.querySelector = function (selector) { if (selector === '.lsf-topbar') passes++; return query.call(this, selector); };
  f.ann.selectArea(f.regions[0]);
  f.d.querySelector('form').append(f.d.createElement('p'));
  for (let i = 0; i < 5; i++) { await f.flush(); f.advance(20); }
  assert.equal(passes, 1);
  assert.equal(f.d.querySelector('.so-segs-row[aria-current="true"] .so-segs-num').textContent, '2', 'the pass did its work');
  f.dom.window.close();
});

console.log(`\n${count} tests passed`);
