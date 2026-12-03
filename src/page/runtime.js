(() => {
  const ns = window.CinnamonBoost;
  const { isAliveNode, liveHtx } = ns.helpers;
  ns.createScheduler = (beforePass = () => {}, shouldRunFrame = () => true) => {
    const tick = new Map(), poll = new Map(), frame = new Map();
    const register = slots => (slot, fn) => {
      if (!Number.isFinite(slot) || slots.has(slot)) throw new Error('Invalid or duplicate scheduler slot: ' + slot);
      slots.set(slot, fn);
    };
    // One failing slot (e.g. a Label Studio node destroyed mid task switch) must not skip the other slots or,
    // in the frame loop, stop every later frame. Each distinct failure is reported once, not 30 times a second.
    const reported = new Set();
    const guard = (label, fn) => {
      try { return fn(); } catch (err) {
        const key = label + ':' + String(err?.message || err);
        if (!reported.has(key)) { reported.add(key); console.warn('[Cinnamon Boost] ' + label + ' failed:', err); }
      }
    };
    const run = (slots, kind) => {
      guard(kind + ' refresh', beforePass);
      [...slots.entries()].sort((a, b) => a[0] - b[0]).forEach(([slot, fn]) => guard(kind + ' slot ' + slot, fn));
    };
    let started = false;
    return { onTick: register(tick), onPoll: register(poll), onFrame: register(frame), start() {
      if (started) throw new Error('Scheduler already started');
      started = true;
      setInterval(() => run(tick, 'tick'), 500);
      const loop = () => { setTimeout(() => requestAnimationFrame(loop), 33); if (!document.hidden && guard('frame check', shouldRunFrame)) run(frame, 'frame'); };
      loop(); run(poll, 'poll'); setInterval(() => run(poll, 'poll'), 1000);
    } };
  };
  ns.createContext = () => {
    let storage = null; try { storage = window.localStorage; } catch (_) {}
    let raw = null;
    try { raw = JSON.parse(storage?.getItem('cinnamonBoost.settings') || 'null'); } catch (_) {}
    const settings = ns.settings.normalizeSettings(raw);
    const mode = Object.entries(settings).every(([k,v]) => k === 'preload' || k === 'keys' || !v) ? 'off' : (settings.compact ? 'full' : 'sound');
    const htx = () => liveHtx(window);
    const selectedAnnotation = () => {
      const root = htx();
      const store = root && isAliveNode(root.annotationStore) ? root.annotationStore : null;
      const ann = store && isAliveNode(store.selected) ? store.selected : null;
      return ann;
    };
    const editing = () => {
      const ann = selectedAnnotation();
      const ws = ann && [...ann.names.values()].find(o => isAliveNode(o) && o?.type === 'audio')?._ws;
      return { ann, ws: ws && typeof ws.currentTime === 'number' ? ws : null };
    };
    const currentTaskId = () => {
      const root = htx();
      const task = root && isAliveNode(root.task) ? root.task : null;
      return task?.id;
    };
    const ctx = { window, document: window.document, mode, settings, scheduler: null, htx, selectedAnnotation, editing, currentTaskId,
      current: { taskId: undefined, ann: undefined, ws: undefined }, changed: { task: false, annotation: false, player: false },
      ui: { bar: null, playbackButton: 'button:is([aria-label="Play"], [aria-label="Pause"])' },
      network: null, cache: null, preload: null, layout: null, sound: null, segments: null, pager: null, gestures: null, overview: null, keyboard: null };
    ctx.refreshCurrent = () => {
      const { ann, ws } = editing(), taskId = currentTaskId(), previous = ctx.current;
      ctx.changed = { task: taskId !== previous.taskId, annotation: ann !== previous.ann, player: ws !== previous.ws };
      ctx.current = { taskId, ann, ws };
    };
    ctx.scheduler = ns.createScheduler(() => ctx.refreshCurrent(), () => !!htx());
    return ctx;
  };
})();
