(() => {
  function flatten(task) {
    return (task.annotations || []).filter(a => !a.was_cancelled).map(a => {
      const user = a.completed_by ?? {};
      const userId = typeof user === 'object' ? user.id : user;
      const userName = (typeof user === 'object' && ([user.first_name, user.last_name].filter(Boolean).join(' ') || user.email || user.username)) || a.created_username || `User ${userId}`;
      const grouped = new Map(), top = {};
      for (const r of a.result || []) {
        const value = r.value || {};
        if (r.type === 'labels' || (r.from_name || '').startsWith('segment_')) {
          if (!r.id) continue;
          if (!grouped.has(r.id)) grouped.set(r.id, { id: r.id, start: null, end: null, transcription: '', gender: '', country: '', micro_dialect: '', has_code_switch: '', skipped: false });
          const segment = grouped.get(r.id);
          if (r.type === 'labels') { segment.start = value.start ?? null; segment.end = value.end ?? null; }
          else {
            const field = r.from_name.slice(8);
            const val = value.choices ? value.choices.join('; ') : value.text ? value.text.join(' / ') : '';
            if (field === 'skip_toggle') segment.skipped = Boolean(val);
            else if (Object.hasOwn(segment, field)) segment[field] = val;
          }
        } else if (r.from_name) top[r.from_name] = value.choices ? value.choices.join('; ') : value.text ? value.text.join(' / ') : '';
      }
      return { taskId: task.id, project: task.project, annotationId: a.id, userId, userName, createdAt: a.created_at, updatedAt: a.updated_at, leadTime: a.lead_time, videoSkipped: Boolean(top.video_skip_toggle), skipReason: top.skip_reason || '', segments: [...grouped.values()] };
    });
  }
  function members(records) {
    const users = new Map();
    for (const record of records) {
      if (!users.has(record.userId)) users.set(record.userId, { userId: record.userId, name: record.userName, minutes: 0, tasks: new Set(), segments: 0 });
      const row = users.get(record.userId);
      row.tasks.add(`${record.project}:${record.taskId}`);
      if (record.videoSkipped) continue;
      for (const s of record.segments) {
        if (s.skipped) continue;
        row.segments++;
        if (s.start != null && s.end != null && Number.isFinite(Number(s.start)) && Number.isFinite(Number(s.end))) row.minutes += (Number(s.end) - Number(s.start)) / 60;
      }
    }
    return [...users.values()].map(row => ({ ...row, tasks: row.tasks.size })).sort((a, b) => b.minutes - a.minutes);
  }
  const api = { flatten, members };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { globalThis.CinnamonBoost = globalThis.CinnamonBoost || {}; globalThis.CinnamonBoost.reportAnalyze = api; }
})();
