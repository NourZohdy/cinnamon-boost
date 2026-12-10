(() => {
  window.stop();
  document.documentElement.className = 'cbr';
  document.documentElement.lang = 'en';
  document.documentElement.innerHTML = `
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Team report</title></head>
<body>
<header><div class="bar"><div class="brand"><span class="dot"></span>Team report</div><span id="project-count" class="meta"></span><span id="last-refresh" class="meta"></span><span class="sp"></span><button id="refresh" class="btn pri" type="button" hidden>Refresh</button><button id="deep-refresh" class="btn" type="button" title="Read every task again" hidden>Deep refresh</button><button id="change" class="link" type="button" hidden>Settings</button></div><div class="prog"><span id="progress" class="meta" role="status" hidden></span><span id="progress-track" class="progress-track" hidden><i id="progress-fill"></i></span> <button id="cancel" class="btn" type="button" hidden>Cancel</button></div></header>
<main class="wrap"><section id="setup" class="setup" hidden><button id="setup-back" class="link" type="button">Back to report</button><h1>Settings</h1><label for="team-name">Team name</label><input id="team-name" type="text"><label>Projects</label><div id="projects" class="plist"></div><div class="row3"><label>Minimum segment seconds<input id="rule-min" type="number" min="0" step="any"></label><label>Maximum segment seconds<input id="rule-max" type="number" min="0" step="any"></label><label>Minimum words<input id="rule-words" type="number" min="0" step="1"></label></div><div class="row3"><label>Week starts<select id="week-day"></select></label><label>Time<input id="week-time" type="time"></label><label>Time zone<select id="week-zone"></select></label></div><div class="row3"><label>Minutes per person per week<input id="person-target" type="number" min="0" step="any"></label><label>Team weekly minutes<input id="team-target" type="number" min="0" step="any" placeholder="members × per person"></label></div><label>Micro-dialect targets (minutes)</label><div id="dialect-inputs" class="dt"></div><div class="setup-actions"><button id="load" class="btn pri" type="button">Save and refresh</button> <button id="setup-cancel" class="btn" type="button">Cancel</button></div></section><section id="error" class="card" role="alert" hidden><p id="error-message"></p><button id="retry" class="btn" type="button">Refresh</button></section><div id="build-card" class="card build-card" hidden><h2>Building your team report</h2><p id="build-listing">Listing tasks 0 / 0</p><p id="build-reading">Reading tasks 0 / 0</p><progress id="build-progress" max="100" value="0"></progress><button id="build-cancel" class="btn" type="button">Cancel</button></div><div id="deep-dialog" class="dialog-backdrop" role="dialog" aria-modal="true" aria-labelledby="deep-title" hidden><div class="card dialog"><h2 id="deep-title">Deep refresh</h2><p id="deep-message"></p><button id="deep-start" class="btn pri" type="button">Start deep refresh</button> <button id="deep-cancel" class="btn" type="button">Cancel</button></div></div><div id="skeleton" class="skeleton" aria-label="Loading report" hidden><div class="kpis"><div class="card skeleton-block"></div><div class="card skeleton-block"></div><div class="card skeleton-block"></div><div class="card skeleton-block"></div><div class="card skeleton-block"></div></div><div class="card skeleton-table"></div></div><div id="report" hidden>
<section class="kpis"><div class="card kpi"><div class="v" id="kpi-minutes"></div><div class="l">Transcribed speech</div></div><div class="card kpi"><div class="v" id="kpi-segments"></div><div class="l">Segments done</div><div class="kpi-sub" id="kpi-seg-avg"></div></div><div class="card kpi"><div class="v" id="kpi-tasks"></div><div class="l">Tasks submitted</div><div class="kpi-sub" id="kpi-members"></div></div><div class="card kpi"><div class="v" id="kpi-clean"></div><div class="l">Clean segments (rule checks)</div><span class="track kpi-clean-track"><i id="kpi-clean-bar"></i></span></div><div class="card kpi"><div class="v bad" id="kpi-flags"></div><div class="l">Flags</div><div class="kpi-sub" id="kpi-flag-tasks"></div></div></section>
<section class="card wk"><b>Team this week</b><span class="track"><i id="week-bar"></i></span><span id="week-total" class="n"></span><span id="week-reset" class="meta"></span></section><div class="grid2"><section class="card targets-card"><h2>Micro-dialect targets</h2><div id="dialects"></div><h3>Skipped speech</h3><div class="aggregate-row"><div id="skipped-track" class="aggregate-track"></div><span id="skipped-total" class="aggregate-total"></span></div><div id="skipped-legend" class="aggregate-legend"></div><h3>Code switching</h3><div class="aggregate-row"><div id="cs-track" class="aggregate-track"></div><span id="cs-total" class="aggregate-total"></span></div><div id="cs-legend" class="aggregate-legend"></div><div class="note">Each task counts once (latest annotation)</div></section><section class="card chart-card"><h2>Minutes per day</h2><div id="legend" class="legend"></div><div id="daily-chart" class="fig"></div></section></div><section class="card report-card leaderboard-card"><h2>Leaderboard</h2><div id="leaderboard"></div><p id="leader-empty" class="meta" hidden></p></section><section class="card report-card"><h2>Members</h2><div class="scroll"><table><thead><tr><th>Annotator</th><th class="num">Minutes</th><th class="num">Last 24 h</th><th class="num" id="week-heading">Week / 60</th><th class="num">Tasks</th><th class="num">Segments</th><th class="num">Clean</th><th class="num">Blank</th><th class="num" title="Too short">Short</th><th class="num" title="Too long">Long</th><th class="num" title="Few words">Words</th><th class="num" title="Missing labels">Labels</th><th class="num" title="Empty tasks">Empty</th></tr></thead><tbody id="members"></tbody></table></div><p id="empty" class="meta" hidden>No annotations in these projects yet</p><div class="note">Clean = segments passing all rule checks ÷ segments. It does not measure transcription accuracy.</div></section>
<section id="flags-card" class="card report-card"><h2>Flags <span id="flag-count" class="meta"></span></h2><div class="filters"><select id="filter-user" aria-label="Annotator"></select><select id="filter-problem" aria-label="Problem"></select><select id="filter-project" aria-label="Project"></select><input id="filter-task" type="search" placeholder="Task ID" aria-label="Task ID"></div><div class="scroll"><table><thead><tr><th>Task</th><th>Annotator</th><th>Project</th><th>Segment</th><th>Problem</th><th>Detail</th></tr></thead><tbody id="flags"></tbody></table></div><p id="flags-empty" class="meta" hidden>No flags for this filter.</p><div class="note">Task IDs open Label Studio in a new tab. Long lists show the first 300 rows.</div></section></div></main>
</body>`;
  const KEY = 'cinnamonBoost.report.team';
  const api = globalThis.CinnamonBoost.reportApi.createApi();
  const analyze = globalThis.CinnamonBoost.reportAnalyze;
  const cache = globalThis.CinnamonBoost.reportCache;
  const el = id => document.getElementById(id);
  let selection = [], projects = [], busy = false, setupMode = false;
  let identity, cacheKey, saved = null, controller;
  let settings = normalizedSettings(), currentRecords = [];
  const settingsKey = ids => 'cinnamonBoost.report.settings:' + [...ids].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).join(',');
  function normalizedSettings(value) {
    const d = analyze.DEFAULT_SETTINGS, v = value || {};
    return { ...d, ...v, rules: { ...d.rules, ...v.rules }, week: { ...d.week, ...v.week }, dialectTargets: { ...v.dialectTargets } };
  }
  // LIVE: after the extension is reloaded/updated, an open report tab loses chrome.* ("Extension context invalidated").
  // Only a page reload reconnects it, so say that and offer the reload instead of a raw error.
  function extensionGone(error) { const runtime = globalThis.chrome?.runtime; return (runtime && !runtime.id) || /context invalidated/i.test(error?.message || String(error || '')); }
  function showExtensionGone() {
    el('error-message').textContent = 'Cinnamon Boost was updated or reloaded. Reload this page to continue.';
    el('retry').textContent = 'Reload page'; el('retry').onclick = () => location.reload();
    el('error').hidden = false; el('progress').hidden = true;
  }
  function showError(error) {
    const project = projects.find(p => String(p.id) === String(error.project));
    el('error-message').textContent = error.kind === 'login' ? 'Log in to Label Studio in this browser, then click Refresh.' : error.kind === 'denied' ? `Your account can't read all tasks of ${project?.title || error.project || 'this project'}.` : "Couldn't reach Label Studio. Try again.";
    el('error').hidden = false; el('progress').hidden = true;
  }
  function header() {
    el('project-count').textContent = selection.length ? (settings.teamName ? settings.teamName + ' · ' : '') + `${selection.length} ${selection.length === 1 ? 'project' : 'projects'}` : '';
    el('refresh').hidden = !selection.length || setupMode; el('deep-refresh').hidden = !selection.length || setupMode; el('change').hidden = !selection.length || setupMode;
    el('refresh').disabled = busy; el('deep-refresh').disabled = busy; el('change').disabled = busy;
    const stamp = saved?.savedAt;
    const date = stamp ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(stamp)) : '';
    el('last-refresh').textContent = stamp ? `Last refresh ${analyze.relativeTime(stamp)} · ${date}` : '';
  }
  setInterval(() => { if (saved?.savedAt) header(); }, 60000);
  async function choose() {
    setupMode = true; header(); el('setup').hidden = false; el('report').hidden = true; el('error').hidden = true; el('progress').hidden = true;
    el('projects').replaceChildren(); el('load').disabled = true;
    el('team-name').value = settings.teamName; el('rule-min').value = settings.rules.minSec; el('rule-max').value = settings.rules.maxSec; el('rule-words').value = settings.rules.minWords;
    const day = el('week-day'); day.replaceChildren(); ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'].forEach((name, i) => option(day, String(i), name)); day.value = String(settings.week.day);
    const zone = el('week-zone'); zone.replaceChildren(); const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone; for (const name of new Set(['America/Vancouver', 'Africa/Tripoli', 'UTC', localZone, settings.week.timeZone])) if (name) option(zone, name, name); zone.value = settings.week.timeZone;
    el('week-time').value = settings.week.time; el('person-target').value = settings.personWeekMin; el('team-target').value = settings.teamWeekMin ?? '';
    el('setup-cancel').hidden = !selection.length;
    const dialectInputs = el('dialect-inputs'); dialectInputs.replaceChildren();
    for (const dialect of analyze.dialects(currentRecords, settings.dialectTargets)) {
      if (!dialect.target) continue;
      const group = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = dialect.name; group.append(legend);
      for (const [key, title] of [['min', 'Minimum'], ['final', 'Final']]) {
        const label = document.createElement('label'), input = document.createElement('input'); label.textContent = title; input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = dialect.target[key]; input.dataset.dialect = dialect.name; input.dataset.stage = key; label.append(input); group.append(label);
      }
      dialectInputs.append(group);
    }
    try {
      projects = await api.projects();
      for (const project of projects) {
        const label = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span');
        input.type = 'checkbox'; input.value = project.id; input.checked = selection.some(id => String(id) === String(project.id));
        text.textContent = `${project.title} · ${project.task_number ?? 0} tasks`; label.append(input, text); el('projects').append(label);
      }
      el('load').disabled = false;
    } catch (error) { showError(error); }
  }
  function formatMinutes(value) { const n = Math.round(value); return n >= 60 ? `${Math.floor(n / 60)} h ${n % 60} min` : `${n} min`; }
  const problems = [['blank', 'Blank'], ['short', 'Too short'], ['long', 'Too long'], ['words', 'Few words'], ['labels', 'Missing labels'], ['empty', 'Empty tasks']];
  let reportRows = [], reportFlags = [];
  function projectName(id) {
    const title = projects.find(project => String(project.id) === String(id))?.title;
    return title ? (title.match(/\(([^()]*)\)\s*$/)?.[1] || title) : String(id ?? '');
  }
  function option(select, value, label) {
    const item = document.createElement('option'); item.value = value; item.textContent = label; select.append(item);
  }
  function fillFilters() {
    const user = el('filter-user'), kind = el('filter-problem'), project = el('filter-project');
    const values = [user.value, kind.value, project.value];
    user.replaceChildren(); kind.replaceChildren(); project.replaceChildren();
    option(user, '', 'All annotators'); option(kind, '', 'All problems'); option(project, '', 'All projects');
    for (const row of reportRows) option(user, String(row.userId), row.name);
    for (const [id, label] of problems) option(kind, id, label);
    const ids = new Set([...selection, ...reportFlags.map(flag => flag.project)].map(String));
    for (const id of ids) option(project, id, projectName(id));
    [user, kind, project].forEach((control, i) => { control.value = values[i]; if (control.selectedIndex < 0) control.value = ''; });
  }
  function renderFlags() {
    const user = el('filter-user').value, kind = el('filter-problem').value, project = el('filter-project').value, task = el('filter-task').value.trim();
    const matches = reportFlags.filter(flag => (!user || String(flag.userId) === user) && (!kind || flag.problem === kind) && (!project || String(flag.project) === project) && (!task || String(flag.taskId).includes(task)));
    const visible = matches.slice(0, 300); el('flag-count').textContent = `· ${visible.length} shown`; el('flags').replaceChildren();
    el('flags-empty').hidden = visible.length > 0;
    for (const flag of visible) {
      const tr = document.createElement('tr'), taskCell = document.createElement('td');
      const taskId = String(flag.taskId), projectId = String(flag.project);
      if (/^\d+$/.test(taskId) && /^\d+$/.test(projectId)) {
        const link = document.createElement('a'); link.href = `https://annotation.dlnlp.ai/cinnamon/projects/${projectId}/data?task=${taskId}`; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '#' + taskId; taskCell.append(link);
      } else taskCell.textContent = taskId;
      tr.append(taskCell);
      const duration = flag.problem === 'empty' || flag.start == null || flag.end == null ? '—' : `${Number(flag.start).toFixed(1)}–${Number(flag.end).toFixed(1)} s`;
      for (const value of [flag.userName, projectName(flag.project), duration]) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
      const problem = document.createElement('td'), pill = document.createElement('span'); pill.className = 'tag tag-' + flag.problem; pill.textContent = problems.find(item => item[0] === flag.problem)?.[1] || flag.problem; problem.append(pill); tr.append(problem);
      const detail = document.createElement('td'); detail.dir = 'auto'; detail.textContent = flag.detail; tr.append(detail); el('flags').append(tr);
    }
    for (const button of el('members').querySelectorAll('button[data-problem]')) button.classList.toggle('on', !!user && !!kind && button.dataset.user === user && button.dataset.problem === kind);
  }
  let chartRows = [], chartMembers = [];
  function svgNode(name, attrs = {}, text) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    if (text != null) node.textContent = text; return node;
  }
  function drawChart() {
    const box = el('daily-chart'), width = box.clientWidth || 600, height = Math.max(220, box.clientHeight || 220), top = 22, bottom = 32, left = 32, plot = height - top - bottom, step = (width - left) / 14, max = Math.max(1, ...chartRows.map(row => row.total));
    const svg = svgNode('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Minutes per day over the last 14 days' });
    for (let i = 0; i <= 3; i++) {
      const y = top + plot * i / 3;
      svg.append(svgNode('line', { x1: left, x2: width, y1: y, y2: y, class: 'chart-grid' }));
      svg.append(svgNode('text', { x: left - 5, y: y + 4, 'text-anchor': 'end' }, String(Math.round(max * (3 - i) / 3))));
    }
    const tooltip = document.createElement('div'); tooltip.className = 'chart-tooltip'; tooltip.hidden = true;
    chartRows.forEach((day, i) => {
      let y = top + plot;
      chartMembers.forEach(member => {
        const amount = day.members[String(member.userId)] || 0, h = plot * amount / max; if (!h) return;
        y -= h; const rect = svgNode('rect', { x: left + i * step + step * .18, y, width: Math.max(1, step * .64), height: h, fill: analyze.memberColor(member.userId, reportRows.map(r => r.userId)), tabindex: 0, class: 'chart-segment', 'data-user': String(member.userId) });
        const tip = `${day.date} · ${member.name}: ${Math.round(amount)} min`;
        rect.append(svgNode('title', {}, tip));
        const show = () => { highlightChart(member.userId, rect); tooltip.textContent = tip; tooltip.hidden = false; tooltip.style.left = `${Math.min(width - 160, Math.max(0, left + i * step))}px`; tooltip.style.top = `${Math.max(0, y - 35)}px`; };
        rect.addEventListener('mouseenter', show); rect.addEventListener('focus', show);
        rect.addEventListener('mouseleave', () => { tooltip.hidden = true; highlightChart(); }); rect.addEventListener('blur', () => { tooltip.hidden = true; highlightChart(); }); svg.append(rect);
      });
      svg.append(svgNode('text', { x: left + i * step + step / 2, y: Math.max(11, y - 5), 'text-anchor': 'middle' }, String(Math.round(day.total))));
      if (width >= 520 || i % 2 === 0 || i === 13) svg.append(svgNode('text', { x: left + i * step + step / 2, y: height - 10, 'text-anchor': 'middle', class: i === chartRows.length - 1 ? 'chart-today' : '' }, width < 520 ? String(Number(day.date.slice(8))) : day.date.slice(5)));
    });
    box.replaceChildren(svg, tooltip);
  }
  function highlightChart(userId, segment) {
    for (const rect of el('daily-chart').querySelectorAll('.chart-segment')) {
      const active = userId == null || (segment ? rect === segment : rect.dataset.user === String(userId));
      rect.style.opacity = active ? '1' : '.35'; rect.classList.toggle('highlighted', userId != null && active);
    }
  }
  const dialectColors = { FA: '#d26b27', CA: '#2784a3', TA: '#a64480', MA: '#6b9634' };
  const skipColors = { MSA: '#8a6d4c', 'Wrong dialect': '#7b7195', 'Non-Arabic language': '#56847c' };
  function dialectCode(name) { return name.match(/\(([A-Z]{2,5})\)\s*$/)?.[1] || name; }
  function dialectColor(name) {
    const code = dialectCode(name); if (Object.hasOwn(dialectColors, code)) return dialectColors[code];
    let hash = 0; for (const char of code) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return ['#ae8432', '#687bb7'][hash % 2];
  }
  function addLegend(container, label, color) {
    const item = document.createElement('span'), dot = document.createElement('i'); dot.style.backgroundColor = color; item.append(dot, document.createTextNode(label)); container.append(item);
  }
  function renderCodeSwitch(records) {
    const rows = analyze.codeSwitch(records), total = rows.reduce((sum, row) => sum + row.csMinutes, 0), speech = rows.reduce((sum, row) => sum + row.minutes, 0);
    const legend = el('cs-legend'), track = el('cs-track'); legend.replaceChildren(); track.replaceChildren();
    for (const row of rows) {
      const color = dialectColor(row.name), part = document.createElement('span'); part.className = 'cs-part'; part.style.backgroundColor = color; part.style.width = (total ? 100 * row.csMinutes / total : 0) + '%';
      const languages = row.languages.filter(language => language.name !== 'Language not read yet').map(language => `${language.name} ${formatMinutes(language.minutes)}`).join(', ');
      part.title = `${row.name}: ${formatMinutes(row.csMinutes)} · ${row.minutes ? Math.round(100 * row.csMinutes / row.minutes) : 0}%` + (languages ? ` · ${languages}` : ''); part.setAttribute('aria-label', part.title); track.append(part);
      addLegend(legend, `${dialectCode(row.name)} ${formatMinutes(row.csMinutes)}`, color);
    }
    el('cs-total').textContent = `${formatMinutes(total)} · ${speech ? Math.round(100 * total / speech) : 0}%`;
  }
  function renderTargets(records, now, activity) {
    const target = activity.target, ratio = target > 0 ? 100 * activity.minutes / target : 0;
    el('week-bar').style.width = Math.min(100, ratio) + '%';
    el('week-total').textContent = formatMinutes(activity.minutes) + ' / ' + formatMinutes(target) + ' · ' + Math.round(ratio) + '%';
    const week = settings.week, zoneParts = week.timeZone.split('/'), zone = zoneParts[zoneParts.length - 1].replaceAll('_', ' '), remaining = Math.max(0, activity.next - now), hours = Math.floor(remaining / 3600000);
    el('week-reset').textContent = 'resets ' + ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][week.day] + ' ' + week.time + ' ' + zone + ' · in ' + Math.floor(hours / 24) + ' d ' + (hours % 24) + ' h';
    const container = el('dialects'); container.replaceChildren();
    for (const dialect of analyze.dialects(records, settings.dialectTargets)) {
      const row = document.createElement('div'), name = document.createElement('b'), track = document.createElement('span'), fill = document.createElement('i'), number = document.createElement('span');
      row.className = 'drow'; name.title = dialect.name; const dot = document.createElement('i'); dot.className = 'dialect-dot'; dot.style.backgroundColor = dialectColor(dialect.name); name.append(dot, document.createTextNode(dialect.name)); track.className = 'track dialect-track';
      if (dialect.target && dialect.target.final > 0) {
        const { min, final } = dialect.target; const green = document.createElement('i'); fill.className = 'dialect-min'; green.className = 'dialect-final';
        fill.style.width = Math.min(100, min > 0 ? 100 * dialect.minutes / min : 100) + '%'; green.style.width = (dialect.minutes >= final ? 100 : final > min ? Math.max(0, 100 * (dialect.minutes - min) / (final - min)) : 0) + '%'; track.append(fill, green);
        number.textContent = analyze.targetText(dialect.minutes, dialect.target);
        number.title = `Minimum ${formatMinutes(min)}, final ${formatMinutes(final)} · ${Math.round(100 * dialect.minutes / final)}%` + (dialect.minutes >= final ? ' · final target reached' : '');
      } else { track.classList.add('no-target'); number.textContent = formatMinutes(dialect.minutes); }
      number.className = 'n'; row.append(name, track, number); container.append(row);
    }
    const skipped = analyze.skippedSpeech(records), skipTotal = skipped.reduce((sum, item) => sum + item.minutes, 0), skipTrack = el('skipped-track'), skipLegend = el('skipped-legend');
    skipTrack.replaceChildren(); skipLegend.replaceChildren();
    for (const item of skipped) { const color = skipColors[item.name] || '#89736a', part = document.createElement('span'); part.className = 'skip-part'; part.style.backgroundColor = color; part.style.width = (skipTotal ? 100 * item.minutes / skipTotal : 0) + '%'; part.title = `${item.name}: ${formatMinutes(item.minutes)}`; part.setAttribute('aria-label', part.title); skipTrack.append(part); addLegend(skipLegend, `${item.name} ${formatMinutes(item.minutes)}`, color); }
    el('skipped-total').textContent = formatMinutes(skipTotal);
    renderCodeSwitch(records);
    chartRows = analyze.daily(records, now); chartMembers = reportRows;
    const legend = el('legend'); legend.replaceChildren();
    reportRows.forEach(row => { const item = document.createElement('span'), swatch = document.createElement('i'); item.tabIndex = 0; swatch.style.backgroundColor = analyze.memberColor(row.userId, reportRows.map(r => r.userId)); item.append(swatch, document.createTextNode(row.name)); item.onmouseenter = item.onfocus = () => highlightChart(row.userId); item.onmouseleave = item.onblur = () => highlightChart(); legend.append(item); });
    drawChart();
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawChart).observe(el('daily-chart'));
  const tierIcons = { legendary: '👑', diamond: '💎', gold: '🥇', silver: '🥈', bronze: '🥉', unranked: '—' };
  function avatarFor(row, rank) {
    const avatar = document.createElement('span'), color = analyze.memberColor(row.userId, reportRows.map(member => member.userId));
    avatar.className = 'avatar ' + rank.key; avatar.style.backgroundColor = color; avatar.style.color = ['#bf4085', '#8757c9'].includes(color) ? '#fff' : '#000';
    avatar.textContent = analyze.initials(row.name); avatar.setAttribute('aria-hidden', 'true'); return avatar;
  }
  const hoverCard = document.createElement('div'); hoverCard.id = 'tier-hover'; hoverCard.className = 'tier-hover'; hoverCard.setAttribute('role', 'tooltip'); hoverCard.hidden = true; document.body.append(hoverCard);
  // User: the bar runs from the start of the member's level to the next level (Diamond 2 h 30 → 3 h = a 30 min bar).
  function levelPercent(minutes, rank) { if (!rank.next) return 100; const from = rank.key === 'bronze' || rank.key === 'unranked' ? 0 : rank.min; return Math.max(0, Math.min(100, 100 * (minutes - from) / (rank.next.min - from))); }
  function levelCaption(minutes, rank) { if (!rank.next) return 'Max tier'; const from = rank.key === 'bronze' || rank.key === 'unranked' ? 0 : rank.min; return `${formatMinutes(Math.max(0, minutes - from))} / ${(rank.next.min - from) % 60 ? formatMinutes(rank.next.min - from) : (rank.next.min - from) / 60 + ' h'} · ${rank.left} min to ${rank.next.name}`; }
  const lastHoverLines = new Map(); let hoverOwner = null;
  function hideTierHover() {
    if (hoverOwner) {
      const ids = (hoverOwner.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== hoverCard.id);
      if (ids.length) hoverOwner.setAttribute('aria-describedby', ids.join(' ')); else hoverOwner.removeAttribute('aria-describedby');
    }
    hoverOwner = null; hoverCard.hidden = true;
  }
  function showTierHover(owner, row, event) {
    if (hoverOwner === owner && !hoverCard.hidden) return;
    hideTierHover(); hoverOwner = owner;
    const rank = analyze.tier(row.minutes), top = document.createElement('div'), identity = document.createElement('div'), name = document.createElement('strong'), badge = document.createElement('span'), minutes = document.createElement('div'), progress = document.createElement('div'), track = document.createElement('span'), fill = document.createElement('i'), caption = document.createElement('span'), line = document.createElement('div'), quest = document.createElement('div');
    hoverCard.className = 'tier-hover ' + rank.key; top.className = 'hover-top'; identity.className = 'hover-identity'; name.textContent = row.name; badge.className = 'tier-badge ' + rank.key; badge.textContent = `${tierIcons[rank.key]} ${rank.name}`; identity.append(name, badge); top.append(avatarFor(row, rank), identity);
    minutes.className = 'hover-minutes'; minutes.textContent = formatMinutes(row.minutes); progress.className = 'hover-progress'; track.className = 'track'; fill.style.width = levelPercent(row.minutes, rank) + '%'; track.append(fill); caption.textContent = rank.next ? levelCaption(row.minutes, rank) : 'Max tier — you ARE the endgame'; progress.append(track, caption);
    const id = String(row.userId), selected = analyze.hoverLine(rank, Math.random, lastHoverLines.get(id)); lastHoverLines.set(id, selected);
    line.className = 'hover-line'; line.textContent = selected; quest.className = 'hover-quest'; quest.textContent = analyze.tierQuest(rank); hoverCard.replaceChildren(line, progress); /* user: message + next-level bar only */ hoverCard.hidden = false;
    const described = (owner.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean); if (!described.includes(hoverCard.id)) described.push(hoverCard.id); owner.setAttribute('aria-describedby', described.join(' '));
    const anchor = owner.getBoundingClientRect(), bounds = hoverCard.getBoundingClientRect(), gap = 12;
    const x = event?.clientX || anchor.right, y = event?.clientY || anchor.bottom;
    const left = x + gap + bounds.width <= window.innerWidth ? x + gap : x - gap - bounds.width;
    const topPos = y + gap + bounds.height <= window.innerHeight ? y + gap : y - gap - bounds.height;
    hoverCard.style.left = Math.max(4, Math.min(left, window.innerWidth - bounds.width - 4)) + 'px'; hoverCard.style.top = Math.max(4, Math.min(topPos, window.innerHeight - bounds.height - 4)) + 'px';
  }
  function bindTierHover(element, row) {
    element.tabIndex = 0;
    element.addEventListener('mouseenter', event => showTierHover(element, row, event));
    element.addEventListener('mouseleave', hideTierHover);
    element.addEventListener('focus', event => showTierHover(element, row, event));
    element.addEventListener('blur', hideTierHover);
    element.addEventListener('touchstart', event => { if (!event.target.closest('.avatar')) return; event.preventDefault(); if (hoverOwner === element && !hoverCard.hidden) hideTierHover(); else showTierHover(element, row, event.touches[0]); }, { passive: false });
  }
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hideTierHover(); });
  document.addEventListener('scroll', hideTierHover, true);
  let podiumAnimated = false;
  function renderLeaderboard(activity) {
    const board = el('leaderboard'); board.replaceChildren();
    const ranked = [...reportRows].sort((a, b) => b.minutes - a.minutes || String(a.name).localeCompare(String(b.name)));
    const positive = ranked.filter(row => row.minutes > 0), empty = !positive.length;
    el('leader-empty').hidden = !empty; el('leader-empty').textContent = 'No annotations yet — the podium is waiting.';
    if (empty) return;
    const podium = document.createElement('div'); podium.className = 'podium';
    for (const number of [2, 1, 3]) {
      const column = document.createElement('div'), row = positive[number - 1]; column.className = `pcol p${number}`;
      if (row) {
        const rank = analyze.tier(row.minutes), profile = document.createElement('div'), icon = document.createElement('span'), name = document.createElement('strong'), amount = document.createElement('strong'), recent = document.createElement('span'), tierLine = document.createElement('span'), message = document.createElement('span'), step = document.createElement('div'), medal = document.createElement('span'), position = document.createElement('strong');
        if (number === 1) { const crown = document.createElement('span'); crown.className = 'crown'; crown.textContent = '👑'; column.append(crown); }
        profile.className = 'podium-profile'; profile.append(avatarFor(row, rank)); icon.className = 'podium-tier-icon'; icon.textContent = tierIcons[rank.key]; icon.title = rank.name; profile.append(icon); bindTierHover(profile, row); column.append(profile);
        name.className = 'podium-name'; name.textContent = row.name; name.title = row.name; bindTierHover(name, row);
        amount.className = 'podium-amount'; amount.textContent = formatMinutes(row.minutes);
        const last24 = activity.members[String(row.userId)]?.last24 || 0; recent.className = 'podium-recent'; recent.textContent = last24 >= 1 ? `+${Math.round(last24)} min in 24 h` : '\u00a0';
        tierLine.className = 'podium-tier'; tierLine.textContent = `${tierIcons[rank.key]} ${rank.name} · ${rank.next ? `${rank.left} min to ${rank.next.name}` : 'Max tier'}`;
        message.className = 'podium-message'; message.textContent = analyze.tierMessage(rank.key, `${row.userId}:${activity.start.toISOString()}`, rank.left); message.title = message.textContent;
        step.className = `step rank-${number}` + (podiumAnimated ? '' : ' rise'); medal.className = 'podium-medal'; medal.textContent = ['','🥇','🥈','🥉'][number]; position.textContent = number; step.append(medal, position);
        column.append(name, amount, recent, tierLine, message, step);
      }
      podium.append(column);
    }
    const base = document.createElement('div'); base.className = 'podium-base'; podium.append(base); board.append(podium); podiumAnimated = true;
    const rest = [...positive.slice(3), ...ranked.filter(row => row.minutes <= 0)];
    rest.forEach((row, index) => {
      const amountMinutes = row.minutes, rank = analyze.tier(amountMinutes);
      const line = document.createElement('div'), position = document.createElement('span'), member = document.createElement('div'), name = document.createElement('span'), badge = document.createElement('span'), amount = document.createElement('span'), progress = document.createElement('div'), bar = document.createElement('span'), fill = document.createElement('i'), label = document.createElement('span'), message = document.createElement('span');
      line.className = 'leader-row'; position.className = 'leader-rank'; position.textContent = amountMinutes > 0 ? index + 4 : '–';
      member.className = 'leader-member'; name.className = 'leader-name'; name.textContent = row.name; member.append(avatarFor(row, rank), name); bindTierHover(member, row);
      badge.className = 'tier-badge ' + rank.key; badge.textContent = `${tierIcons[rank.key]} ${rank.name}`; amount.className = 'leader-amount'; amount.textContent = formatMinutes(amountMinutes);
      progress.className = 'leader-progress'; bar.className = 'track'; fill.style.width = levelPercent(amountMinutes, rank) + '%'; bar.append(fill);
      label.textContent = levelCaption(amountMinutes, rank); progress.append(bar, label);
      message.className = 'leader-message'; message.textContent = analyze.tierMessage(rank.key, `${row.userId}:${activity.start.toISOString()}`, rank.left); message.title = message.textContent;
      line.append(position, member); if (amountMinutes > 0) line.append(badge); else { const spacer = document.createElement('span'); line.append(spacer); } line.append(amount, progress, message); board.append(line);
    });
  }
  function render(records) {
    hideTierHover();
    currentRecords = records; reportRows = analyze.members(records); const quality = analyze.quality(records, settings.rules); reportFlags = quality.flags; const now = new Date(), activity = analyze.activity(records, now, settings); renderTargets(records, now, activity); el('week-heading').textContent = 'Week / ' + settings.personWeekMin;
    const totalSegments = Object.values(quality.members).reduce((sum, row) => sum + row.segments, 0);
    const totalClean = Object.values(quality.members).reduce((sum, row) => sum + row.clean, 0);
    el('kpi-minutes').textContent = formatMinutes(reportRows.reduce((sum, row) => sum + row.minutes, 0));
    el('kpi-tasks').textContent = reportRows.reduce((sum, row) => sum + row.tasks, 0);
    el('kpi-clean').textContent = totalSegments ? Math.round(100 * totalClean / totalSegments) + '%' : 'N/A';
    el('kpi-flags').textContent = reportFlags.length; el('members').replaceChildren(); renderLeaderboard(activity);
    el('kpi-segments').textContent = totalSegments.toLocaleString('en');
    el('kpi-seg-avg').textContent = totalSegments ? 'avg ' + (60 * reportRows.reduce((sum, row) => sum + row.minutes, 0) / totalSegments).toFixed(1) + ' s each' : '';
    el('kpi-members').textContent = reportRows.length + ' members';
    el('kpi-flag-tasks').textContent = new Set(reportFlags.map(flag => `${flag.project}:${flag.taskId}`)).size + ' tasks';
    el('kpi-clean-bar').style.width = (totalSegments ? 100 * totalClean / totalSegments : 0) + '%';
    for (const row of reportRows) {
      const tr = document.createElement('tr'), q = quality.members[String(row.userId)];
      const rank = analyze.tier(row.minutes);
      for (const [i, value] of [row.name, formatMinutes(row.minutes), (activity.members[String(row.userId)]?.last24 ? '+' + Math.round(activity.members[String(row.userId)].last24) + ' min' : '—'), Math.round(activity.members[String(row.userId)]?.week || 0) + ' min', row.tasks, row.segments].entries()) {
        const td = document.createElement('td');
        if (i === 0) { const badge = document.createElement('span'); badge.className = 'tier-icon ' + rank.key; badge.title = rank.name; badge.setAttribute('aria-label', rank.name); badge.textContent = tierIcons[rank.key]; td.append(avatarFor(row, rank), document.createTextNode(value)); if (rank.key !== 'unranked') td.append(badge); bindTierHover(td, row); } else td.textContent = value;
        if (i) td.className = 'num'; if (i === 2 && value !== '—') td.classList.add('today');
        if (i === 3) { const bar = document.createElement('span'), fill = document.createElement('i'); bar.className = 'track mini'; fill.style.width = (settings.personWeekMin ? Math.min(100, 100 * (activity.members[String(row.userId)]?.week || 0) / settings.personWeekMin) : 0) + '%'; bar.append(fill); td.append(bar); } tr.append(td);
      }
      const clean = document.createElement('td'), pct = document.createElement('span'); clean.className = 'num';
      pct.className = 'pct ' + (q.cleanPct == null ? '' : q.cleanPct >= 90 ? 'good' : q.cleanPct >= 80 ? 'mid' : 'low'); pct.textContent = q.cleanPct == null ? 'N/A' : Math.round(q.cleanPct) + '%'; clean.append(pct);
      if (q.cleanPct != null) { const bar = document.createElement('span'), fill = document.createElement('i'); bar.className = 'track mini clean-track'; fill.className = q.cleanPct >= 90 ? 'good' : q.cleanPct >= 80 ? 'mid' : 'low'; fill.style.width = q.cleanPct + '%'; bar.append(fill); clean.append(bar); } tr.append(clean);
      for (const [problem, label] of problems) {
        const td = document.createElement('td'), button = document.createElement('button'), count = q.counts[problem]; td.className = 'num'; button.type = 'button'; button.className = 'cnt ' + (count ? 'has' : 'zero'); button.textContent = count; button.disabled = !count; button.dataset.user = String(row.userId); button.dataset.problem = problem; button.setAttribute('aria-label', `${row.name}: ${label}, ${count}`);
        button.onclick = () => { el('filter-user').value = String(row.userId); el('filter-problem').value = problem; el('filter-project').value = ''; el('filter-task').value = ''; renderFlags(); el('flags-card').scrollIntoView({ behavior: 'smooth' }); };
        td.append(button); tr.append(td);
      }
      el('members').append(tr);
    }
    el('empty').hidden = reportRows.length > 0; el('report').hidden = false; fillFilters(); renderFlags();
  }
  for (const id of ['filter-user', 'filter-problem', 'filter-project']) el(id).onchange = renderFlags;
  el('filter-task').oninput = renderFlags;
  function renderSnapshot(snapshot) {
    if (!snapshot) { el('report').hidden = true; return; }
    render(Object.values(snapshot.tasks).flatMap(task => task.records));
  }
  async function openSelection() {
    setupMode = false; saved = null; cacheKey = null; el('setup').hidden = true; el('error').hidden = true; el('report').hidden = true; header();
    try {
      if (!identity) identity = await api.whoami();
      if (identity?.id == null) throw { kind: 'network' };
      cacheKey = cache.cacheKey({ base: api.base, userId: identity.id, projects: selection });
      const data = await chrome.storage.local.get(cacheKey);
      saved = data[cacheKey] || null;
      const settingData = await chrome.storage.local.get(settingsKey(selection));
      settings = normalizedSettings(settingData[settingsKey(selection)]);
      header();
      if (saved) renderSnapshot(saved);
      projects = await api.projects();
      if (saved) { fillFilters(); renderFlags(); }
      else await pull();
    } catch (error) { el('build-card').hidden = true; showError(error); }
  }
  async function pull(deep = false) {
    if (busy) return;
    // LIVE: Chrome can keep runtime.id after a reload, so probe storage before minutes of reading that could not be saved.
    try { await chrome.storage.local.set({ 'cinnamonBoost.report.probe': Date.now() }); } catch (error) { if (extensionGone(error)) { showExtensionGone(); return; } }
    if (extensionGone()) { showExtensionGone(); return; }
    if (!cacheKey) { await openSelection(); return; }
    setupMode = false; busy = true; controller = new AbortController(); const signal = controller.signal;
    const firstBuild = !saved;
    header(); el('setup').hidden = true; el('error').hidden = true; el('progress').hidden = firstBuild; el('cancel').hidden = firstBuild; el('progress').textContent = 'Listing tasks: 0'; el('progress-track').hidden = firstBuild; el('progress-track').classList.add('indeterminate'); el('progress-fill').style.width = ''; el('skeleton').hidden = true; el('build-card').hidden = !firstBuild;
    el('build-listing').textContent = 'Listing tasks 0 / 0'; el('build-reading').textContent = 'Reading tasks 0 / 0'; el('build-progress').value = 0;
    try {
      let listedCount = 0;
      const totals = new Map();
      const lists = await Promise.all(selection.map(id => api.listTasks(id, (page, total) => { if (!signal.aborted) { listedCount += page.length; if (Number.isFinite(total)) totals.set(String(id), total); const overall = [...totals.values()].reduce((a, b) => a + b, 0); el('progress').textContent = `Listing tasks: ${listedCount}`; el('build-listing').textContent = `Listing tasks ${listedCount} / ${overall}`; el('build-progress').value = overall ? Math.min(50, 50 * listedCount / overall) : 0; } }, signal)));
      if (signal.aborted) throw { kind: 'cancelled' };
      const listed = lists.flat(), base = deep ? {} : (saved?.tasks || {}), changes = cache.plan(listed, base);
      const rows = new Map(listed.map(row => [String(row.id), row]));
      const fetched = {}; let done = 0, index = 0;
      el('build-reading').textContent = `Reading tasks 0 / ${changes.fetch.length}`; el('build-progress').value = changes.fetch.length ? 50 : 100;
      el('progress-track').classList.remove('indeterminate'); el('progress-fill').style.width = changes.fetch.length ? '0%' : '100%';
      el('progress').textContent = changes.fetch.length ? `Reading changed tasks 0 / ${changes.fetch.length}` : 'No changes';
      async function worker() {
        while (index < changes.fetch.length) {
          if (signal.aborted) throw { kind: 'cancelled' };
          const id = changes.fetch[index++], task = rows.get(String(id));
          const detail = await api.taskDetail(id, task.project, signal);
          if (signal.aborted) throw { kind: 'cancelled' };
          fetched[id] = analyze.flatten({ ...detail, project: detail.project ?? task.project });
          done++; el('progress-fill').style.width = (100 * done / changes.fetch.length) + '%'; el('progress').textContent = `Reading changed tasks ${done} / ${changes.fetch.length}`; el('build-reading').textContent = `Reading tasks ${done} / ${changes.fetch.length}`; el('build-progress').value = 50 + 50 * done / changes.fetch.length;
        }
      }
      await Promise.all(Array.from({ length: Math.min(3, changes.fetch.length) }, worker));
      if (signal.aborted) throw { kind: 'cancelled' };
      const fresh = { savedAt: Date.now(), tasks: cache.apply(base, listed, fetched) };
      el('cancel').hidden = true;
      try {
        await chrome.storage.local.set({ [cacheKey]: fresh });
        saved = fresh; header();
      } catch (error) {
        if (extensionGone(error)) showExtensionGone();
        else { el('error-message').textContent = "Couldn't save the cache: " + (error?.message || String(error)); el('error').hidden = false; }
      }
      renderSnapshot(fresh);
    } catch (error) {
      if (signal.aborted || error?.kind === 'cancelled') { renderSnapshot(saved); el('progress').textContent = 'Cancelled'; }
      else { controller.abort(); showError(error); }
    } finally { busy = false; controller = null; el('cancel').hidden = true; el('progress-track').hidden = true; el('skeleton').hidden = true; el('build-card').hidden = true; header(); }
  }
  el('load').onclick = async () => {
    const ids = [...el('projects').querySelectorAll('input:checked')].map(input => projects.find(project => String(project.id) === input.value).id);
    if (!ids.length) { el('error-message').textContent = 'Choose at least one project.'; el('error').hidden = false; return; }
    const readNumber = id => Number(el(id).value);
    const minSec = readNumber('rule-min'), maxSec = readNumber('rule-max'), minWords = readNumber('rule-words'), personWeekMin = readNumber('person-target'), teamValue = el('team-target').value, teamWeekMin = teamValue === '' ? null : Number(teamValue);
    if (!el('week-time').value || [minSec,maxSec,minWords,personWeekMin,...(teamWeekMin == null ? [] : [teamWeekMin])].some(value => !Number.isFinite(value) || value < 0) || maxSec < minSec || !Number.isInteger(minWords)) { el('error-message').textContent = 'Enter valid non-negative settings and a week start time.'; el('error').hidden = false; return; }
    const dialectTargets = Object.fromEntries(Object.entries(settings.dialectTargets).map(([name, value]) => [name, typeof value === 'number' ? { min: value, final: value * 2 } : { ...value }]));
    for (const input of el('dialect-inputs').querySelectorAll('input')) { const value = Number(input.value); if (!Number.isFinite(value) || value < 0) { el('error-message').textContent = 'Enter valid non-negative dialect targets.'; el('error').hidden = false; return; } const name = input.dataset.dialect; if (typeof dialectTargets[name] !== 'object' || !dialectTargets[name]) dialectTargets[name] = {}; dialectTargets[name][input.dataset.stage] = value; }
    if (Object.values(dialectTargets).some(target => typeof target === 'object' && target && target.final < target.min)) { el('error-message').textContent = 'Final dialect targets must be at least the minimum.'; el('error').hidden = false; return; }
    const next = { teamName: el('team-name').value.trim(), rules: { minSec, maxSec, minWords }, week: { day: Number(el('week-day').value), time: el('week-time').value, timeZone: el('week-zone').value }, personWeekMin, teamWeekMin, dialectTargets };
    const changed = settingsKey(selection) !== settingsKey(ids);
    try { await chrome.storage.local.set({ [KEY]: ids, [settingsKey(ids)]: next }); selection = ids; settings = next; if (changed || !saved) await openSelection(); else { setupMode = false; el('setup').hidden = true; el('error').hidden = true; header(); renderSnapshot(saved); } } catch (error) { showError(error); }
  };
  el('setup-cancel').onclick = () => { setupMode = false; el('setup').hidden = true; el('error').hidden = true; header(); renderSnapshot(saved); };
  el('setup-back').onclick = () => el('setup-cancel').click();
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !el('deep-dialog').hidden) el('deep-cancel').click(); else if (event.key === 'Escape' && setupMode && selection.length) el('setup-cancel').click(); });
  el('deep-refresh').onclick = () => { el('deep-message').textContent = `Deep refresh reads every task again (about ${Object.keys(saved?.tasks || {}).length} annotated tasks, several minutes). Your current report stays until it finishes.`; el('deep-dialog').hidden = false; el('deep-start').focus(); };
  el('deep-cancel').onclick = () => { el('deep-dialog').hidden = true; el('deep-refresh').focus(); };
  el('deep-start').onclick = () => { el('deep-dialog').hidden = true; pull(true); };
  el('build-cancel').onclick = el('cancel').onclick = () => controller?.abort();
  el('change').onclick = choose; el('refresh').onclick = () => pull(); el('retry').onclick = () => setupMode ? choose() : pull();
  chrome.storage.local.get(KEY).then(async data => {
    selection = Array.isArray(data[KEY]) ? data[KEY] : [];
    if (!selection.length) { el('build-card').hidden = false; controller = new AbortController(); const signal = controller.signal; projects = await api.projects(signal); if (signal.aborted) throw { kind: 'cancelled' }; selection = projects.map(project => project.id); if (!selection.length) { controller = null; el('build-card').hidden = true; await choose(); return; } await chrome.storage.local.set({ [KEY]: selection }); if (signal.aborted) throw { kind: 'cancelled' }; controller = null; }
    await openSelection();
  }).catch(error => { controller = null; el('build-card').hidden = true; if (error?.kind === 'cancelled') { el('progress').hidden = false; el('progress').textContent = 'Cancelled'; } else showError(error); });
})();
