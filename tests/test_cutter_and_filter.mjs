import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { cutActionForEvent, matchesTaskFilter, waveformOverlayBox } = require('../src/page/helpers.js');

// 1. cutActionForEvent: Intuitive I / O / C / Esc + [ / ] aliases (English + Arabic layouts via physical event.code)
assert.equal(cutActionForEvent({ code: 'KeyI', key: 'i' }, false), 'in');
assert.equal(cutActionForEvent({ code: 'KeyO', key: 'o' }, false), 'out');
assert.equal(cutActionForEvent({ code: 'BracketLeft', key: '[' }, false), 'in');
assert.equal(cutActionForEvent({ code: 'BracketRight', key: ']' }, false), 'out');
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c' }, false), 'cut');
assert.equal(cutActionForEvent({ code: 'Escape', key: 'Escape' }, false), 'cancel');
// Arabic layout produces Arabic characters in event.key, but physical event.code is identical
assert.equal(cutActionForEvent({ code: 'KeyI', key: 'ه' }, false), 'in');
assert.equal(cutActionForEvent({ code: 'KeyO', key: 'خ' }, false), 'out');
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'ؤ' }, false), 'cut');
assert.equal(cutActionForEvent({ code: 'BracketLeft', key: 'ج' }, false), 'in');
assert.equal(cutActionForEvent({ code: 'BracketRight', key: 'د' }, false), 'out');
// Ignored while typing, with modifiers, repeat, or IME composition
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c' }, true), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', ctrlKey: true }, false), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', altKey: true }, false), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', metaKey: true }, false), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', shiftKey: true }, false), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', repeat: true }, false), null);
assert.equal(cutActionForEvent({ code: 'KeyC', key: 'c', isComposing: true }, false), null);

// 2. matchesTaskFilter: source_id, file_name, ID, Unicode, status pills
const taskA = { id: 100201, data: { source_id: 'TV_SERIES_Tripoli_01', file_name: 'clip_01.mp4' }, is_labeled: false, total_annotations: 0 };
const taskB = { id: 100202, data: { source_id: 'Podcast_Benghazi_Tech', file_name: 'ep_02.mp4' }, is_labeled: true, total_annotations: 1 };
assert.equal(matchesTaskFilter(taskA, 'tripoli', 'all'), true);
assert.equal(matchesTaskFilter(taskA, 'tripoli', 'todo'), true);
assert.equal(matchesTaskFilter(taskA, 'tripoli', 'done'), false);
assert.equal(matchesTaskFilter(taskB, 'benghazi', 'done'), true);
assert.equal(matchesTaskFilter(taskB, 'benghazi', 'todo'), false);
assert.equal(matchesTaskFilter(taskB, '100202', 'all'), true);
assert.equal(matchesTaskFilter(taskA, 'ep_02', 'all'), false);
assert.equal(matchesTaskFilter({ id: 5, rowText: 'شط الحرية 1975' }, 'الحرية', 'all'), true);

// 2b. waveformOverlayBox geometry (zoom=1, zoomed+scrolled, off-screen, null)
assert.deepEqual(waveformOverlayBox(null, 5, 100, 1, 0), { visible: false, leftPct: 0, widthPct: 0 });
assert.deepEqual(waveformOverlayBox(10, 25, 100, 1, 0), { visible: true, leftPct: 10, widthPct: 15 });
// Zoom=4 => viewSpan = 25s; scrollLeft=0.2 => viewStart = 20s..45s; markIn=25s..30s => (5/25)=20%, width=20%
assert.deepEqual(waveformOverlayBox(25, 30, 100, 4, 0.2), { visible: true, leftPct: 20, widthPct: 20 });
assert.deepEqual(waveformOverlayBox(5, 10, 100, 4, 0.5), { visible: false, leftPct: 0, widthPct: 0 });

// 3. End-to-end cutter.js in JSDOM
{
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://annotation.dlnlp.ai/cinnamon/projects/18/data?task=100', runScripts: 'outside-only' });
  const { window } = dom;
  const createdRegions = [];
  const label = { selected: false, setSelected(v) { this.selected = v; } };
  const waveContainer = window.document.createElement('div');
  window.document.body.appendChild(waveContainer);
  const ws = {
    currentTime: 1.0,
    duration: 100,
    zoom: 1,
    visualizer: { container: waveContainer, getScrollLeft: () => 0 },
    regions: { selected: [] },
    addRegion(opts) { return { ...opts }; },
  };
  const ann = {
    names: new Map([
      ['audio', { type: 'audio', addRegion(r) { createdRegions.push(r); return r; } }],
      ['labels', { type: 'labels', children: [label] }],
    ]),
  };
  let taskId = 100;
  const bar = window.document.createElement('div');
  window.document.body.appendChild(bar);

  window.CinnamonBoost = {
    helpers: { cutActionForEvent, waveformOverlayBox, isEditingField: () => false, shortTime: s => s.toFixed(1), svg: d => `<svg>${d}</svg>` },
    features: {},
  };
  const tickCallbacks = [];
  const frameCallbacks = [];
  const ctx = {
    window,
    document: window.document,
    editing: () => ({ ann, ws }),
    selectedAnnotation: () => ann,
    currentTaskId: () => taskId,
    toolbar: { bar },
    scheduler: {
      onTick(_slot, fn) { tickCallbacks.push(fn); },
      onFrame(_slot, fn) { frameCallbacks.push(fn); },
    },
  };
  vm.runInContext(
    readFileSync(new URL('../src/page/features/cutter.js', import.meta.url), 'utf8'),
    dom.getInternalVMContext()
  );
  const api = window.CinnamonBoost.features.cutter.start(ctx);

  // Idle toolbar shows only Start [I] (no redundant Cut [C] button)
  assert.equal(bar.querySelector('.so-cut-in').hidden, false);
  assert.equal(bar.querySelector('.so-cut-btn').hidden, true);
  assert.equal(bar.querySelector('.so-cut-out').hidden, true);
  assert.equal(api.overlay.hidden, true);

  // I + O workflow + toast feedback + live growing blue overlay + elapsed badge
  ws.currentTime = 2.0;
  assert.equal(api.handleAction('in'), true);
  assert.equal(api.markIn, 2.0);
  assert.equal(bar.querySelector('.so-cut-in').hidden, true);
  assert.equal(bar.querySelector('.so-cut-out').hidden, false);
  assert.equal(bar.querySelector('.so-cut-btn').hidden, false);
  assert.equal(api.overlay.hidden, false);
  assert.equal(parseFloat(api.overlay.style.left), 2);
  assert.equal(api.toast.dataset.tone, 'info');
  assert.match(api.toast.textContent, /Started segment/);

  ws.currentTime = 12.0;
  frameCallbacks[0]();
  assert.match(bar.querySelector('.so-cut-badge').textContent, /\+10\.0s/);
  assert.equal(parseFloat(api.overlay.style.width), 10);

  // Too-short mark Out shows warning toast
  ws.currentTime = 2.01;
  api.handleAction('out');
  assert.equal(api.toast.dataset.tone, 'warn');
  assert.equal(api.markIn, 2.0);

  ws.currentTime = 4.5;
  assert.equal(api.handleAction('out'), true);
  assert.equal(api.markIn, null);
  assert.equal(api.overlay.hidden, true);
  assert.equal(api.toast.dataset.tone, 'ok');
  assert.match(api.toast.textContent, /Segment added/);
  assert.deepEqual(createdRegions[0], { start: 2.0, end: 4.5 });

  // Continuous C -> C -> C workflow + accent toast
  ws.currentTime = 10.0;
  api.handleAction('cut');
  assert.equal(api.markIn, 10.0);
  ws.currentTime = 12.2;
  api.handleAction('cut');
  assert.deepEqual(createdRegions[1], { start: 10.0, end: 12.2 });
  assert.equal(api.markIn, 12.2);
  assert.equal(api.toast.dataset.tone, 'accent');
  assert.match(api.toast.textContent, /Split/);
  ws.currentTime = 15.0;
  api.handleAction('cut');
  assert.deepEqual(createdRegions[2], { start: 12.2, end: 15.0 });
  assert.equal(api.markIn, 15.0);

  // Cancel with Escape
  assert.equal(api.handleAction('cancel'), true);
  assert.equal(api.markIn, null);
  assert.match(api.toast.textContent, /cancelled/);

  // Help popover toggles cleanly
  assert.equal(api.helpPop.hidden, true);
  bar.querySelector('.so-help-btn').click();
  assert.equal(api.helpPop.hidden, false);

  // Task switch resets armed markIn
  ws.currentTime = 20.0;
  api.handleAction('in');
  assert.equal(api.markIn, 20.0);
  taskId = 101;
  tickCallbacks[0]();
  assert.equal(api.markIn, null);

  dom.window.close();
}

// 4. End-to-end filter.js in JSDOM (zero network calls)
{
  const dom = new JSDOM(`<!doctype html><html><body>
    <div class="dm-wrap">
      <div class="dm-list">
        <div role="row"><input aria-label="Select Task 101" type="checkbox"><span>Tripoli_Show_01</span></div>
        <div role="row"><input aria-label="Select Task 102" type="checkbox"><span>Benghazi_Podcast_02</span></div>
      </div>
    </div>
  </body></html>`, { url: 'https://annotation.dlnlp.ai/cinnamon/projects/18/data', runScripts: 'outside-only' });
  const { window } = dom;
  let networkCalls = 0;
  window.fetch = () => { networkCalls++; throw new Error('filter.js must not call fetch'); };
  window.DM = {
    taskStore: {
      list: [
        { id: 101, data: { source_id: 'Tripoli_Show_01' }, is_labeled: false, total_annotations: 0 },
        { id: 102, data: { source_id: 'Benghazi_Podcast_02' }, is_labeled: true, total_annotations: 1 },
      ],
    },
  };
  window.CinnamonBoost = { helpers: { matchesTaskFilter }, features: {} };
  const ctx = {
    window,
    document: window.document,
    scheduler: { onPoll() {} },
  };
  vm.runInContext(
    readFileSync(new URL('../src/page/features/filter.js', import.meta.url), 'utf8'),
    dom.getInternalVMContext()
  );
  const api = window.CinnamonBoost.features.filter.start(ctx);
  const rows = [...window.document.querySelectorAll('[role="row"]')];
  const input = api.bar.querySelector('.so-filter-in');
  input.value = 'benghazi';
  input.dispatchEvent(new window.Event('input'));
  assert.equal(rows[0].classList.contains('so-filter-hidden'), true);
  assert.equal(rows[1].classList.contains('so-filter-hidden'), false);
  assert.equal(api.bar.querySelector('.so-filter-count').textContent, '1 / 2');

  api.bar.querySelector('.so-filter-clear').click();
  assert.equal(rows[0].classList.contains('so-filter-hidden'), false);
  assert.equal(rows[1].classList.contains('so-filter-hidden'), false);
  assert.equal(networkCalls, 0);

  dom.window.close();
}

console.log('cutter.js and filter.js unit + JSDOM tests passed');
