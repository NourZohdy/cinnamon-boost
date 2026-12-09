(() => {
  window.stop();
  document.documentElement.className = 'cbr';
  document.documentElement.lang = 'en';
  document.documentElement.innerHTML = `
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Team report</title></head>
<body>
<header><div class="bar"><div class="brand"><span class="dot"></span>Team report</div><span id="project-count" class="meta"></span><span id="last-refresh" class="meta"></span><span class="sp"></span><button id="refresh" class="btn pri" type="button" hidden>Refresh</button><button id="deep-refresh" class="btn" type="button" title="Read every task again" hidden>Deep refresh</button><button id="change" class="link" type="button" hidden>Change projects</button></div><div class="prog"><span id="progress" class="meta" role="status" hidden></span> <button id="cancel" class="btn" type="button" hidden>Cancel</button></div></header>
<main class="wrap"><section id="setup" class="setup" hidden><h1>Choose projects</h1><p class="meta">Select the projects to include in your team report.</p><div id="projects" class="plist"></div><button id="load" class="btn pri" type="button">Load report</button></section><section id="error" class="card" role="alert" hidden><p id="error-message"></p><button id="retry" class="btn" type="button">Refresh</button></section><section id="report" class="card" hidden><h2>Members</h2><div class="scroll"><table><thead><tr><th>Annotator</th><th class="num">Minutes</th><th class="num">Tasks</th><th class="num">Segments</th></tr></thead><tbody id="members"></tbody></table></div><p id="empty" class="meta" hidden>No annotations found.</p></section></main>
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
  function render(rows) {
    el('members').replaceChildren();
    for (const row of rows) {
      const tr = document.createElement('tr');
      [row.name, formatMinutes(row.minutes), row.tasks, row.segments].forEach((value, i) => { const td = document.createElement('td'); td.textContent = value; if (i) td.className = 'num'; tr.append(td); });
      el('members').append(tr);
    }
    el('empty').hidden = rows.length > 0; el('report').hidden = false;
  }
  function renderSnapshot(snapshot) {
    if (!snapshot) { el('report').hidden = true; return; }
    render(analyze.members(Object.values(snapshot.tasks).flatMap(task => task.records)));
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
