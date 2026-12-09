(() => {
  function createApi({ base = 'https://annotation.dlnlp.ai/cinnamon', fetch: fetcher = globalThis.fetch } = {}) {
    let active = 0; const queue = [];
    // ponytail: 3 requests at a time keeps the shared server load low.
    async function request(path, project, signal) {
      await new Promise(resolve => { queue.push(resolve); pump(); });
      try {
        if (signal?.aborted) throw { kind: 'cancelled' };
        let response;
        try { response = await fetcher(base + path, { credentials: 'include', cache: 'no-store', signal }); }
        catch (error) { if (signal?.aborted || error?.name === 'AbortError') throw { kind: 'cancelled' }; throw { kind: 'network' }; }
        if (signal?.aborted) throw { kind: 'cancelled' };
        if (response.status === 401 || /\/user\/login|\/login(?:[/?]|$)/i.test(response.url || '') || /text\/html/i.test(response.headers?.get('content-type') || '')) throw { kind: 'login' };
        if (response.status === 403) throw { kind: 'denied', project };
        if (!response.ok) throw { kind: 'network' };
        try { const data = await response.json(); if (signal?.aborted) throw { kind: 'cancelled' }; return data; } catch (error) { if (signal?.aborted || error?.name === 'AbortError' || error?.kind === 'cancelled') throw { kind: 'cancelled' }; throw { kind: 'login' }; }
      } finally { active--; pump(); }
    }
    function pump() { while (active < 3 && queue.length) { active++; queue.shift()(); } }
    async function projects(signal) {
      let page = 1, all = [];
      while (true) {
        const data = await request(`/api/projects?page_size=100&page=${page++}`, undefined, signal);
        const items = Array.isArray(data) ? data : data.results;
        if (!Array.isArray(items)) throw { kind: 'network' };
        all.push(...items);
        if (Array.isArray(data) || !data.next) return all;
      }
    }
    async function listTasks(project, onPage = () => {}, signal) {
      let page = 1, all = [];
      while (true) {
        const data = await request(`/api/tasks?project=${encodeURIComponent(project)}&page_size=100&page=${page++}&include=id,updated_at,total_annotations,cancelled_annotations`, project, signal); // LIVE: 10 KB / ~1 s per page instead of 109 KB / 5-10 s
        const items = Array.isArray(data) ? data : (data.tasks || data.results);
        if (!Array.isArray(items)) throw { kind: 'network' };
        const compact = items.map(({ id, project: taskProject, updated_at, total_annotations, cancelled_annotations }) => ({ id, project: taskProject ?? project, updated_at, total_annotations, cancelled_annotations }));
        all.push(...compact); onPage(compact, Number.isFinite(data.total) ? data.total : null);
        // LIVE: a page past the end answers 404 'Invalid page', so stop at total when the server gives it.
        if (items.length < 100 || (Number.isFinite(data.total) && all.length >= data.total)) return all;
      }
    }
    return { base, whoami: signal => request('/api/current-user/whoami', undefined, signal), projects, listTasks, taskDetail: (id, project, signal) => request(`/api/tasks/${encodeURIComponent(id)}`, project, signal) };
  }
  const api = { createApi };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { globalThis.CinnamonBoost = globalThis.CinnamonBoost || {}; globalThis.CinnamonBoost.reportApi = api; }
})();
