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
  const DEFAULT_RULES = { minSec: 1.5, maxSec: 30, minWords: 3 };
  function quality(records, rules = DEFAULT_RULES) {
    const members = {}, flags = [];
    for (const record of records) {
      const key = String(record.userId);
      if (!Object.hasOwn(members, key)) members[key] = { segments: 0, clean: 0, cleanPct: null, counts: { blank: 0, short: 0, long: 0, words: 0, labels: 0, empty: 0 } };
      const row = members[key];
      if (record.videoSkipped) continue;
      const add = (segment, problem, detail) => {
        row.counts[problem]++;
        flags.push({ taskId: record.taskId, project: record.project, annotationId: record.annotationId, userId: record.userId, userName: record.userName, segmentId: segment?.id ?? null, start: segment?.start ?? null, end: segment?.end ?? null, problem, detail });
      };
      if (!record.segments.length) { add(null, 'empty', 'no segments, not skipped'); continue; }
      for (const segment of record.segments) {
        if (segment.skipped) continue;
        row.segments++;
        let problems = 0;
        const flag = (problem, detail) => { problems++; add(segment, problem, detail); };
        const text = String(segment.transcription ?? '').trim();
        if (!text) flag('blank', 'no text');
        const duration = segment.start != null && segment.end != null ? Number(segment.end) - Number(segment.start) : NaN;
        if (Number.isFinite(duration) && duration < rules.minSec) flag('short', duration.toFixed(2) + ' s');
        if (Number.isFinite(duration) && duration > rules.maxSec) flag('long', duration.toFixed(2) + ' s');
        if (text && text.split(/\s+/).length < rules.minWords) flag('words', text);
        const missing = ['gender', 'country', 'micro_dialect', 'has_code_switch'].filter(name => !String(segment[name] ?? '').trim());
        if (missing.length) flag('labels', missing.join(', '));
        if (!problems) row.clean++;
      }
    }
    for (const row of Object.values(members)) row.cleanPct = row.segments ? 100 * row.clean / row.segments : null;
    return { members, flags };
  }
  const DEFAULT_SETTINGS = { teamName: '', rules: DEFAULT_RULES, week: { day: 3, time: '10:00', timeZone: 'America/Vancouver' }, personWeekMin: 60, teamWeekMin: null, dialectTargets: {} };
  function zonedParts(date, zone) {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    return Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, Number(p.value)]));
  }
  function inZone(year, month, day, hour, minute, zone) {
    const desired = Date.UTC(year, month - 1, day, hour, minute); let guess = desired;
    for (let i = 0; i < 5; i++) {
      const p = zonedParts(new Date(guess), zone);
      const diff = desired - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
      if (!diff) break; guess += diff;
    }
    return new Date(guess);
  }
  function weekStart(now, week) {
    const p = zonedParts(now, week.timeZone), [hour, minute] = week.time.split(':').map(Number);
    const civil = new Date(Date.UTC(p.year, p.month - 1, p.day));
    civil.setUTCDate(civil.getUTCDate() - (civil.getUTCDay() - week.day + 7) % 7);
    let candidate = inZone(civil.getUTCFullYear(), civil.getUTCMonth() + 1, civil.getUTCDate(), hour, minute, week.timeZone);
    if (candidate > now) { civil.setUTCDate(civil.getUTCDate() - 7); candidate = inZone(civil.getUTCFullYear(), civil.getUTCMonth() + 1, civil.getUTCDate(), hour, minute, week.timeZone); }
    return candidate;
  }
  function nextWeekStart(now, week) {
    const p = zonedParts(weekStart(now, week), week.timeZone), civil = new Date(Date.UTC(p.year, p.month - 1, p.day + 7));
    const [hour, minute] = week.time.split(':').map(Number);
    return inZone(civil.getUTCFullYear(), civil.getUTCMonth() + 1, civil.getUTCDate(), hour, minute, week.timeZone);
  }
  function minutes(record) {
    if (record.videoSkipped) return 0;
    return record.segments.reduce((sum, segment) => segment.skipped || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end)) ? sum : sum + (Number(segment.end) - Number(segment.start)) / 60, 0);
  }
  function activity(records, now, settings = DEFAULT_SETTINGS) {
    const start = weekStart(now, settings.week), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()), rows = {};
    for (const record of records) {
      const id = String(record.userId); if (!Object.hasOwn(rows, id)) rows[id] = { today: 0, week: 0 };
      const date = new Date(record.createdAt), amount = minutes(record);
      if (date >= midnight && date <= now) rows[id].today += amount;
      if (date >= start && date <= now) rows[id].week += amount;
    }
    return { members: rows, minutes: Object.values(rows).reduce((sum, row) => sum + row.week, 0), target: settings.teamWeekMin ?? Object.keys(rows).length * settings.personWeekMin, start, next: nextWeekStart(now, settings.week) };
  }
  function dialects(records, targets = {}) {
    const latest = new Map(), totals = new Map();
    for (const r of records) { const key = String(r.project) + ':' + String(r.taskId), old = latest.get(key); if (!old || (Date.parse(r.updatedAt) || 0) > (Date.parse(old.updatedAt) || 0)) latest.set(key, r); }
    for (const record of latest.values()) {
      if (record.videoSkipped) continue;
      for (const segment of record.segments) {
        if (segment.skipped || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end))) continue;
        const name = String(segment.micro_dialect || '').trim() || 'Unknown';
        totals.set(name, (totals.get(name) || 0) + (Number(segment.end) - Number(segment.start)) / 60);
      }
    }
    return [...totals].map(([name, value]) => ({ name, minutes: value, target: name === 'Unknown' ? 0 : (targets[name] ?? 180) })).sort((a, b) => b.minutes - a.minutes);
  }
  function daily(records, now) {
    const days = [], map = new Map();
    for (let i = 13; i >= 0; i--) {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i), key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
      const row = { date: key, members: {}, total: 0 }; days.push(row); map.set(key, row);
    }
    for (const record of records) {
      const date = new Date(record.createdAt); if (Number.isNaN(date.getTime()) || date > now) continue;
      const key = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-'), row = map.get(key);
      if (row) { const amount = minutes(record), id = String(record.userId); row.members[id] = (row.members[id] || 0) + amount; row.total += amount; }
    }
    return days;
  }
  function relativeTime(timestamp, now = Date.now()) {
    const elapsed = Math.max(0, now - Number(timestamp));
    if (elapsed < 60000) return 'just now';
    if (elapsed < 3600000) return Math.floor(elapsed / 60000) + ' min ago';
    if (elapsed < 86400000) return Math.floor(elapsed / 3600000) + ' h ago';
    if (elapsed < 172800000) return 'yesterday';
    return Math.floor(elapsed / 86400000) + ' d ago';
  }
  function initials(name) {
    const text = String(name || '').trim().split('@')[0];
    const words = text.split(/[\s._-]+/u).filter(Boolean);
    return (words.length > 1 ? words[0][0] + words[words.length - 1][0] : Array.from(words[0] || '').slice(0, 2).join('')).toLocaleUpperCase();
  }
  const palette = ['#8a3518', '#235b75', '#49641b', '#7c265c', '#765013', '#55427f', '#17645b', '#803d36'];
  // ids = every member id in the report: colours are handed out in id order, so up to 8 members never share one (LIVE: hashing gave 2 pairs of 6 the same colour).
  function memberColor(id, ids) {
    const order = ids ? [...new Set(ids.map(String))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })) : [];
    if (order.includes(String(id))) return palette[order.indexOf(String(id)) % palette.length];
    let hash = 0;
    for (const char of String(id)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return palette[hash % palette.length];
  }
  const api = { flatten, members, quality, DEFAULT_RULES, DEFAULT_SETTINGS, weekStart, nextWeekStart, activity, dialects, daily, relativeTime, initials, memberColor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { globalThis.CinnamonBoost = globalThis.CinnamonBoost || {}; globalThis.CinnamonBoost.reportAnalyze = api; }
})();
