(() => {
  const { matchesTaskFilter } = window.CinnamonBoost.helpers;
  window.CinnamonBoost.features.filter = {
    start(ctx) {
      const { window, document } = ctx;
      let query = '';
      let statusFilter = 'all';

      const bar = document.createElement('div');
      bar.className = 'so-filter-bar';
      bar.hidden = true;

      const input = document.createElement('input');
      input.type = 'search';
      input.className = 'so-filter-in';
      input.placeholder = 'Filter by source_id, filename, or #ID…';
      input.setAttribute('aria-label', 'Quick filter tasks');
      for (const ev of ['keydown', 'keyup', 'keypress']) {
        input.addEventListener(ev, e => e.stopPropagation());
      }

      const pills = document.createElement('div');
      pills.className = 'so-filter-pills';
      const pillButtons = ['all', 'todo', 'done'].map(mode => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'so-filter-pill';
        btn.dataset.mode = mode;
        btn.textContent = mode === 'all' ? 'All' : mode === 'todo' ? 'Todo' : 'Done';
        btn.setAttribute('aria-pressed', String(mode === statusFilter));
        btn.addEventListener('click', () => {
          statusFilter = mode;
          for (const b of pillButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === statusFilter));
          sync();
        });
        pills.appendChild(btn);
        return btn;
      });

      const countEl = document.createElement('span');
      countEl.className = 'so-filter-count';

      const clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'so-filter-clear';
      clearBtn.textContent = 'Clear';
      clearBtn.hidden = true;
      clearBtn.addEventListener('click', () => {
        query = '';
        statusFilter = 'all';
        input.value = '';
        for (const b of pillButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === 'all'));
        sync();
      });

      input.addEventListener('input', () => {
        query = input.value;
        sync();
      });

      bar.append(input, pills, countEl, clearBtn);

      const findRowWrapper = checkbox => {
        let el = checkbox.parentElement;
        while (el && el !== document.body) {
          const parent = el.parentElement;
          if (!parent) break;
          const siblingTasks = parent.querySelectorAll('input[aria-label^="Select Task "]').length;
          if (siblingTasks > 1 || el.getAttribute('role') === 'row' || el.tagName === 'TR') {
            return el;
          }
          el = parent;
        }
        return checkbox.parentElement;
      };

      const sync = () => {
        const inEditor = !!document.querySelector('.lsf-main-view__annotation');
        const checkboxes = [...document.querySelectorAll('input[aria-label^="Select Task "]')];
        if (inEditor || !checkboxes.length) {
          bar.hidden = true;
          return;
        }

        const firstRow = findRowWrapper(checkboxes[0]);
        const listContainer = firstRow?.parentElement;
        if (listContainer && bar.previousElementSibling !== null && bar.parentElement !== listContainer.parentElement) {
          listContainer.parentElement?.insertBefore(bar, listContainer);
        } else if (listContainer && !bar.parentElement) {
          listContainer.parentElement?.insertBefore(bar, listContainer);
        }
        bar.hidden = false;

        const storeTasks = new Map(
          Array.from(window.DM?.taskStore?.list || []).map(t => [String(t.id), t])
        );

        let visible = 0;
        for (const cb of checkboxes) {
          const m = /^Select Task (\d+)$/.exec(cb.getAttribute('aria-label') || '');
          const id = m?.[1] || '';
          const row = findRowWrapper(cb);
          if (!row) continue;
          const taskData = storeTasks.get(id) || { id, rowText: row.textContent || '' };
          const ok = matchesTaskFilter({ ...taskData, rowText: row.textContent || '' }, query, statusFilter);
          row.classList.toggle('so-filter-hidden', !ok);
          if (ok) visible++;
        }

        const filtering = !!(query.trim() || statusFilter !== 'all');
        clearBtn.hidden = !filtering;
        countEl.textContent = filtering ? `${visible} / ${checkboxes.length}` : `${checkboxes.length} tasks`;
      };

      ctx.scheduler.onPoll(10, sync);
      sync();
      return { bar, sync };
    },
  };
})();
