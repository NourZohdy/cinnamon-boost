(() => {
  window.stop();
  document.documentElement.className = 'cbr';
  document.documentElement.lang = 'en';
  document.documentElement.innerHTML = `
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Team report</title></head>
<body>
<header><div class="bar"><div class="brand"><span class="dot"></span>Team report</div><span id="project-count" class="meta"></span><span class="sp"></span><button id="refresh" class="btn pri" type="button" hidden>Refresh</button><button id="change" class="link" type="button" hidden>Change projects</button></div><div id="progress" class="prog meta" role="status" hidden></div></header>
<main class="wrap"><section id="setup" class="setup" hidden><h1>Choose projects</h1><p class="meta">Select the projects to include in your team report.</p><div id="projects" class="plist"></div><button id="load" class="btn pri" type="button">Load report</button></section><section id="error" class="card" role="alert" hidden><p id="error-message"></p><button id="retry" class="btn" type="button">Refresh</button></section><section id="report" class="card" hidden><h2>Members</h2><div class="scroll"><table><thead><tr><th>Annotator</th><th class="num">Minutes</th><th class="num">Tasks</th><th class="num">Segments</th></tr></thead><tbody id="members"></tbody></table></div><p id="empty" class="meta" hidden>No annotations found.</p></section></main>
</body>`;
  const KEY = 'cinnamonBoost.report.team';
  const api = globalThis.CinnamonBoost.reportApi.createApi();
  const analyze = globalThis.CinnamonBoost.reportAnalyze;
  const el = id => document.getElementById(id);
  let selection = [], projects = [], busy = false, setupMode = false;
  function showError(error) {
    const project = projects.find(p => String(p.id) === String(error.project));
    el('error-message').textContent = error.kind === 'login' ? 'Log in to Label Studio in this browser, then click Refresh.' : error.kind === 'denied' ? `Your account can't read all tasks of ${project?.title || error.project || 'this project'}.` : "Couldn't reach Label Studio. Try again.";
    el('error').hidden = false; el('progress').hidden = true;
  }
  function header() {
    el('project-count').textContent = selection.length ? `${selection.length} ${selection.length === 1 ? 'project' : 'projects'}` : '';
    el('refresh').hidden = !selection.length || setupMode; el('change').hidden = !selection.length || setupMode;
    el('refresh').disabled = busy; el('change').disabled = busy;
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
  async function pull() {
    if (busy) return;
    setupMode = false; busy = true; header(); el('setup').hidden = true; el('error').hidden = true; el('report').hidden = true; el('progress').hidden = false; el('progress').textContent = 'Reading 0 / 0 tasks';
    try {
      projects = await api.projects();
      let listed = 0;
      const lists = await Promise.all(selection.map(id => api.listTasks(id, page => { listed += page.length; el('progress').textContent = `Listing tasks: ${listed}`; })));
      const tasks = lists.flat().filter(t => Number(t.total_annotations || 0) + Number(t.cancelled_annotations || 0) > 0);
      let done = 0; el('progress').textContent = `Reading 0 / ${tasks.length} tasks`;
      const details = await Promise.all(tasks.map(async task => { const detail = await api.taskDetail(task.id, task.project); done++; el('progress').textContent = `Reading ${done} / ${tasks.length} tasks`; return { ...detail, project: detail.project ?? task.project }; }));
      render(analyze.members(details.flatMap(analyze.flatten))); el('progress').hidden = true;
    } catch (error) { showError(error); }
    finally { busy = false; header(); }
  }
  el('load').onclick = async () => {
    const ids = [...el('projects').querySelectorAll('input:checked')].map(input => { const p = projects.find(project => String(project.id) === input.value); return p.id; });
    if (!ids.length) { el('error-message').textContent = 'Choose at least one project.'; el('error').hidden = false; return; }
    try { await chrome.storage.local.set({ [KEY]: ids }); selection = ids; await pull(); } catch (error) { showError(error); }
  };
  el('change').onclick = choose; el('refresh').onclick = pull; el('retry').onclick = () => setupMode ? choose() : pull();
  chrome.storage.local.get(KEY).then(data => { selection = Array.isArray(data[KEY]) ? data[KEY] : []; if (selection.length) pull(); else choose(); }).catch(showError);
})();
