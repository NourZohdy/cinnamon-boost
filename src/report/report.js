(() => {
  window.stop();
  document.documentElement.className = 'cbr';
  document.documentElement.lang = 'en';
  document.documentElement.innerHTML = `
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Team report</title></head>
<body>
<header><div class="bar"><div class="brand"><span class="dot"></span>Team report</div><span id="project-count" class="meta"></span><span id="last-refresh" class="meta"></span><span class="sp"></span><button id="refresh" class="btn pri" type="button" hidden>Refresh</button><button id="deep-refresh" class="btn" type="button" title="Read every task again" hidden>Deep refresh</button><button id="change" class="link" type="button" hidden>Change projects</button></div><div class="prog"><span id="progress" class="meta" role="status" hidden></span> <button id="cancel" class="btn" type="button" hidden>Cancel</button></div></header>
<main class="wrap"><section id="setup" class="setup" hidden><h1>Choose projects</h1><p class="meta">Select the projects to include in your team report.</p><div id="projects" class="plist"></div><button id="load" class="btn pri" type="button">Load report</button></section><section id="error" class="card" role="alert" hidden><p id="error-message"></p><button id="retry" class="btn" type="button">Refresh</button></section><div id="report" hidden>
<section class="kpis"><div class="card kpi"><div class="v" id="kpi-minutes"></div><div class="l">Transcribed speech</div></div><div class="card kpi"><div class="v" id="kpi-tasks"></div><div class="l">Tasks submitted</div></div><div class="card kpi"><div class="v" id="kpi-clean"></div><div class="l">Clean segments (rule checks)</div></div><div class="card kpi"><div class="v bad" id="kpi-flags"></div><div class="l">Flags</div></div></section>
<section class="card report-card"><h2>Members</h2><div class="scroll"><table><thead><tr><th>Annotator</th><th class="num">Minutes</th><th class="num">Tasks</th><th class="num">Segments</th><th class="num">Clean</th><th class="num">Blank</th><th class="num">Too short</th><th class="num">Too long</th><th class="num">Few words</th><th class="num">Missing labels</th><th class="num">Empty tasks</th></tr></thead><tbody id="members"></tbody></table></div><p id="empty" class="meta" hidden>No annotations found.</p><div class="note">Clean = segments passing all rule checks ÷ segments. It does not measure transcription accuracy.</div></section>
<section id="flags-card" class="card report-card"><h2>Flags <span id="flag-count" class="meta"></span></h2><div class="filters"><select id="filter-user" aria-label="Annotator"></select><select id="filter-problem" aria-label="Problem"></select><select id="filter-project" aria-label="Project"></select><input id="filter-task" type="search" placeholder="Task ID" aria-label="Task ID"></div><div class="scroll"><table><thead><tr><th>Task</th><th>Annotator</th><th>Project</th><th>Segment</th><th>Problem</th><th>Detail</th></tr></thead><tbody id="flags"></tbody></table></div><div class="note">Task IDs open Label Studio in a new tab. Long lists show the first 300 rows.</div></section></div></main>
</body>`;
  const KEY = 'cinnamonBoost.report.team';
  const api = globalThis.CinnamonBoost.reportApi.createApi();
  const analyze = globalThis.CinnamonBoost.reportAnalyze;
  const cache = globalThis.CinnamonBoost.reportCache;
  const el = id => document.getElementById(id);
  let selection = [], projects = [], busy = false, setupMode = false;
  let identity, cacheKey, saved = null, controller;
  function showError(error) {
    const project = projects.find(p => String(p.id) === String(error.project));
    el('error-message').textContent = error.kind === 'login' ? 'Log in to Label Studio in this browser, then click Refresh.' : error.kind === 'denied' ? `Your account can't read all tasks of ${project?.title || error.project || 'this project'}.` : "Couldn't reach Label Studio. Try again.";
    el('error').hidden = false; el('progress').hidden = true;
  }
  function header() {
    el('project-count').textContent = selection.length ? `${selection.length} ${selection.length === 1 ? 'project' : 'projects'}` : '';
    el('refresh').hidden = !selection.length || setupMode; el('deep-refresh').hidden = !selection.length || setupMode; el('change').hidden = !selection.length || setupMode;
    el('refresh').disabled = busy; el('deep-refresh').disabled = busy; el('change').disabled = busy;
    el('last-refresh').textContent = saved?.savedAt ? 'Last refresh ' + new Date(saved.savedAt).toLocaleString() : '';
  }
  async function choose() {
    setupMode = true; header(); el('setup').hidden = false; el('report').hidden = true; el('error').hidden = true; el('progress').hidden = true;
    el('projects').replaceChildren(); el('load').disabled = true;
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
    for (const flag of visible) {
      const tr = document.createElement('tr'), taskCell = document.createElement('td');
      const taskId = String(flag.taskId), projectId = String(flag.project);
      if (/^\d+$/.test(taskId) && /^\d+$/.test(projectId)) {
        const link = document.createElement('a'); link.href = `https://annotation.dlnlp.ai/cinnamon/projects/${projectId}/data?task=${taskId}`; link.target = '_blank'; link.rel = 'noopener'; link.textContent = '#' + taskId; taskCell.append(link);
      } else taskCell.textContent = taskId;
      tr.append(taskCell);
      const duration = flag.problem === 'empty' || flag.start == null || flag.end == null ? '—' : `${Number(flag.start).toFixed(1)}–${Number(flag.end).toFixed(1)} s`;
      for (const value of [flag.userName, projectName(flag.project), duration]) { const td = document.createElement('td'); td.textContent = value; tr.append(td); }
      const problem = document.createElement('td'), pill = document.createElement('span'); pill.className = 'tag'; pill.textContent = problems.find(item => item[0] === flag.problem)?.[1] || flag.problem; problem.append(pill); tr.append(problem);
      const detail = document.createElement('td'); detail.dir = 'auto'; detail.textContent = flag.detail; tr.append(detail); el('flags').append(tr);
    }
    for (const button of el('members').querySelectorAll('button[data-problem]')) button.classList.toggle('on', !!user && !!kind && button.dataset.user === user && button.dataset.problem === kind);
  }
  function render(records) {
    reportRows = analyze.members(records); const quality = analyze.quality(records, analyze.DEFAULT_RULES); reportFlags = quality.flags;
    const totalSegments = Object.values(quality.members).reduce((sum, row) => sum + row.segments, 0);
    const totalClean = Object.values(quality.members).reduce((sum, row) => sum + row.clean, 0);
    el('kpi-minutes').textContent = formatMinutes(reportRows.reduce((sum, row) => sum + row.minutes, 0));
    el('kpi-tasks').textContent = reportRows.reduce((sum, row) => sum + row.tasks, 0);
    el('kpi-clean').textContent = totalSegments ? Math.round(100 * totalClean / totalSegments) + '%' : 'N/A';
    el('kpi-flags').textContent = reportFlags.length; el('members').replaceChildren();
    for (const row of reportRows) {
      const tr = document.createElement('tr'), q = quality.members[String(row.userId)];
      for (const [i, value] of [row.name, formatMinutes(row.minutes), row.tasks, row.segments].entries()) { const td = document.createElement('td'); td.textContent = value; if (i) td.className = 'num'; tr.append(td); }
      const clean = document.createElement('td'), pct = document.createElement('span'); clean.className = 'num';
      pct.className = 'pct ' + (q.cleanPct == null ? '' : q.cleanPct >= 90 ? 'good' : q.cleanPct >= 80 ? 'mid' : 'low'); pct.textContent = q.cleanPct == null ? 'N/A' : Math.round(q.cleanPct) + '%'; clean.append(pct); tr.append(clean);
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
    header(); el('setup').hidden = true; el('error').hidden = true; el('progress').hidden = false; el('cancel').hidden = false; el('progress').textContent = 'Listing tasks: 0';
    try {
      let listedCount = 0;
      const lists = await Promise.all(selection.map(id => api.listTasks(id, page => { if (!signal.aborted) { listedCount += page.length; el('progress').textContent = `Listing tasks: ${listedCount}`; } }, signal)));
      if (signal.aborted) throw { kind: 'cancelled' };
      const listed = lists.flat(), base = deep ? {} : (saved?.tasks || {}), changes = cache.plan(listed, base);
      const rows = new Map(listed.map(row => [String(row.id), row]));
      const fetched = {}; let done = 0, index = 0;
      el('progress').textContent = changes.fetch.length ? `Reading changed tasks 0 / ${changes.fetch.length}` : 'No changes';
      async function worker() {
        while (index < changes.fetch.length) {
          if (signal.aborted) throw { kind: 'cancelled' };
          const id = changes.fetch[index++], task = rows.get(String(id));
          const detail = await api.taskDetail(id, task.project, signal);
          if (signal.aborted) throw { kind: 'cancelled' };
          fetched[id] = analyze.flatten({ ...detail, project: detail.project ?? task.project });
          done++; el('progress').textContent = `Reading changed tasks ${done} / ${changes.fetch.length}`;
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
    } finally { busy = false; controller = null; el('cancel').hidden = true; header(); }
  }
  el('load').onclick = async () => {
    const ids = [...el('projects').querySelectorAll('input:checked')].map(input => { const p = projects.find(project => String(project.id) === input.value); return p.id; });
    if (!ids.length) { el('error-message').textContent = 'Choose at least one project.'; el('error').hidden = false; return; }
    try { await chrome.storage.local.set({ [KEY]: ids }); selection = ids; await openSelection(); } catch (error) { showError(error); }
  };
  el('change').onclick = choose; el('refresh').onclick = () => pull(); el('deep-refresh').onclick = () => pull(true); el('cancel').onclick = () => controller?.abort(); el('retry').onclick = () => setupMode ? choose() : pull();
  chrome.storage.local.get(KEY).then(data => { selection = Array.isArray(data[KEY]) ? data[KEY] : []; if (selection.length) openSelection(); else choose(); }).catch(showError);
})();
