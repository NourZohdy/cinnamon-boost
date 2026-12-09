(() => {
  const KEY = 'cinnamonBoost.report.team';
  async function tabFetch(url) {
    let tabs, reply;
    try {
      tabs = await chrome.tabs.query({ url: 'https://annotation.dlnlp.ai/*' });
      tabs.sort((a, b) => Number(Boolean(b.active)) - Number(Boolean(a.active)) || (b.lastAccessed || 0) - (a.lastAccessed || 0));
      if (!tabs.length) throw { kind: 'notab' };
      reply = await chrome.tabs.sendMessage(tabs[0].id, { type: 'cb-report-fetch', url });
    } catch (_) { throw { kind: 'notab' }; }
    if (!reply) throw { kind: 'notab' };
    if (reply.error) throw { kind: 'network' };
    return { ok: reply.status >= 200 && reply.status < 300, status: reply.status, url: reply.url,
      headers: { get: name => name.toLowerCase() === 'content-type' ? reply.contentType : null },
      json: async () => JSON.parse(reply.text) };
  }
  const api = globalThis.CinnamonBoost.reportApi.createApi({ fetch: tabFetch });
  const analyze = globalThis.CinnamonBoost.reportAnalyze;
  const el = id => document.getElementById(id);
  let selection = [], projects = [], busy = false, setupMode = false;
  function showError(error) {
    const project = projects.find(p => String(p.id) === String(error.project));
    el('open-ls').hidden = error.kind !== 'notab';
    el('error-message').textContent = error.kind === 'notab' ? 'Open Label Studio in a tab (and log in), then click Refresh. If it is already open, refresh that tab first (needed after a Boost update).' : error.kind === 'login' ? 'Log in to Label Studio in this browser, then click Refresh.' : error.kind === 'denied' ? `Your account can't read all tasks of ${project?.title || error.project || 'this project'}.` : "Couldn't reach Label Studio. Try again.";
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
      const lists = await Promise.all(selection.map(id => api.listTasks(id)));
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
  el('open-ls').onclick = () => chrome.tabs.create({ url: 'https://annotation.dlnlp.ai/cinnamon/projects/' });
  el('change').onclick = choose; el('refresh').onclick = pull; el('retry').onclick = () => setupMode ? choose() : pull();
  chrome.storage.local.get(KEY).then(data => { selection = Array.isArray(data[KEY]) ? data[KEY] : []; if (selection.length) pull(); else choose(); }).catch(showError);
})();
