(() => {
  window.stop();
  document.documentElement.className = 'cbr';
  document.documentElement.lang = 'en';
  document.documentElement.innerHTML = `
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Team report</title></head>
<body>
<header><div class="bar"><div class="brand"><span class="dot"></span>Team report</div><span id="project-count" class="meta"></span><span id="last-refresh" class="meta"></span><span class="sp"></span><button id="refresh" class="btn pri" type="button" hidden>Refresh</button><button id="deep-refresh" class="btn" type="button" title="Read every task again" hidden>Deep refresh</button><button id="change" class="link" type="button" hidden>Settings</button></div><div class="prog"><span id="progress" class="meta" role="status" hidden></span><span id="progress-track" class="progress-track" hidden><i id="progress-fill"></i></span> <button id="cancel" class="btn" type="button" hidden>Cancel</button></div></header>
<main class="wrap"><section id="setup" class="setup" hidden><h1>Settings</h1><label for="team-name">Team name</label><input id="team-name" type="text"><label>Projects</label><div id="projects" class="plist"></div><div class="row3"><label>Minimum segment seconds<input id="rule-min" type="number" min="0" step="any"></label><label>Maximum segment seconds<input id="rule-max" type="number" min="0" step="any"></label><label>Minimum words<input id="rule-words" type="number" min="0" step="1"></label></div><div class="row3"><label>Week starts<select id="week-day"></select></label><label>Time<input id="week-time" type="time"></label><label>Time zone<select id="week-zone"></select></label></div><div class="row3"><label>Minutes per person per week<input id="person-target" type="number" min="0" step="any"></label><label>Team weekly minutes<input id="team-target" type="number" min="0" step="any" placeholder="members × per person"></label></div><label>Micro-dialect targets (minutes)</label><div id="dialect-inputs" class="dt"></div><div class="setup-actions"><button id="load" class="btn pri" type="button">Save and refresh</button> <button id="setup-cancel" class="btn" type="button">Cancel</button></div></section><section id="error" class="card" role="alert" hidden><p id="error-message"></p><button id="retry" class="btn" type="button">Refresh</button></section><div id="skeleton" class="skeleton" aria-label="Loading report" hidden><div class="kpis"><div class="card skeleton-block"></div><div class="card skeleton-block"></div><div class="card skeleton-block"></div><div class="card skeleton-block"></div></div><div class="card skeleton-table"></div></div><div id="report" hidden>
<section class="kpis"><div class="card kpi"><div class="v" id="kpi-minutes"></div><div class="l">Transcribed speech</div><div class="kpi-sub" id="kpi-segments"></div></div><div class="card kpi"><div class="v" id="kpi-tasks"></div><div class="l">Tasks submitted</div><div class="kpi-sub" id="kpi-members"></div></div><div class="card kpi"><div class="v" id="kpi-clean"></div><div class="l">Clean segments (rule checks)</div><span class="track kpi-clean-track"><i id="kpi-clean-bar"></i></span></div><div class="card kpi"><div class="v bad" id="kpi-flags"></div><div class="l">Flags</div><div class="kpi-sub" id="kpi-flag-tasks"></div></div></section>
<section class="card wk"><b>Team this week</b><span class="track"><i id="week-bar"></i></span><span id="week-total" class="n"></span><span id="week-reset" class="meta"></span></section><div class="grid2"><section class="card"><h2>Micro-dialect targets</h2><div id="dialects"></div><div class="note">Each task counts once (latest annotation)</div></section><section class="card"><h2>Minutes per day</h2><div id="legend" class="legend"></div><div id="daily-chart" class="fig"></div></section></div><section class="card report-card"><h2>Members</h2><div class="scroll"><table><thead><tr><th>Annotator</th><th class="num">Minutes</th><th class="num">Today</th><th class="num" id="week-heading">This week / 60</th><th class="num">Tasks</th><th class="num">Segments</th><th class="num">Clean</th><th class="num">Blank</th><th class="num">Too short</th><th class="num">Too long</th><th class="num">Few words</th><th class="num">Missing labels</th><th class="num">Empty tasks</th></tr></thead><tbody id="members"></tbody></table></div><p id="empty" class="meta" hidden>No annotations in these projects yet</p><div class="note">Clean = segments passing all rule checks ÷ segments. It does not measure transcription accuracy.</div></section>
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
      if (dialect.name === 'Unknown') continue;
      const label = document.createElement('label'), input = document.createElement('input'); label.textContent = dialect.name; input.type = 'number'; input.min = '0'; input.step = 'any'; input.value = dialect.target; input.dataset.dialect = dialect.name; label.append(input); dialectInputs.append(label);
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
    const box = el('daily-chart'), width = box.clientWidth || 600, height = 220, top = 22, bottom = 32, left = 32, plot = height - top - bottom, step = (width - left) / 14, max = Math.max(1, ...chartRows.map(row => row.total));
    const svg = svgNode('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': 'Minutes per day over the last 14 days' });
    for (let i = 0; i <= 3; i++) {
      const y = top + plot * i / 3;
      svg.append(svgNode('line', { x1: left, x2: width, y1: y, y2: y, class: 'chart-grid' }));
      svg.append(svgNode('text', { x: left - 5, y: y + 4, 'text-anchor': 'end' }, String(Math.round(max * (3 - i) / 3))));
    }
    const tooltip = document.createElement('div'); tooltip.className = 'chart-tooltip'; tooltip.hidden = true;
    chartRows.forEach((day, i) => {
      let y = top + plot;
      const topId = [...chartMembers].reverse().find(member => (day.members[String(member.userId)] || 0) > 0)?.userId;
      chartMembers.forEach(member => {
        const amount = day.members[String(member.userId)] || 0, h = plot * amount / max; if (!h) return;
        y -= h; const rect = svgNode('rect', { x: left + i * step + step * .18, y, width: Math.max(1, step * .64), height: h, fill: analyze.memberColor(member.userId, reportRows.map(r => r.userId)), rx: member.userId === topId ? 3 : 0, tabindex: 0 });
        const tip = `${day.date} · ${member.name}: ${Math.round(amount)} min`;
        rect.append(svgNode('title', {}, tip));
        const show = () => { tooltip.textContent = tip; tooltip.hidden = false; tooltip.style.left = `${Math.min(width - 160, Math.max(0, left + i * step))}px`; tooltip.style.top = `${Math.max(0, y - 35)}px`; };
        rect.addEventListener('mouseenter', show); rect.addEventListener('focus', show);
        rect.addEventListener('mouseleave', () => { tooltip.hidden = true; }); rect.addEventListener('blur', () => { tooltip.hidden = true; }); svg.append(rect);
      });
      svg.append(svgNode('text', { x: left + i * step + step / 2, y: Math.max(11, y - 5), 'text-anchor': 'middle' }, String(Math.round(day.total))));
      if (width >= 520 || i % 2 === 0 || i === 13) svg.append(svgNode('text', { x: left + i * step + step / 2, y: height - 10, 'text-anchor': 'middle', class: i === chartRows.length - 1 ? 'chart-today' : '' }, width < 520 ? String(Number(day.date.slice(8))) : day.date.slice(5)));
    });
    box.replaceChildren(svg, tooltip);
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
      row.className = 'drow'; name.textContent = dialect.name; track.className = 'track'; fill.style.width = (dialect.target ? Math.min(100, 100 * dialect.minutes / dialect.target) : 0) + '%'; track.append(fill);
      if (dialect.target && dialect.minutes >= dialect.target) fill.style.background = 'var(--ok)';
      number.className = 'n'; number.textContent = formatMinutes(dialect.minutes) + (dialect.target ? ' / ' + formatMinutes(dialect.target) + ' · ' + Math.round(100 * dialect.minutes / dialect.target) + '%' : ''); row.append(name, track, number); container.append(row);
    }
    chartRows = analyze.daily(records, now); chartMembers = reportRows;
    const legend = el('legend'); legend.replaceChildren();
    reportRows.forEach(row => { const item = document.createElement('span'), swatch = document.createElement('i'); swatch.style.backgroundColor = analyze.memberColor(row.userId, reportRows.map(r => r.userId)); item.append(swatch, document.createTextNode(row.name)); legend.append(item); });
    drawChart();
  }
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(drawChart).observe(el('daily-chart'));
  function render(records) {
    currentRecords = records; reportRows = analyze.members(records); const quality = analyze.quality(records, settings.rules); reportFlags = quality.flags; const now = new Date(), activity = analyze.activity(records, now, settings); renderTargets(records, now, activity); el('week-heading').textContent = 'This week / ' + settings.personWeekMin;
    const totalSegments = Object.values(quality.members).reduce((sum, row) => sum + row.segments, 0);
    const totalClean = Object.values(quality.members).reduce((sum, row) => sum + row.clean, 0);
    el('kpi-minutes').textContent = formatMinutes(reportRows.reduce((sum, row) => sum + row.minutes, 0));
    el('kpi-tasks').textContent = reportRows.reduce((sum, row) => sum + row.tasks, 0);
    el('kpi-clean').textContent = totalSegments ? Math.round(100 * totalClean / totalSegments) + '%' : 'N/A';
    el('kpi-flags').textContent = reportFlags.length; el('members').replaceChildren();
    el('kpi-segments').textContent = totalSegments + ' segments';
    el('kpi-members').textContent = reportRows.length + ' members';
    el('kpi-flag-tasks').textContent = new Set(reportFlags.map(flag => `${flag.project}:${flag.taskId}`)).size + ' tasks';
    el('kpi-clean-bar').style.width = (totalSegments ? 100 * totalClean / totalSegments : 0) + '%';
    for (const row of reportRows) {
      const tr = document.createElement('tr'), q = quality.members[String(row.userId)];
      for (const [i, value] of [row.name, formatMinutes(row.minutes), (activity.members[String(row.userId)]?.today ? '+' + Math.round(activity.members[String(row.userId)].today) + ' min' : '—'), Math.round(activity.members[String(row.userId)]?.week || 0) + ' min', row.tasks, row.segments].entries()) {
        const td = document.createElement('td');
        if (i === 0) { const avatar = document.createElement('span'); avatar.className = 'avatar'; avatar.style.backgroundColor = analyze.memberColor(row.userId, reportRows.map(r => r.userId)); avatar.textContent = analyze.initials(row.name); avatar.setAttribute('aria-hidden', 'true'); td.append(avatar, document.createTextNode(value)); } else td.textContent = value;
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
    } catch (error) { showError(error); }
  }
  async function pull(deep = false) {
    if (busy) return;
    if (!cacheKey) { await openSelection(); return; }
    setupMode = false; busy = true; controller = new AbortController(); const signal = controller.signal;
    header(); el('setup').hidden = true; el('error').hidden = true; el('progress').hidden = false; el('cancel').hidden = false; el('progress').textContent = 'Listing tasks: 0'; el('progress-track').hidden = false; el('progress-track').classList.add('indeterminate'); el('progress-fill').style.width = ''; el('skeleton').hidden = !!saved;
    try {
      let listedCount = 0;
      const lists = await Promise.all(selection.map(id => api.listTasks(id, page => { if (!signal.aborted) { listedCount += page.length; el('progress').textContent = `Listing tasks: ${listedCount}`; } }, signal)));
      if (signal.aborted) throw { kind: 'cancelled' };
      const listed = lists.flat(), base = deep ? {} : (saved?.tasks || {}), changes = cache.plan(listed, base);
      const rows = new Map(listed.map(row => [String(row.id), row]));
      const fetched = {}; let done = 0, index = 0;
      el('progress-track').classList.remove('indeterminate'); el('progress-fill').style.width = changes.fetch.length ? '0%' : '100%';
      el('progress').textContent = changes.fetch.length ? `Reading changed tasks 0 / ${changes.fetch.length}` : 'No changes';
      async function worker() {
        while (index < changes.fetch.length) {
          if (signal.aborted) throw { kind: 'cancelled' };
          const id = changes.fetch[index++], task = rows.get(String(id));
          const detail = await api.taskDetail(id, task.project, signal);
          if (signal.aborted) throw { kind: 'cancelled' };
          fetched[id] = analyze.flatten({ ...detail, project: detail.project ?? task.project });
          done++; el('progress-fill').style.width = (100 * done / changes.fetch.length) + '%'; el('progress').textContent = `Reading changed tasks ${done} / ${changes.fetch.length}`;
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
        el('error-message').textContent = "Couldn't save the cache: " + (error?.message || String(error));
        el('error').hidden = false;
      }
      renderSnapshot(fresh);
    } catch (error) {
      if (signal.aborted || error?.kind === 'cancelled') { renderSnapshot(saved); el('progress').textContent = 'Cancelled'; }
      else { controller.abort(); showError(error); }
    } finally { busy = false; controller = null; el('cancel').hidden = true; el('progress-track').hidden = true; el('skeleton').hidden = true; header(); }
  }
  el('load').onclick = async () => {
    const ids = [...el('projects').querySelectorAll('input:checked')].map(input => projects.find(project => String(project.id) === input.value).id);
    if (!ids.length) { el('error-message').textContent = 'Choose at least one project.'; el('error').hidden = false; return; }
    const readNumber = id => Number(el(id).value);
    const minSec = readNumber('rule-min'), maxSec = readNumber('rule-max'), minWords = readNumber('rule-words'), personWeekMin = readNumber('person-target'), teamValue = el('team-target').value, teamWeekMin = teamValue === '' ? null : Number(teamValue);
    if (!el('week-time').value || [minSec,maxSec,minWords,personWeekMin,...(teamWeekMin == null ? [] : [teamWeekMin])].some(value => !Number.isFinite(value) || value < 0) || maxSec < minSec || !Number.isInteger(minWords)) { el('error-message').textContent = 'Enter valid non-negative settings and a week start time.'; el('error').hidden = false; return; }
    const dialectTargets = { ...settings.dialectTargets };
    for (const input of el('dialect-inputs').querySelectorAll('input')) { const value = Number(input.value); if (!Number.isFinite(value) || value < 0) { el('error-message').textContent = 'Enter valid non-negative dialect targets.'; el('error').hidden = false; return; } dialectTargets[input.dataset.dialect] = value; }
    const next = { teamName: el('team-name').value.trim(), rules: { minSec, maxSec, minWords }, week: { day: Number(el('week-day').value), time: el('week-time').value, timeZone: el('week-zone').value }, personWeekMin, teamWeekMin, dialectTargets };
    const changed = settingsKey(selection) !== settingsKey(ids);
    try { await chrome.storage.local.set({ [KEY]: ids, [settingsKey(ids)]: next }); selection = ids; settings = next; if (changed || !saved) await openSelection(); else { setupMode = false; el('setup').hidden = true; el('error').hidden = true; header(); renderSnapshot(saved); } } catch (error) { showError(error); }
  };
  el('setup-cancel').onclick = () => { setupMode = false; el('setup').hidden = true; el('error').hidden = true; header(); renderSnapshot(saved); };
  el('change').onclick = choose; el('refresh').onclick = () => pull(); el('deep-refresh').onclick = () => pull(true); el('cancel').onclick = () => controller?.abort(); el('retry').onclick = () => setupMode ? choose() : pull();
  chrome.storage.local.get(KEY).then(data => { selection = Array.isArray(data[KEY]) ? data[KEY] : []; if (selection.length) openSelection(); else choose(); }).catch(showError);
})();
