import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const list = '/cinnamon/projects/19/data?tab=33';
const holdKey = 'so-hold:19';
const deepKey = 'so-hold-deep:19';
const viewKey = 'so-view-v2:19:33';
const minute = 60_000;
const source = readFileSync(new URL('../src/page/features/hold.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const tableRow = wrapper => wrapper.querySelector('[data-testid="table-row"]');
const rowMarks = wrapper => [...wrapper.querySelectorAll('.so-list-marks > span')].map(pill => pill.textContent);
const chip = (app, state) => app.query(`[data-so-filter="${state}"]`);
const activeChip = app => app.query('.so-find-filters [aria-pressed="true"]').dataset.soFilter;
const resultIds = app => [...app.document.querySelectorAll('#so-find-results strong')].map(id => Number(id.textContent));
const stateOf = (app, id) => [...app.document.querySelectorAll('#so-find-results a')]
  .find(link => Number(link.querySelector('strong').textContent) === id)?.querySelector('.so-find-task-state').textContent;

function assertCounts(app, all, available, done, hold, review) {
  const buttons = [...app.document.querySelectorAll('.so-find-filters button')];
  assert.deepEqual(buttons.map(button => button.textContent), [
    `All (${all})`, `Available (${available})`, `Done (${done})`, `On hold (${hold})`, `Review (${review})`,
  ]);
  assert.equal(buttons.filter(button => button.getAttribute('aria-pressed') === 'true').length, 1);
}

function fixture({ path = list, toolbar = true, getTasks = () => [], storage = [], now = 0, quotaError = false, assign } = {}) {
  const dom = new JSDOM(toolbar ? '<div class="lsf-tab-panel"></div>' : '', {
    url: 'https://annotation.dlnlp.ai' + path, runScripts: 'outside-only',
  });
  const { window } = dom;
  const { document } = window;
  let poll, readingPage = false, timerId = 0;
  const pages = [], holds = [], writes = [], requests = new Map(), timers = new Map();
  for (const [key, value] of storage) window.localStorage.setItem(key, value);
  const setItem = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = function (key, value) {
    writes.push([key, now]);
    if (quotaError) throw new window.DOMException('Full', 'QuotaExceededError');
    setItem.call(this, key, value);
  };
  window.Date.now = () => now;
  window.setTimeout = (fn, delay) => {
    timers.set(++timerId, { fn, at: now + delay });
    return timerId;
  };
  window.clearTimeout = id => timers.delete(id);
  window.CinnamonBoost = { features: {} };
  window.eval(source);
  window.fetch = (url, options) => {
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.headers.Accept, 'application/json');
    const { pathname, searchParams } = new URL(url, window.location.href);
    if (pathname === '/cinnamon/api/tasks') {
      assert.equal(searchParams.get('project'), window.location.pathname.split('/')[3]);
      assert.equal(searchParams.get('page_size'), '100');
      assert.equal(readingPage, false, 'pages must load sequentially');
      readingPage = true;
      const page = Number(searchParams.get('page'));
      const view = searchParams.get('view');
      pages.push([view, page]);
      const tasks = getTasks(view);
      return Promise.resolve({
        ok: true,
        async json() {
          await Promise.resolve();
          readingPage = false;
          return { tasks: tasks.slice((page - 1) * 100, page * 100), total: tasks.length };
        },
      });
    }
    assert.equal(pathname, '/cinnamon/security/ui-policy');
    const id = Number(searchParams.get('hold_task'));
    assert.ok(id > 0);
    assert.ok(!requests.has(id), 'rows and finder must share requests for the same task');
    assert.ok(requests.size < 6, 'rows and finder must share the six-request limit');
    holds.push(id);
    return new Promise((resolve, reject) => {
      requests.set(id, resolve);
      options.signal.addEventListener('abort', () => {
        if (requests.get(id) === resolve) requests.delete(id);
        reject(new window.DOMException('Aborted', 'AbortError'));
      });
    });
  };
  const featureWindow = assign ? {
    MutationObserver: window.MutationObserver,
    AbortController: window.AbortController,
    localStorage: window.localStorage,
    setTimeout: window.setTimeout,
    clearTimeout: window.clearTimeout,
    fetch: window.fetch,
    innerWidth: window.innerWidth,
    addEventListener: window.addEventListener.bind(window),
    location: {
      get pathname() { return window.location.pathname; },
      get search() { return window.location.search; },
      assign,
    },
  } : window;
  window.CinnamonBoost.features.hold.start({ window: featureWindow, document, scheduler: { onPoll: (_, fn) => { poll = fn; } } });

  function addRow(id, sidebar = false) {
    const wrapper = document.createElement('div');
    wrapper.className = 'lsf-table__row-wrapper';
    wrapper.innerHTML = `<div class="lsf-table-row" data-testid="table-row">
      <div class="lsf-table__cell lsf-select-row"><input type="checkbox"></div>
      ${sidebar ? `<div class="lsf-table__cell"><span>${id}</span></div>
      <div class="lsf-table__cell">Click to load</div><div class="lsf-table__cell lsf-show-source"></div>`
    : `<div class="lsf-table__cell">Audio</div><div class="lsf-table__cell"><span>${id}</span></div>`}</div>`;
    document.body.append(wrapper);
    return wrapper;
  }

  function finish(id, hold) {
    const resolve = requests.get(id);
    assert.ok(resolve, 'expected an active hold request for ' + id);
    requests.delete(id);
    resolve({ ok: hold !== undefined, json: async () => ({ hold }) });
  }

  function route(path) {
    window.history.replaceState(null, '', path);
    poll();
  }

  const query = selector => document.querySelector(selector);
  return {
    window, document, pages, holds, writes, requests, poll, addRow, finish, route, query,
    advance(time) {
      now = time;
      for (const [id, { fn, at }] of timers) {
        if (at > now) continue;
        timers.delete(id);
        fn();
      }
      poll();
    },
    async close() {
      route('/cinnamon/projects/19/settings');
      for (const id of requests.keys()) finish(id, false);
      await flush();
      window.close();
    },
  };
}

const tasks = Array.from({ length: 205 }, (_, index) => ({
  id: 101 + index, annotators: [1], total_annotations: 1, data: { file_name: 'clip-' + (101 + index) + '.wav' },
}));
tasks[0].annotators = [1, 1, 2];
tasks[1].annotators = [1, 1];
tasks[1].total_annotations = 5;
delete tasks[2].annotators;
tasks[2].total_annotations = 3;
tasks[3].annotators = [];
tasks[3].total_annotations = 4;
tasks[4].annotators = [1, '1', 2, 3];
delete tasks[204].annotators;
tasks[204].total_annotations = 2;
for (const id of [106, 107, 250]) {
  Object.assign(tasks[id - 101], { annotators: [], total_annotations: 0 });
}
const getTasks = view => view === '33' ? tasks : [{ ...tasks[0], annotators: [1] }];

const fiberKey = '__reactFiber$test';
function attachFiber(wrapper, depth, memoizedProps) {
  const taskFiber = { memoizedProps };
  let fiber = taskFiber;
  for (let i = 0; i < depth; i++) fiber = { return: fiber };
  Object.defineProperty(tableRow(wrapper), fiberKey, { value: fiber, configurable: true });
  return taskFiber;
}

const sidebar = fixture({ getTasks: () => tasks.slice(0, 2) });
const listFallback = sidebar.addRow(101);
Object.defineProperty(tableRow(listFallback), fiberKey, { get() { throw new Error('Unreadable fiber'); } });
const listFiber = sidebar.addRow(109);
attachFiber(listFiber, 2, { data: { id: 102 }, row: { id: 109 } });
await flush();
assert.deepEqual(sidebar.holds, [101, 102]);
sidebar.finish(101, true);
sidebar.finish(102, false);
await flush();
assert.deepEqual(rowMarks(listFallback), ['On hold', 'Review']);
assert.deepEqual(rowMarks(listFiber), ['Review']);
assert.equal(listFallback.classList.contains('so-marks-compact'), false);
const sidebarTrigger = sidebar.query('.so-find-host button');
sidebarTrigger.click();
assert.ok(sidebar.query('[role="dialog"]'));
listFallback.remove();
listFiber.remove();

const sidebarRow = sidebar.addRow(0, true);
const recycledFiber = attachFiber(sidebarRow, 2, { data: { id: 101 } });
const reviewRow = sidebar.addRow(0, true);
attachFiber(reviewRow, 5, { data: { id: 102.5 }, item: { id: 102 } });
const countOnly = sidebar.addRow(101, true);
const tooDeep = sidebar.addRow(101, true);
attachFiber(tooDeep, 6, { row: { id: 101 } });
const currentTaskRow = sidebar.addRow(0, true);
attachFiber(currentTaskRow, 0, { row: { id: 102 } });
sidebar.window.DM = { taskStore: { total: 4 } };
sidebar.route(list + '&task=101');
await flush();
assert.equal(sidebar.query('.so-find-host'), null);
assert.equal(sidebar.query('[role="dialog"]'), null);
assert.equal(sidebarTrigger.getAttribute('aria-expanded'), 'false');
assert.deepEqual(sidebar.pages, [['33', 1]], 'the sidebar reuses the list snapshot');
assert.deepEqual(sidebar.holds, [101, 102], 'the sidebar reuses hold results');
assert.deepEqual(rowMarks(sidebarRow), ['On hold', 'Review']);
assert.deepEqual(rowMarks(reviewRow), ['Review']);
assert.deepEqual(rowMarks(currentTaskRow), ['Review']);
assert.deepEqual(rowMarks(countOnly), [], 'annotation counts never act as task IDs');
assert.deepEqual(rowMarks(tooDeep), [], 'the seventh fiber is outside the search limit');
assert.equal(sidebarRow.querySelector('.so-list-marks').parentElement,
  sidebarRow.querySelector('.lsf-select-row').nextElementSibling);
assert.ok(sidebarRow.classList.contains('so-marks-compact'));
assert.ok(sidebarRow.classList.contains('so-hold-row'));
assert.ok(sidebarRow.classList.contains('so-multi-row'));

recycledFiber.memoizedProps = { row: { id: 102 } };
sidebar.route(list + '&task=102');
assert.deepEqual(rowMarks(sidebarRow), ['Review']);
assert.equal(sidebarRow.classList.contains('so-hold-row'), false);
assert.equal(sidebarRow.querySelector('.so-multi-pill').title, '1 annotator · 5 annotations');
recycledFiber.memoizedProps = { data: { id: 103 } };
sidebar.poll();
assert.deepEqual(rowMarks(sidebarRow), []);
assert.deepEqual(sidebar.holds, [101, 102, 103]);
sidebar.finish(103, true);
await flush();
assert.deepEqual(rowMarks(sidebarRow), ['On hold']);
assert.equal(sidebarRow.classList.contains('so-multi-row'), false);

// Changes in the editor or its wave tooltip do not rescan the list; a new list row still does.
const editorPart = sidebar.document.createElement('div');
editorPart.className = 'lsf-main-view__annotation';
const waveTooltip = sidebar.document.createElement('span');
waveTooltip.id = 'tooltip-x';
sidebar.document.body.append(editorPart, waveTooltip);
await flush();
let rescans = 0;
const listQuery = sidebar.document.querySelectorAll;
sidebar.document.querySelectorAll = function (selector) { rescans++; return listQuery.call(this, selector); };
waveTooltip.textContent = '00:01.00';
waveTooltip.firstChild.data = '00:02.00';
editorPart.append(sidebar.document.createElement('p'));
await flush();
assert.equal(rescans, 0);
sidebar.addRow(101, true).remove();
await flush();
assert.equal(rescans, 1);
delete sidebar.document.querySelectorAll;
delete tableRow(sidebarRow)[fiberKey];
sidebar.poll();
assert.deepEqual(rowMarks(sidebarRow), []);
assert.equal(sidebarRow.classList.contains('so-marks-compact'), false);
assert.deepEqual(sidebar.pages, [['33', 1]]);
sidebar.route('/cinnamon/projects/19/settings');
assert.equal(sidebar.query('.so-list-marks, .so-marks-compact, .so-hold-row, .so-multi-row'), null);
await sidebar.close();

const app = fixture({ path: list + '&task=101', getTasks });
const recycled = app.addRow(101);
for (const id of [102, 103, 104, 105, 106, 107, 101]) app.addRow(id);
app.route('/cinnamon/projects/19/settings');
assert.deepEqual(app.holds, []);
assert.deepEqual(app.pages, []);
assert.equal(app.query('.so-find-host'), null);

app.route(list);
app.poll();
assert.deepEqual(app.holds, [101, 102, 103, 104, 105, 106]);
const trigger = app.query('.lsf-tab-panel .so-find-host button');
assert.equal(trigger.textContent, 'Find');
trigger.click();
await flush();
assert.deepEqual(app.pages, [['33', 1], ['33', 2], ['33', 3]]);
assertCounts(app, 205, 0, 196, 0, 6);
assert.equal(activeChip(app), 'all');
assert.equal(resultIds(app).length, 205);
for (const [id, label] of [[101, 'Review'], [102, 'Review'], [103, 'Review'], [104, 'Review'],
  [105, 'Review'], [106, 'Checking'], [108, 'Done']]) {
  assert.equal(stateOf(app, id), label);
}
assert.equal(app.query('[role="status"]').textContent, 'Checking hold 0 / 205 · updated just now');

app.finish(101, true);
await flush();
assert.equal(app.requests.size, 6);
assert.equal(app.holds.at(-1), 107);
assert.ok(recycled.classList.contains('so-hold-row'));
assert.ok(recycled.classList.contains('so-multi-row'));
const badges = recycled.querySelector('.so-list-marks');
assert.deepEqual([...badges.children].map(pill => pill.textContent), ['On hold', 'Review']);
assert.equal(badges.lastElementChild.title, '2 annotators · 1 annotation');
app.poll();
assert.equal(recycled.querySelector('.so-list-marks'), badges);
assertCounts(app, 205, 0, 196, 0, 6);
assert.equal(stateOf(app, 101), 'Review');
assert.equal(app.query('[role="status"]').textContent, 'Checking hold 1 / 205 · updated just now');

app.finish(102, false);
recycled.querySelector('.lsf-table__cell span').firstChild.data = '102';
await flush();
assert.ok(!recycled.classList.contains('so-hold-row'));
assert.ok(recycled.classList.contains('so-multi-row'));
assert.equal(recycled.querySelector('.so-hold-pill'), null);
assert.equal(recycled.querySelector('.so-multi-pill').title, '1 annotator · 5 annotations');
assert.equal(app.holds.at(-1), 108);

app.query('.so-find-status button').click();
assert.equal(app.query('[role="dialog"]'), null);
assert.equal(app.document.activeElement, trigger);
const countBeforeCancel = app.holds.length;
app.finish(103, undefined);
for (const id of app.requests.keys()) app.finish(id, false);
await flush();
assert.equal(app.holds.length, countBeforeCancel);

trigger.click();
await flush();
assert.deepEqual(app.pages, [['33', 1], ['33', 2], ['33', 3]]);
assertCounts(app, 205, 2, 196, 0, 6);
while (app.requests.size) {
  for (const id of app.requests.keys()) app.finish(id, id === 250 || id === 305);
  await flush();
}
assertCounts(app, 205, 2, 196, 1, 6);
assert.equal(app.query('[role="status"]').textContent, 'Checked 205 / 205 · 1 unavailable · updated just now');
assert.equal(app.query('.so-find-status button').hidden, true);

chip(app, 'available').click();
assert.equal(activeChip(app), 'available');
assert.deepEqual(resultIds(app), [106, 107]);
chip(app, 'hold').click();
assert.deepEqual(resultIds(app), [250]);
chip(app, 'done').click();
assert.equal(resultIds(app).length, 196);
chip(app, 'review').click();
assert.deepEqual(resultIds(app), [101, 102, 103, 104, 105, 305]);
const links = [...app.document.querySelectorAll('#so-find-results a')];
assert.equal(links.at(-1).getAttribute('href'), list + '&task=305');
assert.equal(links[0].querySelector('strong').textContent, '101');
assert.equal(links[0].querySelector('.so-find-name').textContent, ' · clip-101.wav');
assert.equal(links[0].title, 'clip-101.wav');
app.document.activeElement.dispatchEvent(new app.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
assert.equal(app.query('[role="dialog"]'), null);
assert.equal(app.document.activeElement, trigger);

trigger.click();
await flush();
app.document.body.click();
assert.equal(app.query('[role="dialog"]'), null);

app.advance(14999);
assert.equal(app.holds.filter(id => id === 103).length, 1);
app.advance(15000);
assert.equal(app.holds.at(-1), 103);
app.finish(103, false);
await flush();

app.route(list + '&task=101');
assert.equal(app.query('.so-list-marks'), null);
app.route(list);
await flush();
assert.equal(app.pages.length, 3);
app.advance(30 * minute - 1);
assert.equal(app.pages.length, 3);
app.advance(30 * minute);
await flush();
assert.equal(app.pages.length, 3);
trigger.click();
app.route('/cinnamon/projects/19/data?tab=34');
assert.equal(app.query('[role="dialog"]'), null);
await flush();
assert.deepEqual(app.pages.at(-1), ['34', 1]);
const heldRow = app.query('.so-hold-row');
assert.ok(heldRow);
assert.equal(heldRow.querySelector('.so-multi-pill'), null);

const fresh = fixture({ getTasks, toolbar: false, storage: Object.entries(app.window.localStorage), now: 42 * minute });
const cachedHeld = fresh.addRow(101);
const cachedAvailable = fresh.addRow(102);
fresh.poll();
assert.deepEqual(fresh.holds, []);
assert.deepEqual(fresh.pages, []);
assert.ok(cachedHeld.classList.contains('so-hold-row'));
assert.ok(cachedHeld.classList.contains('so-multi-row'));
assert.ok(!cachedAvailable.classList.contains('so-hold-row'));
fresh.query('.so-find-fixed button').click();
assertCounts(fresh, 205, 2, 196, 1, 6);
assert.equal(activeChip(fresh), 'review');
assert.equal(fresh.query('[role="status"]').textContent, 'Checked 205 / 205 · updated 42 min ago');
assert.deepEqual(fresh.holds, []);
assert.deepEqual(fresh.pages, []);
fresh.advance(120 * minute);
assert.equal(fresh.query('[role="status"]').textContent, 'Checked 205 / 205 · updated 2 h ago');
fresh.advance(3 * 24 * 60 * minute);
assert.equal(fresh.query('[role="status"]').textContent, 'Checked 205 / 205 · updated 3 days ago');
assert.deepEqual(fresh.holds, []);
assert.deepEqual(fresh.pages, []);
assert.ok(cachedHeld.classList.contains('so-hold-row'));
fresh.addRow(999);
await flush();
assert.deepEqual(fresh.holds, [999]);
assert.deepEqual(fresh.pages, []);
fresh.finish(999, false);
await flush();

const read = (fixture, key) => JSON.parse(fixture.window.localStorage.getItem(key));
const otherViewKey = 'so-view-v2:19:34';
const storage = Object.entries(app.window.localStorage);
const refreshedHolds = { ...read(app, holdKey), 900: [1, 30 * minute], 901: [0, 30 * minute] };
const changedTasks = tasks.slice(0, 2);
const changedView = fixture({ getTasks: () => changedTasks, storage, now: 60 * minute });
changedView.query('.so-find-host button').click();
assert.deepEqual(changedView.pages, []);
changedView.window.DM = { taskStore: { total: 2 } };
changedView.poll();
await flush();
assert.deepEqual(changedView.pages, [['33', 1]]);
assert.deepEqual(changedView.holds, []);
assert.equal(read(changedView, viewKey).tasks.length, 2);
assert.equal(changedView.query('[role="status"]').textContent, 'Checked 2 / 2 · files updated just now · hold checked 1 h ago');
changedView.window.DM.taskStore.total = 3;
changedView.poll();
await flush();
changedView.poll();
await flush();
assert.deepEqual(changedView.pages, [['33', 1], ['33', 1]], 'a stale SPA total must not cause a request loop');
changedTasks.push(tasks[2], { ...tasks[5], id: 999 });
changedView.window.DM.taskStore.total = 4;
changedView.poll();
await flush();
assert.deepEqual(changedView.pages, [['33', 1], ['33', 1], ['33', 1]]);
assert.deepEqual(changedView.holds, [999], 'a new task in the open finder gets its own hold check');
changedView.finish(999, false);
await flush();
assertCounts(changedView, 4, 1, 0, 0, 3);

const refreshing = fixture({
  getTasks: () => [
    ...tasks.slice(0, 5), { ...tasks[5], total_annotations: 1 }, ...tasks.slice(6),
    { ...tasks[1], id: 901 }, { ...tasks[5], id: 902 },
  ], now: 42 * minute,
  storage: [...storage, [holdKey, JSON.stringify(refreshedHolds)]],
});
refreshing.query('.so-find-host button').click();
chip(refreshing, 'all').click();
assert.deepEqual(refreshing.pages, []);
const otherView = read(refreshing, otherViewKey);
assert.ok(otherView);
const refresh = refreshing.query('.so-find-refresh');
assert.equal(refresh.textContent, 'Refresh');
assert.equal(refresh.title, 'Updates done, review and new files. Keeps saved hold results.');
assert.equal(refresh.getAttribute('aria-description'), refresh.title);
refresh.click();
assert.equal(read(refreshing, viewKey), null);
assert.deepEqual(read(refreshing, holdKey), refreshedHolds);
assert.deepEqual(read(refreshing, otherViewKey), otherView);
await flush();
assert.deepEqual(refreshing.pages, [['33', 1], ['33', 2], ['33', 3]]);
assert.deepEqual(refreshing.holds, [902]);
assert.equal(read(refreshing, viewKey).fetchedAt, 42 * minute);
assert.equal(stateOf(refreshing, 106), 'Done');
assert.equal(stateOf(refreshing, 902), 'Checking');
refreshing.finish(902, true);
await flush();
assert.equal(stateOf(refreshing, 902), 'On hold');
assert.deepEqual(read(refreshing, holdKey), { ...refreshedHolds, 902: [1, 42 * minute] });
assert.equal(read(refreshing, deepKey), null);

const deepTasks = [...tasks.slice(0, 7), { ...tasks[5], id: 901 }];
const deepStarted = 120 * minute;
const deepExpires = deepStarted + 15 * minute;
const deep = fixture({
  getTasks: () => deepTasks, now: deepStarted,
  storage: [
    [viewKey, JSON.stringify({ tasks: read(refreshing, viewKey).tasks.slice(0, 7), fetchedAt: 119 * minute })],
    [otherViewKey, JSON.stringify(otherView)],
    [holdKey, JSON.stringify(refreshedHolds)],
  ],
});
deep.query('.so-find-host button').click();
assert.deepEqual(deep.pages, []);
assert.deepEqual(deep.holds, []);
const deepButton = deep.query('.so-find-deep-refresh');
const deepTitle = 'Rechecks hold for every task. Takes a few minutes; available once every 15 minutes.';
assert.equal(deepButton.textContent, 'Deep refresh');
assert.equal(deepButton.title, deepTitle);
assert.equal(deepButton.disabled, false);
deepButton.click();
assert.equal(read(deep, deepKey), deepStarted);
assert.equal(deepButton.disabled, true);
assert.equal(deepButton.getAttribute('aria-disabled'), 'true');
assert.equal(deepButton.title, 'Available again in 15 min');
await flush();
assert.deepEqual(deep.pages, [['33', 1]]);
assert.deepEqual(deep.holds, [101, 102, 103]);
assert.equal(read(deep, holdKey)[901], undefined);
deep.addRow(999);
await flush();
assert.equal(deep.requests.size, 3);
deep.finish(101, false);
await flush();
assert.equal(deep.requests.size, 3);
assert.equal(deep.holds.at(-1), 999);
while (deep.requests.size) {
  assert.ok(deep.requests.size <= 3);
  deep.finish(deep.requests.keys().next().value, false);
  await flush();
}
assert.deepEqual(deep.holds.filter(id => id !== 999), deepTasks.map(task => task.id));
for (const { id } of deepTasks) assert.deepEqual(read(deep, holdKey)[id], [0, deepStarted]);
assert.deepEqual(read(deep, holdKey)[900], refreshedHolds[900]);

const cooling = fixture({
  path: '/cinnamon/projects/19/data?tab=34',
  getTasks: () => deepTasks,
  storage: Object.entries(deep.window.localStorage),
  now: deepStarted + 3 * minute,
});
cooling.query('.so-find-host button').click();
const coolingButton = cooling.query('.so-find-deep-refresh');
assert.equal(coolingButton.disabled, true);
assert.equal(coolingButton.getAttribute('aria-disabled'), 'true');
assert.equal(coolingButton.title, 'Available again in 12 min');
coolingButton.click();
assert.deepEqual(cooling.pages, []);
assert.deepEqual(cooling.holds, []);
cooling.advance(deepStarted + 4 * minute);
assert.equal(coolingButton.title, 'Available again in 11 min');
cooling.advance(deepExpires - 1);
assert.equal(coolingButton.title, 'Available again in 1 min');
assert.equal(coolingButton.disabled, true);
cooling.advance(deepExpires);
assert.equal(coolingButton.disabled, false);
assert.equal(coolingButton.getAttribute('aria-disabled'), 'false');
assert.equal(coolingButton.title, deepTitle);
coolingButton.click();
await flush();
assert.equal(cooling.requests.size, 3);
cooling.query('.so-find-status button').click();
assert.equal(cooling.query('[role="dialog"]'), null);
for (const id of cooling.requests.keys()) cooling.finish(id, false);
await flush();
assert.deepEqual(cooling.holds, [101, 102, 103]);
assert.equal(read(cooling, deepKey), deepExpires);
cooling.route('/cinnamon/projects/20/data?tab=34');
cooling.query('.so-find-host button').click();
await flush();
assert.equal(cooling.query('.so-find-deep-refresh').disabled, false);

const batching = fixture({
  getTasks: () => tasks.slice(0, 8), now: 120 * minute,
  storage: [[holdKey, JSON.stringify({ 900: [1, 0], 901: [0, 119 * minute] })]],
});
batching.query('.so-find-host button').click();
await flush();
const holdWrites = () => batching.writes.filter(([key]) => key === holdKey).map(([, at]) => at);
batching.finish(101, true);
batching.finish(102, false);
await flush();
batching.advance(120 * minute + 999);
assert.deepEqual(holdWrites(), []);
batching.advance(120 * minute + 1000);
assert.deepEqual(holdWrites(), [120 * minute + 1000]);
assert.deepEqual(read(batching, holdKey), { 101: [1, 120 * minute], 102: [0, 120 * minute], 900: [1, 0], 901: [0, 119 * minute] });
for (const id of batching.requests.keys()) batching.finish(id, false);
await flush();
assert.deepEqual(holdWrites(), [120 * minute + 1000, 120 * minute + 1000]);
batching.advance(120 * minute + 2000);
assert.equal(holdWrites().length, 2);
assert.equal(Object.keys(read(batching, holdKey)).length, 10);
assert.deepEqual(Object.keys(batching.window.localStorage).sort(), [holdKey, viewKey]);

const memoryOnly = fixture({
  getTasks: () => [tasks[5]], quotaError: true,
  storage: [[holdKey, 'invalid JSON'], [viewKey, 'invalid JSON']],
});
const memoryTrigger = memoryOnly.query('.so-find-host button');
memoryTrigger.click();
await flush();
memoryOnly.finish(106, false);
await flush();
memoryTrigger.click();
memoryTrigger.click();
assertCounts(memoryOnly, 1, 1, 0, 0, 0);
assert.deepEqual(memoryOnly.pages, [['33', 1]]);
assert.deepEqual(memoryOnly.holds, [106]);

const empty = fixture({ toolbar: false });
assert.deepEqual(empty.pages, []);
empty.query('.so-find-fixed button').click();
await flush();
assert.deepEqual(empty.pages, [['33', 1]]);
assert.equal(empty.query('[role="status"]').textContent, 'No tasks in this view · updated just now');

const videoA = '2ymN_5l3GpM';
const videoB = 'V7RHWOzU-vw';
const fileName = (videoId, category, segment) =>
  `${videoId}__${category}__${videoId}_seg_${String(segment).padStart(6, '0')}__ANNOTATION_CHUNK.mp4`;
const sourceTasks = [
  [fileName(videoB, 'MOVIE', 1), [1, 2], 2],
  [fileName(videoA, 'MOVIE', 1), [1, 2], 2],
  [fileName(videoA, 'MOVIE', 2), [], 0],
  [fileName(videoA, 'MOVIE', 3), [], 0],
  [fileName(videoA, 'PODCAST', 1), [1], 1],
  [fileName('third', 'TV_SERIES', 1), [], 0],
  [fileName('fourth', 'DAILY_LIFE_VLOGGER', 1), [], 0],
  ['unknown__lowercase__clip.mp4', [1, 2], 2],
  [undefined, [], 0],
  [fileName(videoB, 'MOVIE', 2), [], 0],
  [fileName(videoB, 'MOVIE', 3), [], 0],
].map(([file_name, annotators, total_annotations], index) => ({
  id: 401 + index, annotators, total_annotations, data: { file_name, source_id: index },
}));
const oldViewKey = 'so-view:19:33';
const sources = fixture({
  getTasks: () => sourceTasks,
  storage: [[oldViewKey, JSON.stringify({ fetchedAt: 0, tasks: [] })]],
});
const sourceTrigger = sources.query('.so-find-host button');
sourceTrigger.click();
await flush();
assert.deepEqual(sources.pages, [['33', 1]], 'the previous cache version is ignored');
assert.deepEqual(read(sources, viewKey).tasks.map(({ videoId, category }) => [videoId, category]), [
  [videoB, 'MOVIE'], [videoA, 'MOVIE'], [videoA, 'MOVIE'], [videoA, 'MOVIE'], [videoA, 'PODCAST'],
  ['third', 'TV_SERIES'], ['fourth', 'DAILY_LIFE_VLOGGER'], [null, 'Other'], [null, 'Other'],
  [videoB, 'MOVIE'], [videoB, 'MOVIE'],
]);
assert.deepEqual(read(sources, viewKey).tasks.map(task => task.total_annotations),
  sourceTasks.map(task => task.total_annotations));

const keydown = (app, key) => app.document.activeElement.dispatchEvent(
  new app.window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
);
const pickerButton = app => app.query('#so-find-source-button');
const tree = sources.query('[role="tree"]');
const sourceButton = pickerButton(sources);
const nameOf = item => item.querySelector('.so-find-source-name').textContent;
const marksOf = item => [...item.firstElementChild.querySelector('.so-find-source-marks').children]
  .map(mark => mark.getAttribute('aria-label') ?? mark.textContent);
const pickerMarks = app => [...pickerButton(app).querySelector('.so-find-source-marks').children]
  .map(mark => mark.getAttribute('aria-label') ?? mark.textContent);
const rootItems = () => [...tree.children];
const [all, , movie, other, podcast, series] = rootItems();
const movieVideos = () => [...movie.querySelector('[role="group"]').children];
const [movieVideo, secondVideo] = movieVideos();
const visibleNames = items => items.filter(item => !item.hidden).map(nameOf);
assert.equal(nameOf(sourceButton), 'All sources');
assert.equal(tree.hidden, true);
assert.deepEqual(visibleNames(rootItems()), [
  'All sources', 'Daily Life Vlogger (1)', 'Movie (6)', 'Other (2)', 'Podcast (1)', 'Tv Series (1)',
]);
assert.deepEqual(visibleNames(movieVideos()), [`${videoA} (3)`, `${videoB} (3)`]);
assert.deepEqual(marksOf(movie), ['2 review']);
assert.deepEqual(marksOf(podcast), ['complete']);
assert.deepEqual(marksOf(podcast.querySelector('[role="group"]').firstElementChild), ['complete']);
assert.equal(podcast.firstElementChild.dataset.soSourceMark, 'complete');
assert.deepEqual(pickerMarks(sources), ['1 done', '3 review']);
sourceButton.click();
assert.equal(sources.document.activeElement, all);
assert.equal(sourceButton.getAttribute('aria-expanded'), 'true');
keydown(sources, 'ArrowDown');
keydown(sources, 'ArrowDown');
assert.equal(sources.document.activeElement, movie);
keydown(sources, 'ArrowRight');
assert.equal(movie.getAttribute('aria-expanded'), 'true');
keydown(sources, 'ArrowRight');
assert.equal(sources.document.activeElement, movieVideo);
keydown(sources, 'ArrowDown');
assert.equal(sources.document.activeElement, secondVideo);
keydown(sources, 'ArrowUp');
assert.equal(sources.document.activeElement, movieVideo);
keydown(sources, 'ArrowLeft');
assert.equal(sources.document.activeElement, movie);
keydown(sources, 'ArrowLeft');
assert.equal(movie.getAttribute('aria-expanded'), 'false');
keydown(sources, 'Enter');
assert.equal(nameOf(sourceButton), 'Movie (6)');
assert.equal(movie.getAttribute('aria-selected'), 'true');
assert.equal(tree.hidden, true);
assert.equal(sources.document.activeElement, sourceButton);
assert.deepEqual(resultIds(sources), [401, 402, 403, 404, 410, 411]);
assertCounts(sources, 6, 0, 0, 0, 2);
sourceButton.click();
movie.querySelector('.so-find-source-chevron').click();
assert.equal(movie.getAttribute('aria-expanded'), 'true');
assert.equal(nameOf(sourceButton), 'Movie (6)');
keydown(sources, 'ArrowRight');
keydown(sources, 'Enter');
assert.equal(nameOf(sourceButton), `${videoA} (3)`);
assert.equal(movieVideo.getAttribute('aria-selected'), 'true');
assert.equal(tree.hidden, true);
assert.equal(sources.document.activeElement, sourceButton);
assert.deepEqual(resultIds(sources), [402, 403, 404]);
assert.deepEqual(pickerMarks(sources), ['1 review']);

sourceButton.click();
tree.scrollTop = 27;
sources.finish(401, true);
sources.finish(402, true);
sources.finish(403, false);
sources.finish(404, true);
await flush();
assertCounts(sources, 3, 1, 0, 1, 1);
assert.equal(stateOf(sources, 402), 'Review');
assert.equal(stateOf(sources, 403), 'Available');
assert.equal(stateOf(sources, 404), 'On hold');
assert.equal(sources.query('[role="status"]').textContent, 'Checking hold 4 / 11 · updated just now');
sources.advance(999);
assert.deepEqual(marksOf(movieVideo), ['1 review']);
assert.deepEqual(pickerMarks(sources), ['1 review']);
sources.advance(1000);
assert.deepEqual(marksOf(movieVideo), ['1 review', '1 on hold', '1 available']);
for (const bubble of movieVideo.firstElementChild.querySelectorAll('.so-find-bubble')) {
  assert.equal(bubble.title, bubble.getAttribute('aria-label'));
}
assert.deepEqual(pickerMarks(sources), marksOf(movieVideo));
assert.equal(movieVideos()[0], movieVideo);
assert.equal(sources.document.activeElement, movieVideo);
assert.equal(movie.getAttribute('aria-expanded'), 'true');
assert.equal(tree.hidden, false);
assert.equal(tree.scrollTop, 27);
keydown(sources, 'Escape');
assert.equal(tree.hidden, true);
assert.equal(sources.document.activeElement, sourceButton);
assert.ok(sources.query('[role="dialog"]'));

chip(sources, 'hold').click();
assert.deepEqual(resultIds(sources), [404]);
sourceButton.click();
assert.deepEqual(visibleNames(rootItems()), ['All sources', 'Movie (6)']);
assert.deepEqual(visibleNames(movieVideos()), [`${videoA} (3)`]);
tree.scrollTop = 29;
sources.finish(405, true);
sources.finish(406, undefined);
sources.finish(407, false);
sources.finish(408, true);
sources.finish(409, false);
sources.finish(410, true);
await flush();
sources.finish(411, true);
await flush();
assertCounts(sources, 3, 1, 0, 1, 1);
assert.equal(sources.query('[role="status"]').textContent, 'Checked 11 / 11 · 1 unavailable · updated just now');
assert.equal(read(sources, holdKey)[406], undefined);
sources.advance(1999);
assert.equal(secondVideo.hidden, true);
sources.advance(2000);
assert.deepEqual(visibleNames(movieVideos()), [`${videoB} (3)`, `${videoA} (3)`]);
assert.deepEqual(marksOf(secondVideo), ['on hold', '1 review']);
assert.equal(secondVideo.firstElementChild.dataset.soSourceMark, 'hold');
assert.deepEqual(marksOf(movie), ['2 review', '3 on hold', '1 available']);
assert.equal(sources.document.activeElement, movieVideo);
assert.equal(movie.getAttribute('aria-expanded'), 'true');
assert.equal(tree.scrollTop, 29);
keydown(sources, 'ArrowUp');
assert.equal(sources.document.activeElement, secondVideo);
keydown(sources, 'Enter');
assert.deepEqual(pickerMarks(sources), ['on hold', '1 review']);
assert.deepEqual(resultIds(sources), [410, 411]);

chip(sources, 'available').click();
assert.equal(secondVideo.getAttribute('aria-selected'), 'true');
assert.deepEqual(visibleNames(movieVideos()), [`${videoB} (3)`, `${videoA} (3)`]);
assert.equal(secondVideo.querySelector('.so-find-source-name').nextElementSibling.hidden, false);
assert.match(sourceButton.textContent, /\(no matches\)/);
assertCounts(sources, 3, 0, 0, 2, 1);
assert.deepEqual(resultIds(sources), []);
sourceButton.click();
movieVideo.firstElementChild.click();
chip(sources, 'done').click();
assert.deepEqual(visibleNames(rootItems()), ['All sources', 'Movie (6)', 'Podcast (1)']);
assert.deepEqual(visibleNames(movieVideos()), [`${videoA} (3)`]);
assert.equal(movieVideo.getAttribute('aria-selected'), 'true');
assert.deepEqual(resultIds(sources), []);
sourceButton.click();
movie.firstElementChild.lastElementChild.click();
assert.equal(movie.getAttribute('aria-selected'), 'true');
assert.match(sourceButton.textContent, /\(no matches\)/);
assertCounts(sources, 6, 1, 0, 3, 2);

chip(sources, 'all').click();
sourceButton.click();
all.firstElementChild.click();
assertCounts(sources, 11, 3, 1, 3, 3);
assert.equal(stateOf(sources, 405), 'Done');
assert.equal(stateOf(sources, 406), 'Checking');
assert.deepEqual(marksOf(series), []);
sources.advance(15999);
assert.equal(sources.holds.filter(id => id === 406).length, 1);
sources.advance(16000);
assert.equal(sources.holds.at(-1), 406);
sources.finish(406, false);
await flush();

assert.equal(stateOf(sources, 406), 'Available');
chip(sources, 'review').click();
sourceButton.click();
assert.deepEqual(visibleNames(rootItems()), ['All sources', 'Movie (6)', 'Other (2)']);
other.firstElementChild.click();
assertCounts(sources, 2, 1, 0, 0, 1);
assert.deepEqual(resultIds(sources), [408]);
sourceButton.click();
all.firstElementChild.click();
assertCounts(sources, 11, 4, 1, 3, 3);
chip(sources, 'hold').click();
sourceButton.click();
movieVideo.firstElementChild.click();
sourceTrigger.click();
sourceTrigger.click();
assert.equal(nameOf(pickerButton(sources)), `${videoA} (3)`);
assert.equal(activeChip(sources), 'hold');

const savedSources = Object.entries(sources.window.localStorage);
const reopened = fixture({ getTasks: () => [sourceTasks[1]], storage: savedSources, now: 16000 });
reopened.query('.so-find-host button').click();
assert.deepEqual(reopened.pages, []);
assert.equal(nameOf(pickerButton(reopened)), `${videoA} (3)`);
assert.deepEqual(pickerMarks(reopened), ['1 review', '1 on hold', '1 available']);
assert.equal(activeChip(reopened), 'hold');
assert.deepEqual(resultIds(reopened), [404]);
for (const path of ['/cinnamon/projects/19/data?tab=34', '/cinnamon/projects/20/data?tab=33']) {
  reopened.route(path);
  reopened.query('.so-find-host button').click();
  await flush();
  assert.equal(nameOf(pickerButton(reopened)), 'All sources');
  assert.equal(activeChip(reopened), 'all');
}
reopened.route(list);
reopened.query('.so-find-host button').click();
assert.equal(nameOf(pickerButton(reopened)), `${videoA} (3)`);
assert.equal(activeChip(reopened), 'hold');

const link = reopened.query('#so-find-results a');
const calls = [];
reopened.window.DM = { setTask({ taskID }) {
  assert.equal(this, reopened.window.DM);
  calls.push(taskID);
} };
function clickLink(app, anchor, options = {}) {
  const event = new app.window.MouseEvent('click', { bubbles: true, cancelable: true, ...options });
  let intercepted;
  // Observe the feature's handling, then suppress jsdom's native navigation.
  anchor.addEventListener('click', event => {
    intercepted = event.defaultPrevented;
    event.preventDefault();
  }, { once: true });
  anchor.dispatchEvent(event);
  return intercepted;
}
for (const options of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
  assert.equal(clickLink(reopened, link, options), false);
}
assert.deepEqual(calls, []);
assert.ok(reopened.query('[role="dialog"]'));
const openTask = reopened.window.DM.setTask;
reopened.window.DM.setTask = () => { throw new Error('Task failed to open'); };
assert.equal(clickLink(reopened, link), true);
assert.ok(reopened.query('[role="dialog"]'));
reopened.window.DM.setTask = openTask;
assert.equal(clickLink(reopened, link), true);
assert.deepEqual(calls, [404]);
assert.equal(reopened.query('[role="dialog"]'), null);

const navigations = [];
const fallback = fixture({ storage: savedSources, assign: href => navigations.push(href) });
fallback.query('.so-find-host button').click();
const fallbackLink = fallback.query('#so-find-results a');
assert.equal(clickLink(fallback, fallbackLink), true);
assert.deepEqual(navigations, [fallbackLink.href]);
assert.equal(fallback.query('[role="dialog"]'), null);
await fallback.close();

await reopened.close();
await sources.close();

await empty.close();
await memoryOnly.close();
await batching.close();
await cooling.close();
await deep.close();
await refreshing.close();
await changedView.close();
await fresh.close();
await app.close();
console.log('List and sidebar row marks, task states, state chips, source marks, persistent caches, both refresh modes, cooldown, task navigation, and batched hold writes passed');
