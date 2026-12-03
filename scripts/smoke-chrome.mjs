/* global fetch */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

function findChrome() {
  if (process.env.CHROME_BIN && existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const candidates = process.platform === 'win32'
    ? [
        join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
        join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
        join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
      ]
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
      : ['google-chrome', 'chromium', 'chromium-browser', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  for (const c of candidates) {
    if (c && (!c.includes('/') && !c.includes('\\') || existsSync(c))) return c;
  }
  return null;
}

const extDir = resolve(process.argv[2] || 'dist/unpacked');
if (!existsSync(join(extDir, 'manifest.json'))) {
  console.error('Missing manifest.json in:', extDir);
  process.exit(1);
}

const chromeBin = findChrome();
if (!chromeBin) {
  console.error('Chrome binary not found');
  process.exit(1);
}

const userDir = mkdtempSync(join(tmpdir(), 'cb-chrome-'));
const port = 19222 + Math.floor(Math.random() * 1000);
const args = [
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--no-sandbox',
  `--user-data-dir=${userDir}`,
  `--remote-debugging-port=${port}`,
  `--disable-extensions-except=${extDir}`,
  `--load-extension=${extDir}`,
  'about:blank',
];

const proc = spawn(chromeBin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let found = null;
try {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && !found) {
    await new Promise(r => setTimeout(r, 400));
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (!res.ok) continue;
      const targets = await res.json();
      found = targets.find(t =>
        t.type === 'service_worker' &&
        typeof t.url === 'string' &&
        t.url.startsWith('chrome-extension://') &&
        t.url.endsWith('/src/background.js')
      );
    } catch (_) {
      // Chrome DevTools endpoint still starting up
    }
  }
  if (!found) {
    console.error('Extension service worker did not become active within 15s');
    process.exitCode = 1;
  } else {
    console.log('Chrome loaded extension service worker:', found.url);
  }
} finally {
  try { proc.kill(); } catch (_) {}
  await new Promise(r => setTimeout(r, 300));
  try { rmSync(userDir, { recursive: true, force: true }); } catch (_) {}
}
