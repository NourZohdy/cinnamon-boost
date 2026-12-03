(() => {
  const {
    cutActionForEvent,
    isEditingField,
    shortTime,
    svg,
    waveformOverlayBox,
    parseTimestamp,
    formatTimestamp,
    updateAudioRegionBounds,
  } = window.CinnamonBoost.helpers;
  const resolveEventCode = window.CinnamonBoost.settings?.resolveEventCode || (e => e?.code || '');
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
      const cutIcon = svg('<path d="M5 3.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm0 6a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm1.3-1.2L13 3.5M6.3 7.7L13 12.5"/>');
      inBtn.innerHTML = `${cutIcon}<span>Start</span><kbd class="so-kbd">I</kbd>`;
      inBtn.title = 'Start marking a segment at the playhead (I or [)';
      inBtn.setAttribute('aria-label', 'Start segment (I)');

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.className = 'so-btn so-cut-out';
      outBtn.innerHTML = '<span>End</span><kbd class="so-kbd">O</kbd>';
      outBtn.title = 'Finish segment and stop (O or ])';
      outBtn.setAttribute('aria-label', 'End segment and stop (O)');
      outBtn.hidden = true;

      const cutBtn = document.createElement('button');
      cutBtn.type = 'button';
      cutBtn.className = 'so-btn so-cut-btn';
      cutBtn.innerHTML = `${cutIcon}<span class="so-cut-label">Split</span><kbd class="so-kbd">C</kbd>`;
      cutBtn.title = 'Split: end this segment and immediately start the next speaker (C)';
      cutBtn.setAttribute('aria-label', 'Split and start next speaker (C)');
      cutBtn.hidden = true;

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

      // Live growing blue selection rectangle on the waveform while marking In -> Out
      const overlay = document.createElement('div');
      overlay.className = 'so-cut-overlay';
      overlay.hidden = true;
      const pin = document.createElement('span');
      pin.className = 'so-cut-pin';
      pin.textContent = 'IN';
      overlay.appendChild(pin);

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
          <kbd class="so-kbd">O</kbd><span>End segment &amp; stop (normal pause) · also <kbd class="so-kbd">]</kbd></span>
          <kbd class="so-kbd">C</kbd><span>Split &amp; immediately start next speaker (back-to-back dialogue)</span>
          <kbd class="so-kbd">Esc</kbd><span>Cancel current mark</span>
          <kbd class="so-kbd">Space</kbd><span>Play / Pause</span>
          <kbd class="so-kbd">9</kbd><span>Seek −1s (<kbd class="so-kbd">0</kbd> for +1s)</span>
          <kbd class="so-kbd">Tab</kbd><span>Next segment (<kbd class="so-kbd">Shift+Tab</kbd> prev)</span>
          <kbd class="so-kbd">Y</kbd><span>Code-switching Yes (<kbd class="so-kbd">N</kbd> for No)</span>
          <kbd class="so-kbd">←</kbd><span>Prev task (<kbd class="so-kbd">→</kbd> Submit &amp; Next)</span>
        </div>
        <div class="so-help-tip">EN &amp; AR layouts · Guidelines: target ~30s · 1 speaker · no overlap · numbers in words · مثلاً</div>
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

      const syncOverlay = ws => {
        const wave = ws?.visualizer?.container;
        if (markIn == null || !wave || !Number.isFinite(ws.duration) || ws.duration <= 0) {
          overlay.hidden = true;
          return;
        }
        wave.classList.add('so-wave-host');
        if (overlay.parentElement !== wave) wave.appendChild(overlay);
        const scrollLeft = typeof ws.visualizer.getScrollLeft === 'function' ? ws.visualizer.getScrollLeft() : 0;
        const box = waveformOverlayBox(markIn, ws.currentTime, ws.duration, ws.zoom || 1, scrollLeft);
        if (!box.visible) {
          overlay.hidden = true;
          return;
        }
        overlay.hidden = false;
        overlay.style.left = `${box.leftPct.toFixed(3)}%`;
        overlay.style.width = `${box.widthPct.toFixed(3)}%`;
      };

      const syncLive = () => {
        if (markIn == null) {
          overlay.hidden = true;
          return;
        }
        const { ws } = editing();
        if (!ws) {
          overlay.hidden = true;
          return;
        }
        const next = formatLiveBadge(ws.currentTime);
        if (badgeText.textContent !== next) badgeText.textContent = next;
        syncOverlay(ws);
      };

      const selectedAudioRegion = ann => {
        if (ann?.highlightedNode?.type === 'audioregion') return ann.highlightedNode;
        const list = ann?.regionStore?.regions;
        if (!list) return null;
        for (const r of list) {
          if (r && r.type === 'audioregion' && r.selected) return r;
        }
        return null;
      };

      const editBar = document.createElement('div');
      editBar.className = 'so-edit-bar';
      editBar.hidden = true;
      editBar.setAttribute('role', 'region');
      editBar.setAttribute('aria-label', 'Selected segment precision editor');
      // Prevent clicks on the edit bar from bubbling to Label Studio and unselecting the segment.
      for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'click']) {
        editBar.addEventListener(ev, e => e.stopPropagation());
      }
      editBar.addEventListener('mousedown', e => {
        if (e.target?.tagName !== 'INPUT') e.preventDefault();
      });

      const makeBtn = (label, title, cls, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = cls ? `so-eb-btn ${cls}` : 'so-eb-btn';
        b.textContent = label;
        b.title = title;
        b.addEventListener('click', onClick);
        return b;
      };

      const makeInput = (ariaLabel, title) => {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'so-eb-in';
        inp.setAttribute('aria-label', ariaLabel);
        inp.title = title;
        return inp;
      };

      const startIn = makeInput('Segment start time', 'Edit start time (MM:SS.xx) and press Enter');
      const endIn = makeInput('Segment end time', 'Edit end time (MM:SS.xx) and press Enter');
      const durEl = document.createElement('span');
      durEl.className = 'so-eb-dur';
      durEl.title = 'Selected segment duration';

      const applyBounds = (nextStart, nextEnd, lockSide) => {
        const { ann, ws } = editing();
        const reg = selectedAudioRegion(ann);
        if (!reg) return false;
        const dur = Number.isFinite(ws?.duration) && ws.duration > 0 ? ws.duration : Infinity;
        let s = nextStart;
        let e = nextEnd;
        if (lockSide === 'start') s = Math.max(0, Math.min(s, reg.end - 0.05));
        if (lockSide === 'end') e = Math.max(reg.start + 0.05, e);
        const res = updateAudioRegionBounds(reg, s, e, dur);
        if (!res) return false;
        syncEditBar();
        return true;
      };

      const wireTimeInput = (inp, isStart) => {
        const commit = () => {
          const { ann } = editing();
          const reg = selectedAudioRegion(ann);
          if (!reg) return;
          const parsed = parseTimestamp(inp.value);
          if (parsed == null) {
            inp.value = formatTimestamp(isStart ? reg.start : reg.end);
            return;
          }
          // Reject (don't clamp) a time that would flip the segment: a typo must never silently shrink it to 0.05 s.
          if (isStart ? parsed >= reg.end - 0.05 : parsed <= reg.start + 0.05) {
            inp.value = formatTimestamp(isStart ? reg.start : reg.end);
            showToast(isStart ? `⚠ Start must be before the end (${formatTimestamp(reg.end)})` : `⚠ End must be after the start (${formatTimestamp(reg.start)})`, 'warn');
            return;
          }
          if (isStart) applyBounds(parsed, reg.end, 'start');
          else applyBounds(reg.start, parsed, 'end');
        };
        inp.addEventListener('keydown', e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
            inp.blur();
          } else if (e.key === 'Escape') {
            const { ann } = editing();
            const reg = selectedAudioRegion(ann);
            if (reg) inp.value = formatTimestamp(isStart ? reg.start : reg.end);
            inp.blur();
          }
        });
        inp.addEventListener('change', commit);
      };
      wireTimeInput(startIn, true);
      wireTimeInput(endIn, false);

      const nudge = (isStart, delta) => {
        const { ann } = editing();
        const reg = selectedAudioRegion(ann);
        if (!reg) return;
        if (isStart) applyBounds(reg.start + delta, reg.end, 'start');
        else applyBounds(reg.start, reg.end + delta, 'end');
      };

      const snapToPlayhead = isStart => {
        const { ann, ws } = editing();
        const reg = selectedAudioRegion(ann);
        const now = ws?.currentTime;
        if (!reg || !Number.isFinite(now)) return;
        if (isStart) {
          if (now >= reg.end - 0.05) {
            showToast('⚠ Playhead must be before segment end', 'warn');
            return;
          }
          if (applyBounds(now, reg.end, 'start')) {
            showToast(`↦ Start set to ${formatTimestamp(now)}`, 'info');
          }
        } else {
          if (now <= reg.start + 0.05) {
            showToast('⚠ Playhead must be after segment start', 'warn');
            return;
          }
          if (applyBounds(reg.start, now, 'end')) {
            showToast(`↤ End set to ${formatTimestamp(now)}`, 'info');
          }
        }
      };

      const buildBoundGroup = (titleText, inp, isStart) => {
        const grp = document.createElement('div');
        grp.className = 'so-eb-grp';
        const lbl = document.createElement('span');
        lbl.className = 'so-eb-lbl';
        lbl.textContent = titleText;
        grp.append(
          lbl,
          makeBtn('-0.1', `Shift ${titleText.toLowerCase()} -0.10s`, '', () => nudge(isStart, -0.1)),
          makeBtn('-.05', `Shift ${titleText.toLowerCase()} -0.05s`, '', () => nudge(isStart, -0.05)),
          inp,
          makeBtn('+.05', `Shift ${titleText.toLowerCase()} +0.05s`, '', () => nudge(isStart, 0.05)),
          makeBtn('+0.1', `Shift ${titleText.toLowerCase()} +0.10s`, '', () => nudge(isStart, 0.1)),
          makeBtn(
            isStart ? '↦ Now' : '↤ Now',
            `Snap ${titleText.toLowerCase()} to playhead`,
            'so-eb-snap',
            () => snapToPlayhead(isStart),
          ),
        );
        return grp;
      };

      const actionsGrp = document.createElement('div');
      actionsGrp.className = 'so-eb-grp so-eb-actions';
      actionsGrp.append(
        makeBtn('▶ Play', 'Play selected segment', 'so-eb-play', () => {
          const { ann, ws } = editing();
          const reg = selectedAudioRegion(ann);
          if (!reg || !ws) return;
          if (typeof reg._ws_region?.play === 'function') reg._ws_region.play();
          else if (typeof ws.play === 'function') ws.play(reg.start, reg.end);
        }),
        makeBtn('▶ Last 1s', 'Play the last 1 second of selected segment', '', () => {
          const { ann, ws } = editing();
          const reg = selectedAudioRegion(ann);
          if (!reg || !ws || typeof ws.play !== 'function') return;
          ws.play(Math.max(reg.start, reg.end - 1), reg.end);
        }),
        makeBtn('✂ Split here', 'Split selected segment at the playhead', 'so-eb-split', () => {
          const { ann, ws } = editing();
          const reg = selectedAudioRegion(ann);
          if (!reg || !ws) return;
          const now = ws.currentTime;
          if (!Number.isFinite(now) || now <= reg.start + 0.05 || now >= reg.end - 0.05) {
            showToast('⚠ Move playhead inside the selected segment to split', 'warn');
            return;
          }
          const origEnd = reg.end;
          const dur = Number.isFinite(ws.duration) && ws.duration > 0 ? ws.duration : Infinity;
          updateAudioRegionBounds(reg, reg.start, now, dur);
          createSegment(now, origEnd);
          showToast(`✂ Split segment at ${formatTimestamp(now)}`, 'accent');
          syncEditBar();
        }),
        makeBtn('Delete', 'Delete selected segment', 'so-eb-del', () => {
          const { ann } = editing();
          const reg = selectedAudioRegion(ann);
          if (!reg) return;
          if (typeof reg.deleteRegion === 'function') reg.deleteRegion();
          else ann.regionStore?.deleteRegion?.(reg);
          showToast('🗑 Segment deleted', 'info');
          syncEditBar();
        }),
      );

      editBar.append(
        buildBoundGroup('Start', startIn, true),
        durEl,
        buildBoundGroup('End', endIn, false),
        actionsGrp,
      );

      const mountEditBar = () => {
        const bar = ctx.toolbar?.bar;
        if (bar?.classList?.contains('so-player') && bar.parentElement?.parentElement) {
          const row = bar.parentElement;
          if (editBar.previousElementSibling !== row) row.after(editBar);
          return;
        }
        if (bar?.parentElement && bar.parentElement !== document.body) {
          if (editBar.previousElementSibling !== bar) bar.after(editBar);
          return;
        }
        const host = document.querySelector('.lsf-audio-tag') || bar;
        if (host?.parentElement && editBar.previousElementSibling !== host) {
          host.after(editBar);
        }
      };

      const syncEditBar = () => {
        const { ann, ws } = editing();
        const reg = ws ? selectedAudioRegion(ann) : null;
        if (!reg) {
          editBar.hidden = true;
          return;
        }
        mountEditBar();
        editBar.hidden = false;
        if (document.activeElement !== startIn) {
          const nextS = formatTimestamp(reg.start);
          if (startIn.value !== nextS) startIn.value = nextS;
        }
        if (document.activeElement !== endIn) {
          const nextE = formatTimestamp(reg.end);
          if (endIn.value !== nextE) endIn.value = nextE;
        }
        const dur = Math.max(0, reg.end - reg.start);
        const durText = `${dur.toFixed(2)}s`;
        if (durEl.textContent !== durText) durEl.textContent = durText;
        durEl.dataset.state = (dur < 1.0 || dur > 35) ? 'warn' : 'ok';
        durEl.title = dur > 35
          ? 'Long segment (> 35s) — guideline target is ~30s'
          : dur < 1.0
            ? 'Very short segment (< 1.0s)'
            : 'Selected segment duration (target ~30s)';
      };

      const sync = () => {
        const taskId = currentTaskId();
        if (taskId !== lastTaskId) {
          lastTaskId = taskId;
          markIn = null;
        }
        const { ws } = editing();
        const hasPlayer = !!ws;
        helpBtn.hidden = !hasPlayer;
        if (markIn != null && hasPlayer) {
          inBtn.hidden = true;
          cutBtn.hidden = false;
          cutBtn.classList.add('so-cut-armed');
          outBtn.hidden = false;
          cancelBtn.hidden = false;
          badge.hidden = false;
          const next = formatLiveBadge(ws.currentTime);
          if (badgeText.textContent !== next) badgeText.textContent = next;
          syncOverlay(ws);
        } else {
          inBtn.hidden = !hasPlayer;
          cutBtn.hidden = true;
          cutBtn.classList.remove('so-cut-armed');
          outBtn.hidden = true;
          cancelBtn.hidden = true;
          badge.hidden = true;
          overlay.hidden = true;
        }
        syncEditBar();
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
        if (resolveEventCode(e) === 'Escape' && !helpPop.hidden) {
          helpPop.hidden = true;
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (!editing().ws || isEditingField(e.target) || isEditingField(document.activeElement)) return;
        const action = cutActionForEvent(e, false);
        if (!action) return;
        if ((action === 'cancel' || action === 'out') && markIn == null) return;
        if (action === 'cut' && markIn == null && selectedAudioRegion(editing().ann)) return;
        if (handleAction(action)) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      }, true);

      if (ctx.toolbar?.bar) {
        ctx.toolbar.bar.append(inBtn, outBtn, cutBtn, cancelBtn, badge, helpBtn);
      }
      sync();
      ctx.scheduler.onTick(7, sync);
      ctx.scheduler.onFrame(4, syncLive);
      return { handleAction, sync, syncLive, get markIn() { return markIn; }, showToast, helpBtn, toast, helpPop, overlay, editBar };
    },
  };
})();
