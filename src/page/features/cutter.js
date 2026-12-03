(() => {
  const { cutActionForEvent, isEditingField, shortTime, svg } = window.CinnamonBoost.helpers;
  window.CinnamonBoost.features.cutter = {
    start(ctx) {
      const { window, document, editing, currentTaskId } = ctx;
      let markIn = null;
      let lastTaskId = currentTaskId();
      let toastTimer = 0;

      // Floating non-blocking toast for instant visual confirmation
      const toast = document.createElement('div');
      toast.className = 'so-toast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');
      toast.hidden = true;
      document.body.appendChild(toast);

      const showToast = (message, tone = 'info') => {
        clearTimeout(toastTimer);
        toast.textContent = message;
        toast.dataset.tone = tone;
        toast.hidden = false;
        toast.classList.add('so-toast-show');
        toastTimer = setTimeout(() => {
          toast.classList.remove('so-toast-show');
          toastTimer = setTimeout(() => { toast.hidden = true; }, 180);
        }, 2200);
      };

      const inBtn = document.createElement('button');
      inBtn.type = 'button';
      inBtn.className = 'so-btn so-cut-in';
      inBtn.innerHTML = '<span>In</span><kbd class="so-kbd">I</kbd>';
      inBtn.title = 'Start segment at playhead (I or [)';
      inBtn.setAttribute('aria-label', 'Mark segment start (I)');

      const cutBtn = document.createElement('button');
      cutBtn.type = 'button';
      cutBtn.className = 'so-btn so-cut-btn';
      const cutIcon = svg('<path d="M5 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm1.3-1.2L13 3.5M6.3 7.7L13 12.5"/>');
      cutBtn.innerHTML = `${cutIcon}<span class="so-cut-label">Cut</span><kbd class="so-kbd">C</kbd>`;
      cutBtn.title = 'Continuous cut (C): mark In, then split back-to-back speakers';
      cutBtn.setAttribute('aria-label', 'Cut or split segment (C)');

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'so-btn so-cut-out';
      outBtn.innerHTML = '<span>Out</span><kbd class="so-kbd">O</kbd>';
      outBtn.title = 'Finish segment at playhead (O or ])';
      outBtn.setAttribute('aria-label', 'Finish segment (O)');
      outBtn.hidden = true;

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'so-btn so-cut-cancel';
      cancelBtn.textContent = '✕';
      cancelBtn.title = 'Cancel current mark (Esc)';
      cancelBtn.setAttribute('aria-label', 'Cancel segment mark (Esc)');
      cancelBtn.hidden = true;

      const badge = document.createElement('span');
      badge.className = 'so-cut-badge';
      badge.hidden = true;
      const dot = document.createElement('span');
      dot.className = 'so-cut-dot';
      const badgeText = document.createElement('span');
      badge.append(dot, badgeText);

      const helpBtn = document.createElement('button');
      helpBtn.type = 'button';
      helpBtn.className = 'so-btn so-help-btn';
      helpBtn.textContent = '?';
      helpBtn.title = 'Keyboard shortcuts & quick guide';
      helpBtn.setAttribute('aria-label', 'Keyboard shortcuts');

      const helpPop = document.createElement('div');
      helpPop.className = 'so-help-pop';
      helpPop.hidden = true;
      for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
        helpPop.addEventListener(ev, e => e.stopPropagation());
      }
      helpPop.innerHTML = `
        <div class="so-help-head">
          <strong>Shortcuts &amp; Quick Guide</strong>
          <button type="button" class="so-help-x" aria-label="Close">×</button>
        </div>
        <div class="so-help-grid">
          <kbd class="so-kbd">I</kbd><span>Start segment (Mark In) · also <kbd class="so-kbd">[</kbd></span>
          <kbd class="so-kbd">O</kbd><span>End segment (Mark Out) · also <kbd class="so-kbd">]</kbd></span>
          <kbd class="so-kbd">C</kbd><span>Continuous Cut (split back-to-back speakers)</span>
          <kbd class="so-kbd">Esc</kbd><span>Cancel current mark</span>
          <kbd class="so-kbd">Space</kbd><span>Play / Pause</span>
          <kbd class="so-kbd">9</kbd><span>Seek −1s (<kbd class="so-kbd">0</kbd> for +1s)</span>
          <kbd class="so-kbd">Tab</kbd><span>Next segment (<kbd class="so-kbd">Shift+Tab</kbd> prev)</span>
          <kbd class="so-kbd">Y</kbd><span>Code-switching Yes (<kbd class="so-kbd">N</kbd> for No)</span>
          <kbd class="so-kbd">←</kbd><span>Prev task (<kbd class="so-kbd">→</kbd> Submit &amp; Next)</span>
        </div>
        <div class="so-help-tip">Works in both English and Arabic keyboard layouts.</div>
      `;
      document.body.appendChild(helpPop);
      helpPop.querySelector('.so-help-x').addEventListener('click', () => { helpPop.hidden = true; });
      helpBtn.addEventListener('click', () => {
        helpPop.hidden = !helpPop.hidden;
        if (!helpPop.hidden) {
          const r = helpBtn.getBoundingClientRect();
          helpPop.style.left = `${Math.max(8, Math.min(window.innerWidth - 330, r.left - 240))}px`;
          helpPop.style.top = `${Math.max(8, r.top - helpPop.offsetHeight - 10)}px`;
        }
      });
      document.addEventListener('pointerdown', e => {
        if (!helpPop.hidden && !helpPop.contains(e.target) && e.target !== helpBtn) helpPop.hidden = true;
      }, true);

      const formatLiveBadge = now => {
        if (markIn == null) return '';
        const elapsed = Number.isFinite(now) ? Math.max(0, now - markIn) : 0;
        return `In ${shortTime(markIn)} (+${elapsed.toFixed(1)}s)`;
      };

      const syncLive = () => {
        if (markIn == null) return;
        const { ws } = editing();
        if (!ws) return;
        const next = formatLiveBadge(ws.currentTime);
        if (badgeText.textContent !== next) badgeText.textContent = next;
      };

      const sync = () => {
        const taskId = currentTaskId();
        if (taskId !== lastTaskId) {
          lastTaskId = taskId;
          markIn = null;
        }
        const { ws } = editing();
        const hasPlayer = !!ws;
        cutBtn.hidden = !hasPlayer;
        helpBtn.hidden = !hasPlayer;
        if (markIn != null && hasPlayer) {
          inBtn.hidden = true;
          cutBtn.classList.add('so-cut-armed');
          cutBtn.querySelector('.so-cut-label').textContent = 'Split';
          outBtn.hidden = false;
          cancelBtn.hidden = false;
          badge.hidden = false;
          const next = formatLiveBadge(ws.currentTime);
          if (badgeText.textContent !== next) badgeText.textContent = next;
        } else {
          inBtn.hidden = !hasPlayer;
          cutBtn.classList.remove('so-cut-armed');
          cutBtn.querySelector('.so-cut-label').textContent = 'Cut';
          outBtn.hidden = true;
          cancelBtn.hidden = true;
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
          showToast(`● Started segment at ${shortTime(now)} — press O to end or C to split`, 'info');
          return true;
        }
        if (action === 'out') {
          if (markIn == null) return false;
          if (now <= markIn + 0.05) {
            showToast(`⚠ Play audio past ${shortTime(markIn)} to finish segment`, 'warn');
            return true;
          }
          const start = markIn;
          if (createSegment(start, now)) {
            markIn = null;
            showToast(`✓ Segment added (${shortTime(start)} – ${shortTime(now)} · ${(now - start).toFixed(1)}s)`, 'ok');
          }
          sync();
          return true;
        }
        if (action === 'cut') {
          if (markIn == null) {
            markIn = now;
            showToast(`● Started segment at ${shortTime(now)} — press O to end or C to split`, 'info');
          } else if (now <= markIn + 0.05) {
            showToast(`⚠ Play audio past ${shortTime(markIn)} to split segment`, 'warn');
          } else {
            const start = markIn;
            if (createSegment(start, now)) {
              markIn = now;
              showToast(`✂ Split (${shortTime(start)} – ${shortTime(now)} · ${(now - start).toFixed(1)}s) · Next started at ${shortTime(now)}`, 'accent');
            }
          }
          sync();
          return true;
        }
        if (action === 'cancel') {
          if (markIn == null) return false;
          markIn = null;
          sync();
          showToast('✕ Segment mark cancelled', 'info');
          return true;
        }
        return false;
      };

      inBtn.addEventListener('click', () => handleAction('in'));
      cutBtn.addEventListener('click', () => handleAction('cut'));
      outBtn.addEventListener('click', () => handleAction('out'));
      cancelBtn.addEventListener('click', () => handleAction('cancel'));

      window.addEventListener('keydown', e => {
        if (e.code === 'Escape' && !helpPop.hidden) {
          helpPop.hidden = true;
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (!editing().ws || isEditingField(e.target)) return;
        const action = cutActionForEvent(e, false);
        if (!action) return;
        if ((action === 'cancel' || action === 'out') && markIn == null) return;
        if (handleAction(action)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, true);

      if (ctx.toolbar?.bar) {
        ctx.toolbar.bar.append(inBtn, cutBtn, outBtn, cancelBtn, badge, helpBtn);
      }
      sync();
      ctx.scheduler.onTick(7, sync);
      ctx.scheduler.onFrame(4, syncLive);
      return { handleAction, sync, syncLive, get markIn() { return markIn; }, toast, helpPop };
    },
  };
})();
