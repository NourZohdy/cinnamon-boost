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

const ids = [3, 11, 7, 25, 9, 40];
assert.equal(new Set(ids.map(id => analyze.memberColor(id, ids))).size, ids.length);
assert.equal(analyze.memberColor(7, ids), analyze.memberColor('7', [...ids].reverse()));
