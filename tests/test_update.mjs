import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';
import update from '../src/shared/update.js';
import { disableDevReload } from '../scripts/package.mjs';
import { fakeLS } from './test-support/fake-ls.mjs';

const { UPDATE_KEY, isNewer, releaseUrl } = update;
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const current = manifest.version;
const extensionRoot = 'chrome-extension://abcdefghijklmnopqrstuvwxyzabcdef/';
const latest = `${current}.1`;
const releases = 'https://github.com/NourZohdy/cinnamon-boost/releases/';
const tagged = releases + 'tag/v' + latest;
const fallback = releases + 'latest';
const foreignRelease = 'https://example.org/releases/tag/v' + latest;
const hostile = 'https://github.com.evil.invalid/NourZohdy/cinnamon-boost/releases/latest';
const available = { latest, newer: true, url: tagged };
const hour = 60 * 60 * 1000;

assert.match(manifest.name, /^Cinnamon Boost( \(Turbo\))?$/);   // the personal Turbo build is named 'Cinnamon Boost (Turbo)'
assert.equal(manifest.homepage_url, 'https://github.com/NourZohdy/cinnamon-boost');
assert.equal(UPDATE_KEY, 'cinnamonBoost.update');
assert.equal(manifest.author, 'Nour Tammous');
assert.equal(manifest.action.default_title, 'Cinnamon Boost: settings');
assert.equal(isNewer('0.32.0', '0.31.1'), true);
assert.equal(isNewer('0.31.10', '0.31.9'), true);
assert.equal(isNewer('0.31.9', '0.31.10'), false);
assert.equal(isNewer('0.32.0', '0.32.0'), false);
assert.equal(isNewer('0.32', '0.32.0.0'), false);
assert.equal(isNewer('0.32.0.1', '0.32'), true);
assert.equal(isNewer('9007199254740993', '9007199254740992'), true);
for (const invalid of ['garbage', '1.2.3-rc', '1..2', '1.2.3.4.5', 999, null]) {
  assert.equal(isNewer(invalid, current), false);
  assert.equal(isNewer(latest, invalid), false);
}
assert.equal(releaseUrl(tagged), tagged);
for (const invalid of [hostile, foreignRelease, 'javascript:alert(1)', releases + '%2e%2e/issues', releases.replace('https:', 'http:'), null]) {
  assert.equal(releaseUrl(invalid), fallback);
}

function fakeWorker({ dev = false, stored } = {}) {
  const listeners = [];
  const badge = [], fetches = [], colors = [], timeouts = [];
  let now = 0, reloads = 0, installed, startup;
  let reply = { tag_name: 'v' + latest, html_url: tagged };
  const source = read(manifest.background.service_worker);
  const workerUrl = new URL(manifest.background.service_worker, extensionRoot);
  const context = vm.createContext({
    importScripts(file) {
      const url = new URL(file, workerUrl);
      assert.equal(url.href, new URL('src/shared/update.js', extensionRoot).href);
      vm.runInContext(read(url.pathname.slice(1)), context);
    },
    URL,
    Date: { now: () => now },
    AbortSignal: { timeout: ms => timeouts.push(ms) },
    async fetch(url, options) {
      fetches.push({ url, accept: options.headers.Accept });
      if (!reply) return { ok: false, status: 404 };
      return { ok: true, json: async () => reply };
    },
    chrome: {
      runtime: {
        onInstalled: { addListener: fn => installed = fn },
        onStartup: { addListener: fn => startup = fn },
        onMessage: { addListener: fn => listeners.push(fn) },
        getManifest: () => ({ version: current }),
        reload: () => reloads++,
      },
      storage: { local: {
        get: async key => ({ [key]: stored }),
        set: async data => { stored = structuredClone(data[UPDATE_KEY]); },
      } },
      action: {
        async setBadgeText({ text }) { badge.push(text); },
        async setBadgeBackgroundColor({ color }) { colors.push(color); },
      },
    },
  });
  vm.runInContext(dev ? source : disableDevReload(source), context);
  return {
    badge, colors, fetches, timeouts, installed, startup,
    advance(ms) { now += ms; },
    reply(value) { reply = value; },
    get reloads() { return reloads; },
    send(msg) {
      for (const fn of listeners) fn(msg);
    },
    check(force) {
      return new Promise(resolve => {
        assert.equal(listeners[0]({ type: 'so-check-update', force }, {}, record => resolve(structuredClone(record))), true);
      });
    },
  };
}

const worker = fakeWorker();
await setImmediate();
assert.deepEqual(worker.badge, ['']);
worker.installed();
assert.deepEqual(await worker.check(), { ...available, checkedAt: 0 });
assert.deepEqual(worker.fetches, [{
  url: 'https://api.github.com/repos/NourZohdy/cinnamon-boost/releases/latest', accept: 'application/vnd.github+json',
}]);
assert.deepEqual(worker.timeouts, [15000]);
assert.equal(worker.badge.at(-1), 'NEW');
assert.match(worker.colors.at(-1), /^#[0-9a-f]{6}$/i);
worker.advance(6 * hour - 1);
worker.startup();
await worker.check();
assert.equal(worker.fetches.length, 1);
worker.advance(1);
worker.reply(null);
assert.deepEqual(await worker.check(), { ...available, checkedAt: 6 * hour, failed: true });
assert.equal(worker.badge.at(-1), 'NEW');
worker.advance(hour - 1);
assert.equal((await worker.check()).checkedAt, 6 * hour);
assert.equal(worker.fetches.length, 2);
worker.advance(1);
worker.reply({ tag_name: 'v' + current, html_url: hostile });
assert.deepEqual(await worker.check(), { checkedAt: 7 * hour, latest: current, newer: false, url: fallback });
assert.equal(worker.badge.at(-1), '');
worker.reply({ tag_name: 'garbage', html_url: null });
assert.equal((await worker.check(true)).newer, false);
assert.equal(worker.fetches.length, 4);
worker.send('so-dev-reload');
assert.equal(worker.reloads, 0);

const restarted = fakeWorker({ dev: true, stored: { ...available, checkedAt: 0 } });
await setImmediate();
assert.deepEqual(restarted.badge, ['NEW']);
assert.deepEqual(restarted.fetches, []);
restarted.send('so-dev-reload');
assert.equal(restarted.reloads, 1);
const offline = fakeWorker();
offline.reply(null);
offline.startup();
assert.deepEqual(await offline.check(), { checkedAt: 0, failed: true });
assert.equal(offline.fetches.length, 1);

for (const [layout, pagerEnabled] of [['compact', true], ['compact', false], ['original', true]]) {
  const mirrored = { ...available, current };
  const ls = fakeLS({ layout, settings: { pager: pagerEnabled }, onEarly: w => w.localStorage.setItem(UPDATE_KEY, JSON.stringify(mirrored)) });
  const pager = ls.d.querySelector('.so-pager');
  const bar = ls.d.querySelector('.so-bar');
  assert.equal(!!pager, layout === 'compact' && pagerEnabled);
  const button = ls.d.querySelector('.so-update');
  assert.equal(button.parentElement, pager ?? bar);
  assert.ok(bar.closest(layout === 'compact' ? '.lsf-audio-tag' : '.lsf-video-segmentation'));
  assert.equal(button.textContent, 'Update ' + latest);
  assert.equal(button.title, 'A new version of Cinnamon Boost is available. Click to see how to update.');
  assert.equal(button.hidden, false);
  if (pager) {
    const row = pager.querySelector('.so-pager-row');
    button.focus();
    ls.w.Htx.task.id = 3;
    ls.advance(500);
    assert.equal(row.isConnected, false);
    assert.equal(pager.querySelector('.so-update'), button);
    assert.equal(ls.d.activeElement, button);
    const layoutButton = ls.d.querySelector('.so-lbar button[aria-label="Layout"]');
    layoutButton.click();
    assert.equal(pager.isConnected, false);
    assert.equal(button.parentElement, bar);
    layoutButton.click();
    assert.equal(pager.isConnected, true);
    assert.equal(button.parentElement, pager);
  }
  const opened = [];
  ls.w.open = (...args) => opened.push(args);
  button.click();
  ls.w.localStorage.setItem(UPDATE_KEY, JSON.stringify({ ...mirrored, url: hostile }));
  button.click();
  assert.deepEqual(opened, [[tagged, '_blank', 'noopener'], [fallback, '_blank', 'noopener']]);
  for (const data of [{ ...mirrored, latest: current }, { ...mirrored, latest: 'garbage' }, { ...mirrored, newer: false }, null]) {
    ls.w.localStorage.setItem(UPDATE_KEY, JSON.stringify(data));
    button.click();
    ls.advance(1000);
    assert.equal(button.hidden, true);
  }
  assert.equal(opened.length, 2);
  ls.w.localStorage.setItem(UPDATE_KEY, JSON.stringify(mirrored));
  ls.advance(1000);
  assert.equal(button.hidden, false);
  ls.dom.window.close();
}

const popupUrl = new URL('../' + manifest.action.default_popup, import.meta.url);
const { window: popup } = new JSDOM(readFileSync(popupUrl, 'utf8'), {
  runScripts: 'outside-only',
  url: popupUrl.href,
});
let next, onChanged, popupReloads = 0;
popup.chrome = {
  runtime: {
    getManifest: () => ({ version: current }),
    reload: () => popupReloads++,
    async sendMessage(msg) {
      assert.deepEqual(structuredClone(msg), { type: 'so-check-update', force: true });
      return next;
    },
  },
  storage: {
    local: { get: async () => ({ [UPDATE_KEY]: available, 'cinnamonBoost.settings': {} }) },
    onChanged: { addListener: fn => onChanged = fn },
  },
};
for (const script of popup.document.querySelectorAll('script[src]')) {
  popup.eval(readFileSync(new URL(script.src), 'utf8'));
}
await setImmediate();
const byId = id => popup.document.getElementById(id);
assert.equal(popup.document.title, 'Cinnamon Boost settings');
assert.equal(popup.document.querySelector('header strong').textContent.trim(), 'Cinnamon Boost');
assert.equal(byId('version').textContent, `v${current}`);
const about = popup.document.querySelector('footer details');
const summary = about.firstElementChild;
assert.equal(summary.localName, 'summary');
assert.equal(summary.textContent, `v${current} · About`);
assert.equal(about.open, false);
summary.click();
assert.equal(about.open, true);
const panel = about.querySelector('.about-panel');
assert.equal(panel.querySelector('strong').textContent.trim(), `Cinnamon Boost v${current}`);
const logo = panel.querySelector('img');
assert.equal(logo.src, new URL('../icons/logo.svg', import.meta.url).href);
assert.equal(logo.width, 24);
assert.equal(logo.height, 24);
assert.equal(panel.querySelector('p').textContent, 'Made by Nour Tammous');
const repoLink = panel.querySelector('a');
assert.equal(repoLink.textContent, 'github.com/NourZohdy/cinnamon-boost');
assert.equal(repoLink.href, 'https://github.com/NourZohdy/cinnamon-boost');
assert.equal(repoLink.target, '_blank');
assert.equal(repoLink.rel, 'noopener');
summary.click();
assert.equal(about.open, false);
assert.equal(byId('check-update').textContent, 'Check for updates');
assert.equal(byId('update-banner').hidden, false);
assert.match(byId('update-banner').querySelector('li').textContent, /your cinnamon-boost folder/);
assert.equal(byId('update-version').textContent, `Version ${latest} is available (you have ${current}).`);
assert.equal(byId('release-link').href, tagged);
assert.equal(byId('release-link').rel, 'noopener');
byId('reload-extension').click();
assert.equal(popupReloads, 1);
assert.equal(byId('update-result').getAttribute('role'), 'status');
for (const [record, status, hidden] of [
  [{ newer: false }, 'Up to date', true],
  [{ failed: true }, 'Could not check', true],
  [{ ...available, failed: true }, 'Could not check', false],
  [{ ...available, url: hostile }, '', false],
]) {
  next = record;
  await byId('check-update').onclick();
  assert.equal(byId('update-result').textContent, status);
  assert.equal(byId('update-banner').hidden, hidden);
}
assert.equal(byId('release-link').href, fallback);
onChanged({ [UPDATE_KEY]: { newValue: { ...available, url: foreignRelease } } }, 'local');
assert.equal(byId('update-banner').hidden, false);
assert.equal(byId('release-link').href, fallback);
onChanged({ [UPDATE_KEY]: { newValue: { ...available, latest: current } } }, 'local');
assert.equal(byId('update-banner').hidden, true);
popup.close();
console.log('update version, worker, toolbar and popup tests passed');
