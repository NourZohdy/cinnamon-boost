// The wave: LS's own drawing gets ready-made low/high values and runs only when something changed. Run: node tests/test_wave.mjs
import assert from 'node:assert/strict';
import { fakeLS } from './test-support/fake-ls.mjs';

let count = 0;
function test(name, fn) { fn(); count++; console.log('ok -', name); }
const samples = Float32Array.from({ length: 50000 }, (_, i) => Math.sin(i * 12.9898) * Math.sin(i / 700));
const bounds = piece => { let lo = piece[0], hi = lo; for (const v of piece) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi]; };

// The parts of LS 1.23 WaveformRenderer that matter here: same slicing, same remembered values.
class Renderer {
  config = { waveHeight: 32, amp: 1, waveColor: 'grey' }; audio = { chunks: [[samples]] };
  lastWaveformRenderedWidth = 0; lastWaveformRenderedScrollLeftPx = 0; draws = 0; picture = [];
  renderWave(context, channel, layer, from, to) {
    this.draws++; this.picture = [];
    for (const _ of this.renderSlice(layer, 32, from, to, channel, 0, context)) ;
    this.lastWaveformRenderedWidth = context.width; this.lastWaveformRenderedScrollLeftPx = context.scrollLeftPx;
    return false;
  }
  *renderSlice(layer, height, from, to, channel, x, context) {
    for (const slice of this.audio.chunks[channel]) {
      const part = slice.slice(Math.floor(from), Math.ceil(to)), last = part.length - 1;
      for (let i = last + 1; i > 0; i = Math.min(last, Math.max(0, i - context.samplesPerPx))) {
        const piece = part.slice(last - i, last - i + context.samplesPerPx);
        if (piece.length > 0) this.picture.push(...bounds(piece));
      }
    }
  }
}
function wave(RendererClass = Renderer) {
  const f = fakeLS({ settings: {} }), r = new RendererClass(), layer = { context: { textAlign: 'start' } };
  f.ws.visualizer = { ...f.ws.visualizer, waveformRenderer: r }; f.advance(100);       // the extension finds the player by itself
  const at = (zoom, scroll = 0) => { const samplesPerPx = samples.length / 400 / zoom, from = scroll * samplesPerPx; return [{ width: 400, zoom, scrollLeftPx: scroll, samplesPerPx, dataLength: samples.length }, 0, layer, from, Math.min(samples.length, from + 400 * samplesPerPx)]; };
  return { f, r, layer, draw: (...view) => r.renderWave(...at(...view)), own(...view) { const plain = new RendererClass(); plain.config = r.config; plain.renderWave(...at(...view)); return plain.picture; } };
}

test('the picture is exactly the one LS draws, at every zoom and up to the end of the file', () => {
  const p = wave();
  assert.notEqual(p.r.renderWave, Renderer.prototype.renderWave, 'the extension is in place');
  for (const view of [[1], [2.5, 311], [7, 1700], [40, 15600], [300, 50001]]) {
    p.draw(...view); assert.ok(p.r.picture.length > 100); assert.deepEqual(p.r.picture, p.own(...view), 'view ' + view);
  }
  p.f.dom.window.close();
});

test('nothing changed: nothing is drawn; zoom, scroll, loudness, height, colour, a reset or a wiped canvas draw again', () => {
  const p = wave(), draws = change => { const before = p.r.draws; change(); return p.r.draws - before; };
  p.draw(1);
  assert.equal(draws(() => { p.draw(1); p.draw(1); }), 0);
  assert.equal(draws(() => p.draw(2)), 1);
  assert.equal(draws(() => p.draw(2, 50)), 1);
  for (const change of [{ amp: 2 }, { waveHeight: 60 }, { waveColor: 'red' }]) assert.equal(draws(() => { p.r.config = { ...p.r.config, ...change }; p.draw(2, 50); }), 1);
  assert.equal(draws(() => { p.r.lastWaveformRenderedWidth = 0; p.draw(2, 50); }), 1, 'LS asked for a new drawing');
  assert.equal(draws(() => { p.layer.context.textAlign = 'start'; p.draw(2, 50); }), 1, 'a resized canvas is empty');
  assert.equal(draws(() => p.draw(2, 50)), 0);
  p.f.dom.window.close();
});

test('an LS that reads its samples another way still draws them itself', () => {
  class Other extends Renderer { *renderSlice(layer, height, from, to, channel) { this.picture.push(...bounds(this.audio.chunks[channel][0].subarray?.(from, to) ?? [])); } }
  class Failing extends Renderer { *renderSlice(layer, height, from, to, channel) { this.picture.push(...bounds(this.audio.chunks[channel][0].map(v => v).slice(from, to))); } }
  for (const Version of [Other, Failing]) {
    const p = wave(Version); p.draw(1);
    assert.deepEqual(p.r.picture, bounds(samples));
    const before = p.r.draws; p.draw(2);
    assert.equal(p.r.draws - before, 1, 'not drawn twice');
    assert.deepEqual(p.f.errors, []); p.f.dom.window.close();
  }
});
test('a sound that LS loads in pieces is left alone: reading a piece would download it', () => {
  class Pieces extends Renderer { audio = { decoder: { samplesPerChunk: 160000 }, get chunks() { throw new Error('read'); } }; }
  const p = wave(Pieces);
  assert.equal(p.r.renderWave, Pieces.prototype.renderWave);
  assert.deepEqual(p.f.errors, []); p.f.dom.window.close();
});
console.log(`${count} tests passed`);
