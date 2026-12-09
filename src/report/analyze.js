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
          if (!grouped.has(r.id)) grouped.set(r.id, { id: r.id, start: null, end: null, transcription: '', gender: '', country: '', micro_dialect: '', has_code_switch: '', code_switch_language: '', code_switch_language_other: '', skipped: false });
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
      const segments = [...grouped.values()].map(segment => ({ ...segment, skipKind: skipKind(segment), skipped: !!skipKind(segment) }));
      return { taskId: task.id, project: task.project, annotationId: a.id, userId, userName, createdAt: a.created_at, updatedAt: a.updated_at, leadTime: a.lead_time, videoSkipped: Boolean(top.video_skip_toggle), skipReason: top.skip_reason || '', segments };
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
        if (skipKind(s)) continue;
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
        if (skipKind(segment)) continue;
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
    return record.segments.reduce((sum, segment) => skipKind(segment) || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end)) ? sum : sum + (Number(segment.end) - Number(segment.start)) / 60, 0);
  }
  function activity(records, now, settings = DEFAULT_SETTINGS) {
    const start = weekStart(now, settings.week), midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()), rows = {};
    for (const record of records) {
      const id = String(record.userId); if (!Object.hasOwn(rows, id)) rows[id] = { today: 0, last24: 0, week: 0 };
      const date = new Date(record.createdAt), amount = minutes(record);
      if (date >= midnight && date <= now) rows[id].today += amount;
      if (date > new Date(now.getTime() - 86400000) && date <= now) rows[id].last24 += amount;
      if (date >= start && date <= now) rows[id].week += amount;
    }
    return { members: rows, minutes: Object.values(rows).reduce((sum, row) => sum + row.week, 0), target: settings.teamWeekMin ?? Object.keys(rows).length * settings.personWeekMin, start, next: nextWeekStart(now, settings.week) };
  }
  function skipKind(segment) {
    const country = String(segment.country || '');
    if (/\(skip\)/i.test(country)) return country.replace(/\s*\(skip\)/ig, '').trim() || 'Skipped';
    return segment.skipped ? 'Skipped' : '';
  }
  function dialectTarget(name, targets = {}) {
    if (!/\([A-Z]{2,5}\)\s*$/.test(name)) return null;
    const target = targets[name];
    if (typeof target === 'number') return { min: target, final: target * 2 };
    return target && typeof target === 'object' ? { min: target.min, final: target.final } : { min: 180, final: 360 };
  }
  function latestTasks(records) {
    const latest = new Map();
    for (const r of records) { const key = String(r.project) + ':' + String(r.taskId), old = latest.get(key); if (!old || (Date.parse(r.updatedAt) || 0) > (Date.parse(old.updatedAt) || 0)) latest.set(key, r); }
    return latest.values();
  }
  function skippedSpeech(records) {
    const totals = new Map();
    for (const record of latestTasks(records)) {
      if (record.videoSkipped) continue;
      for (const segment of record.segments) {
        if (!/\(skip\)/i.test(String(segment.country || '')) || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end))) continue;
        const name = skipKind(segment); totals.set(name, (totals.get(name) || 0) + (Number(segment.end) - Number(segment.start)) / 60);
      }
    }
    return [...totals].map(([name, minutes]) => ({ name, minutes })).sort((a, b) => b.minutes - a.minutes);
  }
  function dialects(records, targets = {}) {
    const totals = new Map();
    for (const record of latestTasks(records)) {
      if (record.videoSkipped) continue;
      for (const segment of record.segments) {
        if (skipKind(segment) || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end))) continue;
        const name = String(segment.micro_dialect || '').trim() || 'Unknown';
        totals.set(name, (totals.get(name) || 0) + (Number(segment.end) - Number(segment.start)) / 60);
      }
    }
    return [...totals].map(([name, value]) => ({ name, minutes: value, target: dialectTarget(name, targets) })).sort((a, b) => b.minutes - a.minutes);
  }
  function targetText(minutes, target) {
    const format = m => { const n = Math.round(m); return n >= 60 ? `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ''}` : `${n} min`; };
    if (!target || !target.final) return format(minutes);
    if (minutes >= target.final) return `${format(minutes)} ✓`;
    return `${format(minutes)} / ${format(minutes < target.min ? target.min : target.final)}`;
  }
  function codeSwitch(records) {
    const hasLanguages = records.some(record => record.segments.some(segment => Object.hasOwn(segment, 'code_switch_language')));
    const totals = new Map();
    for (const record of latestTasks(records)) {
      if (record.videoSkipped) continue;
      for (const segment of record.segments) {
        if (skipKind(segment) || segment.start == null || segment.end == null || !Number.isFinite(Number(segment.start)) || !Number.isFinite(Number(segment.end))) continue;
        const name = String(segment.micro_dialect || '').trim();
        if (!/\([A-Z]{2,5}\)\s*$/.test(name)) continue;
        const duration = (Number(segment.end) - Number(segment.start)) / 60;
        if (!totals.has(name)) totals.set(name, { name, minutes: 0, csMinutes: 0, languages: new Map() });
        const row = totals.get(name); row.minutes += duration;
        if (String(segment.has_code_switch || '').trim().toLowerCase() !== 'yes') continue;
        row.csMinutes += duration;
        const languages = hasLanguages ? String(segment.code_switch_language || '').split(';').map(value => value.trim()).filter(Boolean) : ['Language not read yet'];
        if (!languages.length) languages.push('Unknown language');
        for (const language of languages) row.languages.set(language, (row.languages.get(language) || 0) + duration / languages.length);
      }
    }
    return [...totals.values()].map(row => ({ ...row, languages: [...row.languages].map(([name, minutes]) => ({ name, minutes })).sort((a, b) => b.minutes - a.minutes) })).sort((a, b) => b.minutes - a.minutes);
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
  const tiers = [
    { key: 'unranked', name: 'Unranked', min: 0 }, { key: 'bronze', name: 'Bronze', min: 1 },
    { key: 'silver', name: 'Silver', min: 60 }, { key: 'gold', name: 'Gold', min: 120 },
    { key: 'diamond', name: 'Diamond', min: 150 }, { key: 'legendary', name: 'Legendary', min: 180 },
  ];
  function tier(minutes) {
    const amount = Number.isFinite(Number(minutes)) ? Math.max(0, Number(minutes)) : 0;
    let index = tiers.length - 1; while (index > 0 && amount < tiers[index].min) index--;
    const next = tiers[index + 1];
    return { ...tiers[index], next: next ? { name: next.name, min: next.min } : null, left: next ? Math.max(0, Math.ceil(next.min - amount)) : 0 };
  }
  const tierMessages = {
    legendary: ["LEGENDARY! You didn't play this week, you speedran it.", 'GG. The annotation boss just rage-quit.', 'Final boss defeated. Everyone else is fighting for second place.', 'Legend status: the audio files whisper your name.'],
    diamond: ['Diamond tier! The Legendary crown is {left} min away. Go take it.', "You're shining — one more push and you're a legend.", "Diamond hands on the keyboard. Don't stop now."],
    gold: ['Gold rank secured. The Diamond lobby is waiting — {left} min to go.', 'Golden run! Keep the combo going.', "You're in the top league now. Level up!"],
    silver: ['Silver unlocked. Warm-up is over — Gold is {left} min away.', 'Nice combo! Keep stacking those segments.', 'XP rising. Next stop: Gold.'],
    bronze: ["You're on the board! Every legend started at Bronze.", 'First blood! {left} min to Silver.', 'Respawned and ready. Keep going.'],
    unranked: ['Not ranked yet — your first segment puts you on the board.'],
  };
  function tierMessage(key, seed, left = 0) {
    const choices = tierMessages[key] || tierMessages.unranked; let hash = 0;
    for (const char of String(seed)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return choices[hash % choices.length].replaceAll('{left}', String(Math.ceil(left)));
  }
  const HOVER_LINES = { // famous-game nods (user request); short catchphrases, game named in brackets
    legendary: ["👑 FATALITY! The other annotators never stood a chance. (Mortal Kombat)", "Victory Royale! Last annotator standing. (Fortnite)", "Winner winner, chicken dinner! 🍗 (PUBG)", "FUS RO DAH! You shouted the backlog away. (Skyrim)", "Praise the sun! ☀️ You beat the hardest boss: the queue. (Dark Souls)", "Thank you, Legend! But our backlog is in another castle. (Super Mario)"],
    diamond: ["💎 It's dangerous to go alone — take {left} more min and claim the crown! (Zelda)", "Would you kindly annotate {left} more minutes? (BioShock)", "Do a barrel roll! 🛩️ Legendary is {left} min away. (Star Fox)", "The cake is not a lie: Legendary in {left} min. 🎂 (Portal)", "C-C-C-COMBO! Don't break it now. (Killer Instinct)"],
    gold: ["🥇 Hadouken! Blast {left} min and Diamond is yours. (Street Fighter)", "Hey! Listen! Diamond is only {left} min away! 🧚 (Zelda)", "Leeroy Jenkiiins! Charge into the Diamond league! (World of Warcraft)", "You've been promoted to Gold — the Spartans would be proud. (Halo)", "Gotta annotate 'em all! {left} min to Diamond. (Pokémon)"],
    silver: ["🥈 1-UP! Gold is {left} min away. (Super Mario)", "Stay a while and annotate… Gold is close. (Diablo)", "War never changes. But your rank just did. (Fallout)", "Need a dispenser here! ⚙️ Refill and push to Gold. (Team Fortress 2)", "Get over here! Gold is {left} min away. (Mortal Kombat)"],
    bronze: ["🥉 Player one, press START! (Arcade)", "I used to be a slacker like you… then I took an annotation to the knee. (Skyrim)", "Wake up, Samurai. We have segments to annotate. (Cyberpunk 2077)", "Snake? SNAKE?! Don't quit now — {left} min to Silver! (Metal Gear Solid)", "Every hero starts in Pallet Town. {left} min to Silver. (Pokémon)"],
    unranked: ["🎮 A wild annotator appeared! Press START. (Pokémon)", "Insert coin to continue… one segment will do. (Arcade)", "The adventure begins — your first segment unlocks the board. (Zelda)"],
  };
  function hoverLine(rank, random = Math.random, last = null) {
    const choices = (HOVER_LINES[rank.key] || HOVER_LINES.unranked).map(line => line.replaceAll('{left}', String(Math.ceil(rank.left))).replaceAll('{next}', rank.next?.name || ''));
    const available = choices.length > 1 ? choices.filter(line => line !== last) : choices;
    const value = Number(random());
    return available[Math.min(available.length - 1, Math.max(0, Math.floor((Number.isFinite(value) ? value : 0) * available.length)))];
  }
  function tierQuest(rank) {
    if (rank.key === 'legendary') return 'Quest: defend your throne.';
    if (rank.key === 'unranked' || !rank.next) return 'Quest: annotate your first segment.';
    return `Quest: reach ${rank.next.name} — ${Math.ceil(rank.left)} min to go.`;
  }
  const palette = ['#e4572e', '#087eab', '#75a522', '#bf4085', '#d99100', '#8757c9', '#12a18f', '#ce4c54', '#378ada', '#a4771c', '#4eaa67', '#d34ba7'];
  function preferredSlot(id) {
    if (/^\d+$/.test(String(id))) return Number(BigInt(String(id)) % BigInt(palette.length));
    let hash = 0;
    for (const char of String(id)) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return hash % palette.length;
  }
  // Each member prefers the colour of their user id; when ids clash (LIVE: 3 of 6 Libya members shared one) the later id
  // in id order takes the next free colour. Same members -> same colours for every lead; up to 12 members never share.
  function memberColor(id, ids) {
    if (!ids) return palette[preferredSlot(id)];
    const order = [...new Set([...ids, id].map(String))].sort((x, y) => x.localeCompare(y, undefined, { numeric: true })), used = new Set();
    for (const member of order) {
      let slot = preferredSlot(member);
      for (let i = 0; i < palette.length && used.has(slot); i++) slot = (slot + 1) % palette.length;
      used.add(slot);
      if (member === String(id)) return palette[slot];
    }
    return palette[preferredSlot(id)];
  }
  const api = { flatten, members, quality, DEFAULT_RULES, DEFAULT_SETTINGS, weekStart, nextWeekStart, activity, dialects, daily, relativeTime, initials, memberColor, skipKind, skippedSpeech, dialectTarget, targetText, codeSwitch, tier, tierMessage, HOVER_LINES, hoverLine, tierQuest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { globalThis.CinnamonBoost = globalThis.CinnamonBoost || {}; globalThis.CinnamonBoost.reportAnalyze = api; }
})();
