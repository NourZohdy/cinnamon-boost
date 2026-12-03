(() => {
  const { cutActionForEvent, isEditingField, shortTime, svg } = window.CinnamonBoost.helpers;
  window.CinnamonBoost.features.cutter = {
    start(ctx) {
      const { window, document, editing, currentTaskId } = ctx;
      let markIn = null;
      let lastTaskId = currentTaskId();

      const cutBtn = document.createElement('button');
      cutBtn.type = 'button';
      cutBtn.className = 'so-btn so-cut-btn';
      const cutIcon = svg('<path d="M5 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm1.3-1.2L13 3.5M6.3 7.7L13 12.5"/>');
      cutBtn.innerHTML = `${cutIcon}<span>Cut</span>`;
      cutBtn.title = 'Mark In / Cut segment (C) — [ for In, ] for Out, Esc to cancel';
      cutBtn.setAttribute('aria-label', 'Mark In or Cut segment');

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'so-btn so-cut-out';
      outBtn.textContent = 'Stop ]';
      outBtn.title = 'Finish segment at playhead (]) without starting a new one';
      outBtn.hidden = true;

      const badge = document.createElement('span');
      badge.className = 'so-cut-badge';
      badge.hidden = true;

      const sync = () => {
        const taskId = currentTaskId();
        if (taskId !== lastTaskId) {
          lastTaskId = taskId;
          markIn = null;
        }
        const { ws } = editing();
        const hasPlayer = !!ws;
        cutBtn.hidden = !hasPlayer;
        if (markIn != null && hasPlayer) {
          cutBtn.classList.add('so-cut-armed');
          cutBtn.querySelector('span').textContent = 'Cut & Next';
          outBtn.hidden = false;
          badge.hidden = false;
          badge.textContent = `● In ${shortTime(markIn)}`;
        } else {
          cutBtn.classList.remove('so-cut-armed');
          cutBtn.querySelector('span').textContent = 'Cut';
          outBtn.hidden = true;
          badge.hidden = true;
        }
      };

      const createSegment = (start, end) => {
        const { ann, ws } = editing();
        if (!ann || !ws) return false;
        const dur = Number.isFinite(ws.duration) && ws.duration > 0 ? ws.duration : Infinity;
        const s = Math.max(0, Math.min(start, dur));
        const e = Math.min(end, dur);
        if (!(e - s >= 0.05)) return false;
        const tags = [...ann.names.values()];
        const tag = tags.find(o => o?.type === 'audio');
        const label = tags.find(o => o?.type === 'labels')?.children?.[0];
        if (typeof tag?.addRegion !== 'function' || typeof label?.setSelected !== 'function') return false;
        const was = !!label.selected;
        const deselectWave = () => {
          for (const item of ws.regions?.selected || []) item.handleSelected?.(false);
        };
        let created = null;
        try {
          deselectWave();
          if (!label.selected) label.setSelected(true);
          const wsReg = typeof ws.addRegion === 'function' ? ws.addRegion({ start: s, end: e }) : { start: s, end: e };
          created = tag.addRegion(wsReg);
        } catch (err) {
          console.warn('[Cinnamon Boost] cut segment failed', err);
        } finally {
          if (label.selected !== was) {
            deselectWave();
            label.setSelected(was);
          }
        }
        return !!created;
      };

      const handleAction = action => {
        const { ws } = editing();
        if (!ws) return false;
        const now = ws.currentTime;
        if (!Number.isFinite(now)) return false;
        if (action === 'in') {
          markIn = now;
          sync();
          return true;
        }
        if (action === 'out') {
          if (markIn == null) return false;
          if (now > markIn + 0.05) {
            createSegment(markIn, now);
            markIn = null;
          }
          sync();
          return true;
        }
        if (action === 'cut') {
          if (markIn == null) {
            markIn = now;
          } else if (now > markIn + 0.05) {
            createSegment(markIn, now);
            markIn = now;
          }
          sync();
          return true;
        }
        if (action === 'cancel') {
          if (markIn == null) return false;
          markIn = null;
          sync();
          return true;
        }
        return false;
      };

      cutBtn.addEventListener('click', () => handleAction('cut'));
      outBtn.addEventListener('click', () => handleAction('out'));

      window.addEventListener('keydown', e => {
        if (!editing().ws || isEditingField(e.target)) return;
        const action = cutActionForEvent(e, false);
        if (!action) return;
        if (action === 'cancel' && markIn == null) return;
        if (action === 'out' && markIn == null) return;
        if (handleAction(action)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, true);

      if (ctx.toolbar?.bar) {
        ctx.toolbar.bar.append(cutBtn, outBtn, badge);
      }
      sync();
      ctx.scheduler.onTick(7, sync);
      return { handleAction, sync, get markIn() { return markIn; } };
    },
  };
})();
