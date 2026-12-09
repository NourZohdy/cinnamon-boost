import assert from 'node:assert/strict';
import analyze from '../src/report/analyze.js';
const result = (id, from_name, value, type = 'choices') => ({ id, from_name, value, type });
const task = { id: 10, project: 2, drafts: [{ result: [] }], annotations: [
  { id: 1, completed_by: { id: 7, first_name: 'Ada', last_name: 'Lovelace' }, result: [
    result('a', 'label', { start: 0, end: 90 }, 'labels'),
    result('a', 'segment_transcription', { text: ['hello', 'world'] }, 'textarea'),
    result('a', 'segment_micro_dialect', { choices: ['East', 'West'] }),
    result('b', 'label', { start: 0, end: 60 }, 'labels'),
    result('b', 'segment_skip_toggle', { choices: ['Yes'] }),
    result('x', 'video_skip_toggle', { choices: [] }),
  ] },
  { id: 2, completed_by: 8, result: [result('x', 'video_skip_toggle', { choices: ['Yes'] }), result('c', 'label', { start: 0, end: 120 }, 'labels')] },
  { id: 3, completed_by: 9, was_cancelled: true, result: [] },
] };
const rows = analyze.flatten(task);
assert.equal(rows.length, 2);
assert.equal(rows[0].userId, 7); assert.equal(rows[0].userName, 'Ada Lovelace');
assert.equal(rows[1].userId, 8); assert.equal(rows[1].userName, 'User 8');
assert.equal(rows[0].segments.length, 2);
assert.equal(rows[0].segments[0].transcription, 'hello / world');
assert.equal(rows[0].segments[0].micro_dialect, 'East; West');
assert.equal(rows[0].videoSkipped, false); assert.equal(rows[1].videoSkipped, true);
const memberRows = analyze.members([...rows, { ...rows[0], annotationId: 4, segments: [] }]);
assert.deepEqual(memberRows.map(({ userId, minutes, tasks, segments }) => ({ userId, minutes, tasks, segments })), [
  { userId: 7, minutes: 1.5, tasks: 1, segments: 1 }, { userId: 8, minutes: 0, tasks: 1, segments: 0 },
]);
console.log('report analysis tests passed');
