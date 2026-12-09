import assert from 'node:assert/strict';
import analyze from '../src/report/analyze.js';
const week = { day: 3, time: '10:00', timeZone: 'America/Vancouver' };
const eq = (actual, iso) => assert.equal(actual.toISOString(), iso);
const civilHour = date => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Vancouver', hour: '2-digit', hourCycle: 'h23' }).format(date));
function vancouver10(day) { const d = new Date(day + 'T17:00:00Z'); if (civilHour(d) !== 10) d.setUTCHours(18); return d; }
const current = vancouver10('2026-12-09'), previous = vancouver10('2026-12-02');
eq(analyze.weekStart(new Date(current.getTime() - 86400000 - 60000), week), previous.toISOString());
eq(analyze.weekStart(current, week), current.toISOString());
for (const [now, start, next] of [['2027-03-15T12:00:00Z','2027-03-10','2027-03-17'],['2026-11-02T12:00:00Z','2026-10-28','2026-11-04']]) { eq(analyze.weekStart(new Date(now), week), vancouver10(start).toISOString()); eq(analyze.nextWeekStart(new Date(now), week), vancouver10(next).toISOString()); }
const dstWeek = { ...week, timeZone: 'America/Los_Angeles' };
eq(analyze.weekStart(new Date('2027-03-15T12:00:00Z'), dstWeek), '2027-03-10T18:00:00.000Z');
eq(analyze.nextWeekStart(new Date('2027-03-15T12:00:00Z'), dstWeek), '2027-03-17T17:00:00.000Z');
eq(analyze.weekStart(new Date('2026-11-02T12:00:00Z'), dstWeek), '2026-10-28T17:00:00.000Z');
eq(analyze.nextWeekStart(new Date('2026-11-02T12:00:00Z'), dstWeek), '2026-11-04T18:00:00.000Z');
eq(analyze.weekStart(new Date('2026-12-09T12:00:00Z'), { day: 0, time: '00:00', timeZone: 'UTC' }), '2026-12-06T00:00:00.000Z');
process.env.TZ = 'UTC';
const segment = (dialect, end = 60) => ({ start: 0, end, micro_dialect: dialect });
const records = [
 { taskId: 1, project: 2, userId: 1, userName: 'A', createdAt: '2026-12-09T23:59:00Z', updatedAt: '2026-12-09T23:59:00Z', segments: [segment('Old')] },
 { taskId: 1, project: 2, userId: 2, userName: 'B', createdAt: '2026-12-10T00:00:00Z', updatedAt: '2026-12-10T00:00:00Z', segments: [segment('New', 120), segment('', 60)] },
];
const now = new Date('2026-12-10T12:00:00Z');
const activity = analyze.activity(records, now, { week, personWeekMin: 60, teamWeekMin: null });
assert.equal(activity.members[1].today, 0); assert.equal(activity.members[2].today, 3); assert.equal(activity.target, 120); assert.equal(activity.minutes, 4);
const dialects = analyze.dialects(records, { New: 180 });
assert.equal(dialects.find(d => d.name === 'New').minutes, 2); assert.equal(dialects.find(d => d.name === 'Unknown').minutes, 1); assert.ok(!dialects.some(d => d.name === 'Old'));
const daily = analyze.daily(records, now); assert.equal(daily.length, 14); assert.equal(daily[0].total, 0); assert.equal(daily.at(-1).total, 3); assert.equal(daily.at(-2).total, 1);
console.log('report week tests passed');
