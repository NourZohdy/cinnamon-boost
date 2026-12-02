(() => {
  // Network optimizer for annotation.dlnlp.ai (HTTP/1.1, uncompressed server).
  // Throttles repetitive background polling and coalesces duplicate GET bursts
  // so the browser's 6 HTTP/1.1 connection slots stay free for active task media.
  const UI_POLICY_TTL_MS = 120000;   // 2 min (server script otherwise polls every 10 s)
  const DM_TIMER_TTL_MS = 120000;    // 2 min (LS otherwise polls 2x every ~20 s, 38 KB each)
  const PROJECT_TTL_MS = 60000;      // 1 min (coalesce 3x duplicate GET /api/projects/<id> on load)
  const STATIC_API_TTL_MS = 300000;  // 5 min (users, columns, ml, whoami, version, label_links)
  const TASK_LIST_TTL_MS = 30000;    // 30 s (avoid refetching 109 KB /api/tasks?page=... repeatedly)
  const TASK_DEDUP_TTL_MS = 15000;   // 15 s (coalesce duplicate GET /api/tasks/<id> on task open)
  const VIEWS_403_TTL_MS = 60000;    // 1 min (avoid retrying known 403 on /api/dm/views)

  function buildResponse(entry) {
    return new Response(entry.body.slice(0), {
      status: entry.status,
      statusText: entry.statusText,
      headers: new Headers(entry.headers),
    });
  }

  async function snapshotResponse(res) {
    const body = await res.clone().arrayBuffer();
    const headers = [];
    res.headers.forEach((v, k) => headers.push([k, v]));
    return { status: res.status, statusText: res.statusText, headers, body, at: Date.now() };
  }

  window.CinnamonBoost.features.network = {
    start(ctx) {
      const { window } = ctx;
      const nativeFetch = window.fetch;
      if (typeof nativeFetch !== 'function' || nativeFetch.__cbNetOpt) return {};

      const cache = new Map();     // key -> { status, statusText, headers, body, at }
      const inflight = new Map();  // key -> Promise<entry>

      function invalidateTasks() {
        for (const key of cache.keys()) {
          if (key.startsWith('task:') || key.startsWith('dm-timer:')) cache.delete(key);
        }
      }

      function classify(rawUrl, method) {
        if (method !== 'GET') return null;
        let parsed;
        try { parsed = new URL(rawUrl, window.location.href); } catch (_) { return null; }
        if (parsed.origin !== window.location.origin) return null;

        const p = parsed.pathname;
        if (p.endsWith('/security/ui-policy')) {
          return { key: 'ui-policy', ttl: UI_POLICY_TTL_MS, cacheOkOnly: true };
        }
        if (p.endsWith('/api/dm/project') && parsed.searchParams.get('interaction') === 'timer') {
          return { key: `dm-timer:${parsed.search}`, ttl: DM_TIMER_TTL_MS, cacheOkOnly: true };
        }
        if (/\/api\/projects\/\d+\/?$/.test(p) && !parsed.search) {
          const id = p.match(/\/api\/projects\/(\d+)/)[1];
          return { key: `project:${id}`, ttl: PROJECT_TTL_MS, cacheOkOnly: true };
        }
        if (
          p.endsWith('/api/current-user/whoami') ||
          p.endsWith('/api/version') ||
          p.endsWith('/api/users') ||
          p.endsWith('/api/dm/columns') ||
          p.endsWith('/api/ml') ||
          p.endsWith('/api/label_links')
        ) {
          return { key: `static:${p}${parsed.search}`, ttl: STATIC_API_TTL_MS, cacheOkOnly: true };
        }
        if (p.endsWith('/api/tasks') || p.endsWith('/api/tasks/')) {
          return { key: `task:list:${parsed.search}`, ttl: TASK_LIST_TTL_MS, cacheOkOnly: true };
        }
        if (/\/api\/tasks\/\d+\/?$/.test(p)) {
          const id = p.match(/\/api\/tasks\/(\d+)/)[1];
          return { key: `task:${id}`, ttl: TASK_DEDUP_TTL_MS, cacheOkOnly: true };
        }
        if (p.endsWith('/api/dm/views')) {
          return { key: `dm-views:${parsed.search}`, ttl: VIEWS_403_TTL_MS, cache403Only: true };
        }
        return null;
      }

      const wrappedFetch = function (...args) {
        const [input, options] = args;
        const req = typeof window.Request === 'function' && input instanceof window.Request ? input : null;
        const method = String(options?.method ?? req?.method ?? 'GET').toUpperCase();

        // Any mutating API call invalidates short-lived task/project caches immediately.
        if (method !== 'GET' && method !== 'HEAD') {
          invalidateTasks();
          return nativeFetch.apply(this, args);
        }

        const rawUrl = req ? req.url : String(input ?? '');
        const rule = classify(rawUrl, method);
        if (!rule) return nativeFetch.apply(this, args);

        const now = Date.now();
        const hit = cache.get(rule.key);
        if (hit && now - hit.at < rule.ttl) {
          return Promise.resolve(buildResponse(hit));
        }

        const pending = inflight.get(rule.key);
        if (pending) {
          return pending.then(entry => entry ? buildResponse(entry) : nativeFetch.apply(this, args));
        }

        const p = nativeFetch.apply(this, args).then(async res => {
          try {
            const shouldCache =
              (rule.cacheOkOnly && res.ok) ||
              (rule.cache403Only && res.status === 403);
            if (shouldCache) {
              const entry = await snapshotResponse(res);
              cache.set(rule.key, entry);
              return { res, entry };
            }
          } catch (_) {}
          return { res, entry: null };
        });

        const shared = p.then(
          ({ entry }) => entry,
          () => null,
        );
        inflight.set(rule.key, shared);
        shared.finally(() => {
          if (inflight.get(rule.key) === shared) inflight.delete(rule.key);
        });

        return p.then(({ res }) => res);
      };

      wrappedFetch.__cbNetOpt = true;
      window.fetch = wrappedFetch;
      return { invalidateTasks, clearCache: () => cache.clear() };
    },
  };
})();
