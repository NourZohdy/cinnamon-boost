(() => {
  function cacheKey({ base, userId, projects }) {
    return 'cinnamonBoost.report.cache:' + base + ':' + userId + ':' + [...projects].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).join(',');
  }
  const annotated = row => Number(row.total_annotations || 0) + Number(row.cancelled_annotations || 0) > 0;
  function plan(listed, cached) {
    const fetch = [], drop = [], keep = [], seen = new Set();
    for (const row of listed) {
      const id = String(row.id), previous = cached[id]; seen.add(id);
      if (!annotated(row)) { if (previous) drop.push(row.id); continue; }
      if (!previous || ['updated_at', 'total_annotations', 'cancelled_annotations'].some(key => row[key] !== previous[key])) fetch.push(row.id);
      else keep.push(row.id);
    }
    for (const id of Object.keys(cached)) if (!seen.has(id)) drop.push(id);
    return { fetch, drop, keep };
  }
  function apply(cached, listed, fetched) {
    const next = {};
    for (const row of listed) {
      if (!annotated(row)) continue;
      const id = String(row.id);
      if (Object.hasOwn(fetched, id)) next[id] = { updated_at: row.updated_at, total_annotations: row.total_annotations, cancelled_annotations: row.cancelled_annotations, records: fetched[id] };
      else if (Object.hasOwn(cached, id)) next[id] = cached[id];
    }
    return next;
  }
  const api = { cacheKey, plan, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { globalThis.CinnamonBoost = globalThis.CinnamonBoost || {}; globalThis.CinnamonBoost.reportCache = api; }
})();
