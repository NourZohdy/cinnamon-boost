// Extension reloaded while the report tab is open: Refresh must say "reload this page", not start reading.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/report/report.js', import.meta.url), 'utf8');
assert.match(src, /function extensionGone\(error\)/);
assert.match(src, /context invalidated/i);
assert.match(src, /if \(extensionGone\(\)\) \{ showExtensionGone\(\); return; \}/);
assert.match(src, /catch \(error\) \{ if \(extensionGone\(error\)\) \{ showExtensionGone\(\); return; \} \}/);
assert.match(src, /Reload this page to continue/);
console.log('report context tests passed');
