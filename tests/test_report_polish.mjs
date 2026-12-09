import assert from 'node:assert/strict';
import analyze from '../src/report/analyze.js';
const now = Date.UTC(2026, 11, 10, 12, 0);
assert.equal(analyze.relativeTime(now - 59000, now), 'just now');
assert.equal(analyze.relativeTime(now - 5 * 60000, now), '5 min ago');
assert.equal(analyze.relativeTime(now - 2 * 3600000, now), '2 h ago');
assert.equal(analyze.relativeTime(now - 26 * 3600000, now), 'yesterday');
assert.equal(analyze.initials('Ada Lovelace'), 'AL');
assert.equal(analyze.initials('ada.lovelace@example.org'), 'AL');
assert.equal(analyze.initials('sara@example.org'), 'SA');
assert.equal(analyze.memberColor(7), analyze.memberColor('7'));
assert.ok(/^#[0-9a-f]{6}$/i.test(analyze.memberColor(7)));
console.log('report polish tests passed');

assert.equal(new Set(Array.from({length: 12}, (_, i) => analyze.memberColor(i + 1))).size, 12);
assert.equal(analyze.memberColor(7, [1, 7]), analyze.memberColor(7, [2, 7]));
