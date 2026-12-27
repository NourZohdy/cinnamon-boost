(() => {
  const rowSelector = '.lsf-table__row-wrapper';
  const toolbarSelector = '.lsf-tab-panel';
  // The editor and its wave tooltip never hold list rows, and the tooltip changes on every mouse move.
  const editorSelector = '.lsf-main-view__annotation, body > span[id^="tooltip-"]';
  const holdLimit = 6;
  const deepHoldLimit = 3;
  const minute = 60_000;
  const deepCooldown = 15 * minute;
  const deepDescription = 'Rechecks hold for every task. Takes a few minutes; available once every 15 minutes.';
  const retryDelay = 15 * 1000;
  const writeDelay = 1000;
  const sourceUpdateDelay = 1000;
  const requestOptions = { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
  const stateLabels = { all: 'All', available: 'Available', done: 'Done', hold: 'On hold', review: 'Review', checking: 'Checking' };
  const chipStates = ['all', 'available', 'done', 'hold', 'review'];
  const bubbleStates = ['done', 'review', 'hold', 'available'];

  function dataView({ pathname, search }) {
    const project = pathname.match(/^\/cinnamon\/projects\/(\d+)\/data\/?$/)?.[1];
    if (!project) return null;
    const params = new URLSearchParams(search);
    const tab = params.get('tab');
    return { pathname, project, tab, labeling: params.has('task'), key: `so-view-v2:${project}:${tab ?? ''}` };
  }

  function fiberTaskId(row) {
    if (!row) return;
    try {
      const key = Object.getOwnPropertyNames(row).find(name => name.startsWith('__reactFiber$'));
      if (!key) return;
      let fiber = row[key];
      for (let depth = 0; fiber && depth < 6; depth++, fiber = fiber.return) {
        const props = fiber.memoizedProps;
        for (const task of [props?.data, props?.row, props?.item]) {
          if (task && typeof task === 'object' && Number.isInteger(task.id)) return String(task.id);
        }
      }
    } catch (_) { /* The row may not have readable React internals. */ }
  }

  function parseSource(fileName) {
    const match = fileName.match(/^(.+?)__([A-Z0-9_]+?)__/);
    return { videoId: match?.[1] ?? null, category: match?.[2] ?? 'Other' };
  }

  const categoryValue = category => 'category:' + category;
  const videoValue = (category, videoId) => `video:${category}:${videoId}`;

  function taskState(task, hold) {
    const annotations = task.total_annotations ?? 0;
    if (task.count >= 2 || annotations >= 2) return 'review';
    if (annotations === 1) return 'done';
    if (hold === true) return 'hold';
    if (hold === false) return 'available';
    return 'checking';
  }

  const emptyCounts = () => ({ all: 0, available: 0, done: 0, hold: 0, review: 0, checking: 0 });

  function countTask(current, task, state, previous) {
    const { category, videoId } = task;
    const categoryKey = categoryValue(category);
    if (!current.sources.has(categoryKey)) {
      current.sources.set(categoryKey, { name: category, counts: emptyCounts(), videos: new Map() });
    }
    const group = current.sources.get(categoryKey);
    const counts = [current.sources.get('').counts, group.counts];
    if (videoId !== null) {
      const key = videoValue(category, videoId);
      if (!group.videos.has(videoId)) {
        const video = { counts: emptyCounts() };
        group.videos.set(videoId, video);
        current.sources.set(key, video);
      }
      counts.push(group.videos.get(videoId).counts);
    }
    for (const count of counts) {
      if (previous) count[previous]--;
      else count.all++;
      count[state]++;
    }
    current.states.set(task.id, state);
  }

  function taskCount(task) {
    return Array.isArray(task.annotators)
      ? new Set(task.annotators.map(String)).size
      : 0;
  }

  async function fetchTasks(window, view) {
    const tasks = new Map();
    const pageSize = 100;
    const query = new URLSearchParams({ project: view.project });
    if (view.tab !== null) query.set('view', view.tab);
    query.set('page_size', pageSize);
    let total;
    for (let page = 1; page === 1 || (page - 1) * pageSize < total; page++) {
      query.set('page', page);
      const response = await window.fetch('/cinnamon/api/tasks?' + query, { ...requestOptions, signal: view.controller.signal });
      if (!response.ok) throw new Error('Task list request failed');
      const result = await response.json();
      if (!Array.isArray(result.tasks) || !Number.isInteger(result.total) || result.total < 0) {
        throw new Error('Invalid task list');
      }
      total = result.total;
      for (const task of result.tasks) {
        const id = String(task.id);
        if (!/^\d+$/.test(id)) continue;
        const fileName = String(task.data?.file_name ?? '');
        tasks.set(id, { id, fileName, ...parseSource(fileName), count: taskCount(task), total_annotations: task.total_annotations ?? 0 });
      }
      if (!result.tasks.length || view.controller.signal.aborted) break;
    }
    return tasks;
  }

  function reconcile(wrapper, cell, id, marks, held, task, compact = false) {
    const review = task && taskState(task, held) === 'review';
    const marked = Boolean(cell && (held || review));
    wrapper.classList.toggle('so-marks-compact', marked && compact);
    wrapper.classList.toggle('so-hold-row', marked && held);
    wrapper.classList.toggle('so-multi-row', marked && Boolean(review));
    if (!marked) {
      marks?.remove();
      delete wrapper.dataset.soListMarks;
      return;
    }
    const key = [id, held, review ? task.count : '', review ? task.total_annotations : ''].join(':');
    if (wrapper.dataset.soListMarks === key && marks?.parentElement === cell) return;
    marks?.remove();
    wrapper.dataset.soListMarks = key;
    const badges = wrapper.ownerDocument.createElement('span');
    badges.className = 'so-list-marks';
    function add(className, label, title) {
      const badge = wrapper.ownerDocument.createElement('span');
      badge.className = className;
      badge.textContent = label;
      if (title) badge.title = title;
      badges.append(badge);
    }
    if (held) add('so-hold-pill', 'On hold');
    if (review) add('so-multi-pill', 'Review', `${task.count} annotator${task.count === 1 ? '' : 's'} · ${task.total_annotations ?? 0} annotation${task.total_annotations === 1 ? '' : 's'}`);
    cell.append(badges);
  }

  window.CinnamonBoost.features.hold = { start({ window, document, scheduler }) {
    const projects = new Map();
    const views = new Map();
    const inFlight = new Set();
    const host = document.createElement('div');
    host.className = 'so-find-host';
    function button(label) {
      const element = document.createElement('button');
      element.type = 'button';
      element.textContent = label;
      return element;
    }
    const trigger = button('Find');
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'so-find-panel');
    trigger.setAttribute('aria-expanded', 'false');
    host.append(trigger);

    let view, scan;
    const observer = new window.MutationObserver(records => {
      if (records.some(({ target }) => !host.contains(target) && !scan?.panel.contains(target)
        && !(target.closest ? target : target.parentElement)?.closest(editorSelector))) sync();
    });

    function readCache(key) {
      try {
        return JSON.parse(window.localStorage.getItem(key));
      } catch (_) {
        return null;
      }
    }

    function writeCache(key, value) {
      try {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, JSON.stringify(value));
      } catch (_) { /* Keep the in-memory cache. */ }
    }

    function readHolds(key) {
      return Object.entries(readCache(key) ?? {}).filter(([id, entry]) =>
        /^\d+$/.test(id) && Array.isArray(entry) && (entry[0] === 0 || entry[0] === 1)
        && Number.isFinite(entry[1]));
    }

    function projectCache(project) {
      if (!projects.has(project)) {
        const key = 'so-hold:' + project;
        const statuses = new Map(readHolds(key).map(([id, [hold, checkedAt]]) => [id, { hold: Boolean(hold), checkedAt }]));
        projects.set(project, {
          key, deepKey: 'so-hold-deep:' + project, statuses, changes: new Map(), requests: new Map(), retries: new Map(),
        });
      }
      return projects.get(project);
    }

    function flushHolds(cache) {
      window.clearTimeout(cache.writeTimer);
      cache.writeTimer = undefined;
      if (!cache.changes.size) return;
      // Merge only changed IDs so another tab's checks for other tasks survive.
      const saved = new Map(readHolds(cache.key));
      for (const [id, status] of cache.changes) {
        if (!status) saved.delete(id);
        else if (!(saved.get(id)?.[1] > status.checkedAt)) {
          saved.set(id, [Number(status.hold), status.checkedAt]);
        }
      }
      writeCache(cache.key, Object.fromEntries(saved));
      cache.changes.clear();
    }

    async function checkHold(cache, id) {
      const controller = new window.AbortController();
      cache.requests.set(id, controller);
      inFlight.add(controller);
      let status;
      try {
        const response = await window.fetch('/cinnamon/security/ui-policy?hold_task=' + id, { ...requestOptions, signal: controller.signal });
        if (!response.ok) throw new Error('Hold status request failed');
        const { hold } = await response.json();
        if (typeof hold !== 'boolean') throw new Error('Invalid hold status');
        status = { hold, checkedAt: Date.now() };
      } catch (_) { /* Retry failed checks without storing a result. */ }
      if (controller.signal.aborted) return;
      if (status) {
        cache.retries.delete(id);
        cache.statuses.set(id, status);
        cache.changes.set(id, status);
        cache.writeTimer ??= window.setTimeout(() => flushHolds(cache), writeDelay);
      } else {
        cache.retries.set(id, Date.now() + retryDelay);
      }
      cache.requests.delete(id);
      inFlight.delete(controller);
      sync(cache, id);
      if (!cache.requests.size) flushHolds(cache);
    }

    function makeView({ pathname, project, tab, key }) {
      let snapshot = views.get(key);
      if (!snapshot) {
        const saved = readCache(key);
        if (Number.isFinite(saved?.fetchedAt) && Array.isArray(saved.tasks)
          && saved.tasks.every(task => typeof task?.id === 'string' && /^\d+$/.test(task.id)
            && typeof task.fileName === 'string' && typeof task.category === 'string'
            && (task.videoId === null || typeof task.videoId === 'string')
            && Number.isInteger(task.count) && task.count >= 0)) {
          snapshot = { fetchedAt: saved.fetchedAt, tasks: new Map(saved.tasks.map(task => [task.id, task])) };
        }
      }
      return { pathname, project, tab, key, ...snapshot, cache: projectCache(project), controller: new window.AbortController() };
    }

    function loadView(current, labeling = false) {
      if (current.loading) return current.loading;
      if (labeling && current.tasks) return current.tasks;
      const total = labeling ? undefined : window.DM?.taskStore?.total;
      const mismatch = Number.isFinite(total) && total !== current.tasks?.size;
      if (current.tasks && (!mismatch || current.checkedTotal === total)) {
        if (!mismatch) current.checkedTotal = undefined;
        return current.tasks;
      }
      if (current.retryAt > Date.now()) return current.tasks ?? null;
      current.loading = fetchTasks(window, current).then(tasks => {
        if (current.controller.signal.aborted) return null;
        if (current.deep && !current.tasks) invalidateHolds(current.cache, tasks.keys());
        // A successful fetch can still disagree with the SPA's count. Only retry for a new count.
        current.checkedTotal = total;
        current.tasks = tasks;
        current.fetchedAt = Date.now();
        views.set(current.key, { tasks, fetchedAt: current.fetchedAt });
        writeCache(current.key, { tasks: [...tasks.values()], fetchedAt: current.fetchedAt });
        return tasks;
      }, () => {
        current.retryAt = Date.now() + retryDelay;
        return current.tasks ?? null;
      }).finally(() => {
        current.loading = null;
        if (current !== view) return;
        if (scan?.view === current && scan.tasks && scan.tasks !== current.tasks) showTasks(scan, current.tasks);
        sync();
      });
      return current.loading;
    }

    function positionFinder() {
      if (host.classList.contains('so-find-fixed')) {
        const table = document.querySelector('.lsf-table') ?? document.querySelector(rowSelector);
        const rect = table?.getBoundingClientRect();
        if (rect?.width) {
          host.style.setProperty('--so-geo-top', Math.max(8, rect.top - 34) + 'px');
          host.style.setProperty('--so-geo-right', Math.max(8, window.innerWidth - rect.right) + 'px');
        } else {
          host.removeAttribute('style');
        }
      }
      if (scan) {
        const rect = trigger.getBoundingClientRect();
        const top = Math.max(8, rect.bottom + 8);
        scan.panel.style.setProperty('--so-geo-top', top + 'px');
        scan.panel.style.setProperty('--so-geo-right', Math.max(8, window.innerWidth - rect.right) + 'px');
      }
    }

    function closeFinder(restoreFocus) {
      if (!scan) return;
      window.clearTimeout(scan.sourceTimer);
      window.clearTimeout(scan.cooldownTimer);
      scan.panel.remove();
      scan = null;
      trigger.setAttribute('aria-expanded', 'false');
      if (restoreFocus) trigger.focus();
    }

    function matchesSource(current, task) {
      return !current.source || current.source === categoryValue(task.category)
        || (task.videoId !== null && current.source === videoValue(task.category, task.videoId));
    }

    function updateChips(current) {
      const counts = current.tasks && current.sources.get(current.source)?.counts;
      for (const [state, chip] of current.chips) {
        const label = `${stateLabels[state]} (${counts?.[state] ?? 0})`;
        if (chip.textContent !== label) chip.textContent = label;
        chip.setAttribute('aria-pressed', String(state === current.filter));
      }
    }

    function filterResults(current) {
      current.list.replaceChildren();
      current.stateLabels.clear();
      for (const task of current.tasks?.values() ?? []) {
        const state = current.states.get(task.id);
        if (matchesSource(current, task) && (current.filter === 'all' || current.filter === state)) {
          appendResult(current, task, state);
        }
      }
      updateChips(current);
    }

    function labelResult(label, state) {
      label.dataset.soState = state;
      label.textContent = stateLabels[state];
    }

    function appendResult(scan, task, state) {
      const link = document.createElement('a');
      const params = new URLSearchParams();
      if (scan.view.tab !== null) params.set('tab', scan.view.tab);
      params.set('task', task.id);
      link.href = scan.view.pathname + '?' + params;
      link.title = task.fileName;
      link.addEventListener('click', event => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        if (typeof window.DM?.setTask === 'function') {
          try { window.DM.setTask({ taskID: Number(task.id) }); } catch (_) { return; }
        } else {
          window.location.assign(link.href);
        }
        closeFinder(false);
      });
      const id = document.createElement('strong');
      id.textContent = task.id;
      link.append(id);
      if (task.fileName) {
        const name = document.createElement('span');
        name.className = 'so-find-name';
        name.textContent = ' · ' + task.fileName;
        link.append(name);
      }
      if (scan.filter === 'all') {
        const label = document.createElement('span');
        label.className = 'so-find-task-state';
        labelResult(label, state);
        link.append(label);
        scan.stateLabels.set(task.id, label);
      }
      const item = document.createElement('li');
      item.append(link);
      scan.list.append(item);
    }

    function renderMarks(entry) {
      const { counts, marks, row } = entry;
      const complete = counts.all > 0 && counts.done + counts.review === counts.all;
      const held = counts.available === 0 && counts.checking === 0 && counts.hold > 0;
      const mark = complete ? 'complete' : held ? 'hold' : '';
      const key = mark + ':' + bubbleStates.map(state => counts[state]).join(':');
      if (entry.markKey === key) return;
      entry.markKey = key;
      row.dataset.soSourceMark = mark;
      marks.replaceChildren();
      if (mark) {
        const label = document.createElement('span');
        label.dataset.soState = complete ? 'done' : 'hold';
        label.textContent = complete ? 'complete' : 'on hold';
        marks.append(label);
      }
      for (const state of bubbleStates) {
        // A marked source still shows its review count: those tasks need a second look.
        if (!counts[state] || (mark && state !== 'review')) continue;
        const bubble = document.createElement('span');
        bubble.className = 'so-find-bubble';
        bubble.dataset.soState = state;
        bubble.textContent = counts[state];
        bubble.title = `${counts[state]} ${state === 'hold' ? 'on hold' : state}`;
        bubble.setAttribute('aria-label', bubble.title);
        bubble.setAttribute('role', 'img');
        marks.append(bubble);
      }
    }

    function createSourcePicker(onSelect) {
      const element = document.createElement('div');
      element.className = 'so-find-source';
      const caption = document.createElement('span');
      caption.id = 'so-find-source-label';
      caption.textContent = 'Source';
      const toggle = button('All sources');
      toggle.id = 'so-find-source-button';
      toggle.setAttribute('aria-labelledby', caption.id + ' ' + toggle.id);
      toggle.setAttribute('aria-haspopup', 'tree');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.disabled = true;
      const tree = document.createElement('div');
      tree.id = 'so-find-source-tree';
      tree.setAttribute('role', 'tree');
      tree.setAttribute('aria-labelledby', caption.id);
      tree.hidden = true;
      toggle.setAttribute('aria-controls', tree.id);
      element.append(caption, toggle, tree);

      const items = new Map();
      const expanded = new Set();
      let renderedSources, selected, focused;

      function focusItem(entry) {
        if (focused) focused.item.tabIndex = -1;
        focused = entry;
        entry.item.tabIndex = 0;
        entry.item.focus({ preventScroll: true });
      }

      function expand(entry, open) {
        entry.group.hidden = !open;
        entry.item.setAttribute('aria-expanded', String(open));
        entry.chevron.textContent = open ? '▾' : '▸';
        entry.chevron.title = open ? 'Collapse videos' : 'Expand videos';
        if (open) expanded.add(entry.value);
        else expanded.delete(entry.value);
      }

      function close() {
        if (tree.hidden) return false;
        tree.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        toggle.focus();
        return true;
      }

      function select(entry) {
        onSelect(entry.value);
        close();
      }

      function addItem(container, value, text, counts, parent, hasVideos) {
        const item = document.createElement('div');
        item.setAttribute('role', 'treeitem');
        item.dataset.soSource = value;
        item.tabIndex = -1;
        const row = document.createElement('div');
        row.className = 'so-find-source-row';
        const label = document.createElement('span');
        label.id = 'so-find-source-item-' + items.size;
        label.className = 'so-find-source-label';
        const name = document.createElement('span');
        name.className = 'so-find-source-name';
        name.textContent = text;
        const noMatches = document.createElement('span');
        noMatches.textContent = ' (no matches)';
        noMatches.hidden = true;
        const marks = document.createElement('span');
        marks.className = 'so-find-source-marks';
        label.append(name, noMatches, marks);
        item.setAttribute('aria-labelledby', label.id);
        item.append(row);
        const entry = { value, item, row, label, noMatches, marks, counts, parent };
        if (hasVideos) {
          const chevron = document.createElement('span');
          chevron.className = 'so-find-source-chevron';
          chevron.setAttribute('aria-hidden', 'true');
          row.append(chevron);
          const group = document.createElement('div');
          group.setAttribute('role', 'group');
          item.append(group);
          Object.assign(entry, { chevron, group });
          expand(entry, expanded.has(value));
        }
        row.append(label);
        row.addEventListener('click', event => {
          if (event.target === entry.chevron) {
            focusItem(entry);
            expand(entry, entry.group.hidden);
          } else select(entry);
        });
        container.append(item);
        items.set(value, entry);
        return entry;
      }

      toggle.addEventListener('click', () => {
        if (close()) return;
        tree.hidden = false;
        toggle.setAttribute('aria-expanded', 'true');
        if (selected.parent) expand(selected.parent, true);
        focusItem(selected);
        selected.item.scrollIntoView?.({ block: 'nearest' });
      });

      tree.addEventListener('keydown', event => {
        if (!focused) return;
        const visible = [...tree.querySelectorAll('[role="treeitem"]')].filter(item => !item.closest('[hidden]'));
        const index = visible.indexOf(focused.item);
        switch (event.key) {
        case 'ArrowUp':
          focusItem(items.get(visible[index - 1]?.dataset.soSource) ?? focused);
          break;
        case 'ArrowDown':
          focusItem(items.get(visible[index + 1]?.dataset.soSource) ?? focused);
          break;
        case 'ArrowLeft':
          if (focused.group && !focused.group.hidden) expand(focused, false);
          else if (focused.parent) focusItem(focused.parent);
          break;
        case 'ArrowRight':
          if (focused.group?.hidden) expand(focused, true);
          else if (focused.group && focused.group.contains(visible[index + 1])) {
            focusItem(items.get(visible[index + 1].dataset.soSource));
          }
          break;
        case 'Enter':
        case ' ':
          select(focused);
          break;
        default:
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        focused.item.scrollIntoView?.({ block: 'nearest' });
      });

      function update(sources, value, state, updateMarks) {
        const scrollTop = tree.scrollTop;
        const restore = tree.contains(document.activeElement) ? focused : null;
        if (sources !== renderedSources) {
          tree.replaceChildren();
          focused = null;
          items.clear();
          addItem(tree, '', 'All sources', sources.get('').counts);
          const categories = [...sources.values()].filter(source => source.videos);
          categories.sort((a, b) => a.name.localeCompare(b.name));
          for (const { name, counts, videos } of categories) {
            const label = name.toLowerCase().replaceAll('_', ' ').replace(/\b[a-z]/g, letter => letter.toUpperCase());
            const entry = addItem(tree, categoryValue(name), `${label} (${counts.all})`, counts, null, videos.size > 0);
            for (const [id, video] of videos) {
              addItem(entry.group, videoValue(name, id), `${id} (${video.counts.all})`, video.counts, entry);
            }
          }
          toggle.disabled = false;
          renderedSources = sources;
        }
        selected = items.get(value) ?? items.get('');
        for (const entry of items.values()) {
          const { item, counts, noMatches, group } = entry;
          const matches = state === 'all' || counts[state] > 0;
          item.hidden = Boolean(entry.value && !matches && entry !== selected && entry !== selected.parent);
          noMatches.hidden = entry !== selected || !entry.value || matches;
          item.setAttribute('aria-selected', String(entry === selected));
          if (updateMarks) renderMarks(entry);
          if (!group) continue;
          const videos = [...group.children].map(child => items.get(child.dataset.soSource));
          const order = entry => entry === selected && entry.counts[state] === 0 ? Infinity : entry.counts[state];
          videos.sort((a, b) => order(b) - order(a) || a.value.localeCompare(b.value));
          let next = null;
          for (const video of videos.reverse()) {
            const child = video.item;
            // Move siblings around the focused row so sorting keeps DOM focus.
            if (child !== document.activeElement && child.nextElementSibling !== next) group.insertBefore(child, next);
            next = child;
          }
        }
        if (restore) {
          let target = items.get(restore.value);
          if (!target || target.item.closest('[hidden]')) target = items.get(restore.parent?.value);
          if (!target || target.item.closest('[hidden]')) target = selected;
          if (target.item !== document.activeElement) focusItem(target);
        }
        tree.scrollTop = scrollTop;
        const label = selected.label.cloneNode(true);
        label.removeAttribute('id');
        if (!toggle.firstElementChild?.isEqualNode(label)) toggle.replaceChildren(label);
        return selected.value;
      }

      return { element, update, close };
    }

    function updateSourceOptions(current) {
      current.sourceTimer = undefined;
      current.sourceUpdatedAt = Date.now();
      current.sourcesDirty = false;
      current.source = current.picker.update(current.sources, current.source, current.filter, true);
    }

    function scheduleSourceOptions(current) {
      if (!current.sourcesDirty || current.sourceTimer !== undefined) return;
      const delay = (current.sourceUpdatedAt ?? -Infinity) + sourceUpdateDelay - Date.now();
      if (delay > 0) current.sourceTimer = window.setTimeout(() => updateSourceOptions(current), delay);
      else updateSourceOptions(current);
    }

    function recordHold(id, task, status) {
      scan.pending.delete(id);
      if (!status) scan.errors.add(id);
      else {
        scan.updatedAt = Math.min(scan.updatedAt, status.checkedAt);
        const state = taskState(task, status.hold);
        const previous = scan.states.get(id);
        if (state !== previous) {
          countTask(scan, task, state, previous);
          scan.sourcesDirty = true;
          if (matchesSource(scan, task)) {
            if (scan.filter === 'all') labelResult(scan.stateLabels.get(id), state);
            else if (scan.filter === state) appendResult(scan, task, state);
            updateChips(scan);
          }
        }
      }
    }

    function scanHolds(now, finishedId, limit) {
      if (!scan?.pending) return;
      const { cache } = scan.view;
      for (const id of scan.errors) {
        if (cache.retries.get(id) > now) continue;
        scan.errors.delete(id);
        scan.pending.set(id, scan.tasks.get(id));
      }
      const finished = scan.pending.get(finishedId);
      if (finished) recordHold(finishedId, finished, cache.statuses.get(finishedId));
      for (const [id, task] of scan.pending) {
        if (inFlight.size >= limit) break;
        const status = cache.statuses.get(id);
        if (status) {
          recordHold(id, task, status);
        } else if (cache.retries.get(id) > now) {
          recordHold(id, task);
        } else if (!cache.requests.has(id)) {
          checkHold(cache, id);
        }
      }
      scheduleSourceOptions(scan);
      updateProgress();
    }

    function updateProgress() {
      const checked = scan.total - scan.pending.size;
      const ago = time => {
        const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000));
        const days = Math.floor(minutes / 1440);
        return days > 1 ? days + ' days ago' : days === 1 ? '1 day ago'
          : minutes >= 60 ? Math.floor(minutes / 60) + ' h ago' : minutes ? minutes + ' min ago' : 'just now';
      };
      // Two ages: Refresh renews the file list but keeps saved hold results.
      const files = ago(scan.view.fetchedAt ?? scan.updatedAt), holds = ago(scan.updatedAt);
      const age = files === holds ? 'updated ' + files : 'files updated ' + files + ' · hold checked ' + holds;
      const checkedMessage = scan.pending.size
        ? 'Checking hold ' + checked + ' / ' + scan.total
        : 'Checked ' + checked + ' / ' + scan.total + (scan.errors.size ? ' · ' + scan.errors.size + ' unavailable' : '');
      const message = (scan.total ? checkedMessage : 'No tasks in this view') + ' · ' + age;
      if (scan.progress.textContent !== message) scan.progress.textContent = message;
      if (!scan.pending.size && !scan.cancel.hidden) {
        flushHolds(scan.view.cache);
        if (document.activeElement === scan.cancel) scan.chips.get(scan.filter).focus();
        scan.cancel.hidden = true;
      }
      if (scan.view.deep && !scan.pending.size) {
        scan.refresh.disabled = false;
        if (!scan.errors.size) scan.view.deep = false;
      }
    }

    function showTasks(current, tasks) {
      if (current.tasks) clearResults(current);
      current.tasks = tasks;
      current.total = tasks.size;
      current.updatedAt = current.view.fetchedAt;
      current.pending = new Map(tasks);
      current.sources = new Map([['', { counts: emptyCounts() }]]);
      const now = Date.now();
      for (const [id, task] of tasks) {
        const status = current.view.cache.statuses.get(id);
        countTask(current, task, taskState(task, status?.hold));
        if (status) recordHold(id, task, status);
        else if (current.view.cache.retries.get(id) > now) recordHold(id, task);
      }
      updateSourceOptions(current);
      filterResults(current);
    }

    async function fillFinder(current) {
      const tasks = current.view.tasks ?? await loadView(current.view);
      if (scan !== current) return;
      current.loading = false;
      current.refresh.disabled = Boolean(tasks && current.view.deep);
      updateDeepButton(current);
      if (!tasks) {
        current.progress.textContent = 'Could not load tasks';
        if (document.activeElement === current.cancel) current.chips.get(current.filter).focus();
        current.cancel.hidden = true;
        return;
      }
      showTasks(current, tasks);
      sync();
    }

    function clearResults(current) {
      current.errors.clear();
      window.clearTimeout(current.sourceTimer);
      current.sourceTimer = undefined;
      current.states.clear();
      current.stateLabels.clear();
      current.list.replaceChildren();
      updateChips(current);
    }

    function invalidateHolds(cache, ids) {
      for (const id of ids) {
        const request = cache.requests.get(id);
        if (request) {
          request.abort();
          cache.requests.delete(id);
          inFlight.delete(request);
        }
        cache.statuses.delete(id);
        cache.retries.delete(id);
        cache.changes.set(id, null);
      }
      flushHolds(cache);
    }

    function cooldownRemaining(cache) {
      const saved = readCache(cache.deepKey);
      const started = Math.max(Number.isFinite(saved) ? saved : -Infinity, cache.deepStarted ?? -Infinity);
      return started + deepCooldown - Date.now();
    }

    function updateDeepButton(current) {
      window.clearTimeout(current.cooldownTimer);
      const remaining = cooldownRemaining(current.view.cache);
      const cooling = remaining > 0;
      const deep = current.deepRefresh;
      deep.disabled = cooling || current.loading;
      deep.setAttribute('aria-disabled', String(deep.disabled));
      let title = deepDescription;
      if (cooling) {
        const minutes = Math.ceil(remaining / minute);
        const hours = Math.floor(minutes / 60);
        const remainder = minutes % 60;
        const duration = [hours && hours + ' h', remainder && remainder + ' min'].filter(Boolean).join(' ');
        title = 'Available again in ' + duration;
        current.cooldownTimer = window.setTimeout(() => updateDeepButton(current), remaining % minute || minute);
      }
      if (deep.title !== title) {
        deep.title = title;
        deep.setAttribute('aria-description', title);
      }
    }

    function refreshFinder(deep) {
      const current = scan;
      const { cache, key, tasks, controller } = current.view;
      if (deep) {
        if (cooldownRemaining(cache) > 0) {
          updateDeepButton(current);
          return;
        }
        cache.deepStarted = Date.now();
        writeCache(cache.deepKey, cache.deepStarted);
        invalidateHolds(cache, tasks?.keys() ?? []);
      }
      controller.abort();
      views.delete(key);
      writeCache(key, null);
      view = current.view = makeView(current.view);
      view.deep = deep;
      current.tasks = null;
      current.pending = null;
      clearResults(current);
      current.picker.close();
      current.progress.textContent = 'Loading tasks…';
      current.cancel.hidden = false;
      current.loading = true;
      current.refresh.disabled = true;
      updateDeepButton(current);
      fillFinder(current);
      sync();
    }

    function openFinder() {
      sync();
      const route = dataView(window.location);
      if (!route || route.labeling) return;
      const panel = document.createElement('section');
      panel.className = 'so-find-panel';
      panel.id = 'so-find-panel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-label', 'Find tasks in this view');

      const sourceKey = `so-find-source:${view.project}:${view.tab ?? ''}`;
      const savedSource = readCache(sourceKey);
      const filterKey = `so-find-filter:${view.project}:${view.tab ?? ''}`;
      const savedFilter = readCache(filterKey);
      const picker = createSourcePicker(source => {
        current.source = picker.update(current.sources, source, current.filter, false);
        writeCache(sourceKey, source || null);
        filterResults(current);
      });

      const filters = document.createElement('div');
      filters.className = 'so-find-filters';
      filters.setAttribute('role', 'group');
      filters.setAttribute('aria-label', 'Task state');
      const chips = new Map(chipStates.map(state => {
        const chip = button('');
        chip.dataset.soFilter = state;
        chip.addEventListener('click', () => {
          current.filter = state;
          writeCache(filterKey, state);
          if (current.tasks) picker.update(current.sources, current.source, state, false);
          filterResults(current);
          chip.focus();
        });
        filters.append(chip);
        return [state, chip];
      }));

      const statusBar = document.createElement('div');
      statusBar.className = 'so-find-status';
      const progress = document.createElement('span');
      progress.setAttribute('role', 'status');
      progress.textContent = 'Loading tasks…';
      const cancel = button('Cancel');
      cancel.addEventListener('click', () => closeFinder(true));
      const refresh = button('Refresh');
      refresh.className = 'so-find-refresh';
      refresh.title = 'Updates done, review and new files. Keeps saved hold results.';
      refresh.setAttribute('aria-description', refresh.title);
      refresh.disabled = true;
      refresh.addEventListener('click', () => refreshFinder(false));
      const deepRefresh = button('Deep refresh');
      deepRefresh.className = 'so-find-deep-refresh';
      deepRefresh.addEventListener('click', () => refreshFinder(true));
      statusBar.append(progress, cancel, refresh, deepRefresh);
      const results = document.createElement('div');
      results.id = 'so-find-results';
      results.setAttribute('role', 'region');
      results.setAttribute('aria-label', 'Matching tasks');
      results.tabIndex = 0;
      const list = document.createElement('ul');
      results.append(list);
      panel.append(picker.element, filters, statusBar, results);

      const current = scan = {
        view, panel, chips, list, progress, cancel, refresh, deepRefresh, picker, errors: new Set(),
        loading: true,
        states: new Map(), stateLabels: new Map(),
        source: typeof savedSource === 'string' ? savedSource : '',
        filter: chips.has(savedFilter) ? savedFilter : 'all',
      };
      document.body.append(panel);
      trigger.setAttribute('aria-expanded', 'true');
      positionFinder();
      updateChips(current);
      chips.get(current.filter).focus();

      updateDeepButton(current);
      fillFinder(current);
    }

    trigger.addEventListener('click', () => {
      if (scan) closeFinder(true);
      else openFinder();
    });
    document.addEventListener('click', event => {
      if (!scan) return;
      if (!host.contains(event.target) && !scan.panel.contains(event.target)) closeFinder(false);
      else if (!scan.picker.element.contains(event.target)) scan.picker.close();
    }, true);
    document.addEventListener('keydown', event => {
      if (scan && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!scan.picker.close()) closeFinder(true);
      }
    }, true);
    window.addEventListener('pagehide', () => {
      for (const cache of projects.values()) flushHolds(cache);
    });
    window.addEventListener('storage', event => {
      if (scan && (event.key === scan.view.cache.deepKey || event.key === null)) updateDeepButton(scan);
    });

    function sync(finishedCache, finishedId) {
      const route = dataView(window.location);
      if (!route) {
        view?.controller.abort();
        view = null;
        observer.disconnect();
        closeFinder(false);
        host.remove();
        for (const wrapper of document.querySelectorAll('[data-so-list-marks]')) {
          reconcile(wrapper, null, null, wrapper.querySelector('.so-list-marks'), false);
        }
        return;
      }
      if (route.key !== view?.key) {
        view?.controller.abort();
        closeFinder(false);
        view = makeView(route);
      }
      observer.observe(document.body, { subtree: true, childList: true, characterData: true });
      if (route.labeling) {
        closeFinder(false);
        host.remove();
      } else {
        const toolbar = document.querySelector(toolbarSelector);
        const target = toolbar ?? document.body;
        host.classList.toggle('so-find-fixed', !toolbar);
        if (host.parentElement !== target) target.append(host);
        positionFinder();
      }

      const now = Date.now();
      const limit = scan?.view.deep ? deepHoldLimit : holdLimit;
      const wrappers = document.querySelectorAll(rowSelector);
      for (const wrapper of wrappers) {
        const row = wrapper.querySelector('.lsf-table-row[data-testid="table-row"]');
        const marks = wrapper.querySelector('.so-list-marks');
        let id = fiberTaskId(row);
        let cell;
        if (route.labeling) {
          cell = row?.querySelector('.lsf-select-row + .lsf-table__cell');
        } else {
          const cells = row?.querySelectorAll('.lsf-table__cell') ?? [];
          for (const candidate of cells) {
            const value = [...candidate.childNodes].filter(node => node !== marks).map(node => node.textContent).join('').trim();
            if (id === undefined ? !/^\d+$/.test(value) : value !== id) continue;
            cell = candidate;
            id ??= value;
            break;
          }
          cell ??= row?.querySelector('.lsf-table__cell:not(.lsf-select-row)');
        }
        const status = id && view.cache.statuses.get(id);
        reconcile(wrapper, cell, id, marks, status?.hold === true, view.tasks?.get(id), route.labeling);
        if (id && !status && (!view.deep || view.tasks) && !(view.cache.retries.get(id) > now)
          && inFlight.size < limit && !view.cache.requests.has(id)) {
          checkHold(view.cache, id);
        }
      }
      if (wrappers.length || scan?.tasks) loadView(view, route.labeling);
      scanHolds(now, finishedCache === view.cache ? finishedId : undefined, limit);
    }

    scheduler.onPoll(9, () => sync());
    sync();
  } };
})();
