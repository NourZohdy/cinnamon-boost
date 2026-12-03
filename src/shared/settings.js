(() => {
  const keys = ['sound', 'cache', 'compact', 'pager', 'preview', 'gestures', 'segmentKeys', 'taskKeys', 'nextAfterSubmit'];
  const KEY_DEFAULTS = Object.freeze({
    play: 'Space', yes: 'KeyY', no: 'KeyN', nextSegment: 'Tab', prevSegment: 'Shift+Tab',
    prevTask: 'ArrowLeft', submit: 'ArrowRight',
    seekBack: 'Digit9', seekForward: 'Digit0',
  });
  const keyGroup = action => action === 'prevTask' || action === 'submit' ? 'taskKeys' : 'segmentKeys';
  const preset = (enabled, preload) => Object.freeze({ ...Object.fromEntries(keys.map(key => [key, enabled.includes(key)])), preload });
  const PRESETS = Object.freeze({
    full: preset(keys, 3),
    loading: preset(['sound', 'cache'], 3),
    off: preset([], 0),
  });
  const DEFAULTS = Object.freeze({ ...PRESETS.full, keys: KEY_DEFAULTS });
  function validBinding(binding) {
    if (binding === '') return true;
    if (typeof binding !== 'string') return false;
    // Leave fixed editor keys and popup capture controls available.
    return /^(?:Shift\+)?(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4])|Arrow(?:Up|Down|Left|Right)|Space|Tab|Insert|Home|End|PageUp|PageDown|Backquote|Backslash|BracketLeft|BracketRight|Comma|Equal|Minus|Period|Quote|Semicolon|Slash|Intl(?:Backslash|Ro|Yen)|Numpad(?:[0-9]|Add|Subtract|Multiply|Divide|Decimal|Comma|Equal|ParenLeft|ParenRight))$/.test(binding);
  }
  function bindingLabel(binding) {
    return binding.replace(/(Key|Digit)([A-Z0-9])$/, '$2').replace(/Arrow(Left|Right|Up|Down)$/, (_, dir) =>
      ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[dir]);
  }
  const KEY_TO_CODE = Object.freeze({
    ' ': 'Space', Spacebar: 'Space', Escape: 'Escape', Esc: 'Escape', Tab: 'Tab',
    Enter: 'Enter', Backspace: 'Backspace', Delete: 'Delete', Del: 'Delete',
    ArrowLeft: 'ArrowLeft', Left: 'ArrowLeft', ArrowRight: 'ArrowRight', Right: 'ArrowRight',
    ArrowUp: 'ArrowUp', Up: 'ArrowUp', ArrowDown: 'ArrowDown', Down: 'ArrowDown',
    '[': 'BracketLeft', ']': 'BracketRight',
  });
  function resolveEventCode(event) {
    if (!event) return '';
    if (event.code && event.code !== 'Unidentified') return event.code;
    const k = event.key;
    if (typeof k !== 'string' || !k) return '';
    if (KEY_TO_CODE[k]) return KEY_TO_CODE[k];
    if (/^[a-z]$/i.test(k)) return 'Key' + k.toUpperCase();
    if (/^[0-9]$/.test(k)) return 'Digit' + k;
    return '';
  }
  function eventBinding(event, withAlt = false) {
    const code = resolveEventCode(event);
    const isAltGr = !!(withAlt && event?.ctrlKey && event?.altKey && event?.getModifierState?.('AltGraph'));
    const hasCtrl = !!event?.ctrlKey && !isAltGr;
    const hasAlt = !!(event?.altKey || isAltGr);
    return code && !hasCtrl && hasAlt === withAlt && !event?.metaKey && !event?.isComposing
      ? (event.shiftKey ? 'Shift+' : '') + code : null;
  }
  function normalizeSettings(raw) {
    const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const result = {};
    for (const key of keys) result[key] = typeof input[key] === 'boolean' ? input[key] : DEFAULTS[key];
    result.preload = Number.isInteger(input.preload) ? Math.max(0, Math.min(3, input.preload)) : DEFAULTS.preload;
    result.keys = {};
    const used = new Set();
    for (const [action, fallback] of Object.entries(KEY_DEFAULTS)) {
      const candidate = input.keys?.[action];
      const binding = validBinding(candidate) ? candidate : fallback;
      result.keys[action] = used.has(binding) ? '' : binding;
      used.add(binding);
    }
    return result;
  }
  function applyPreset(settings, id) {
    return normalizeSettings({ ...PRESETS[id], keys: settings.keys });
  }
  function matchPreset(settings) {
    const normalized = normalizeSettings(settings);
    return Object.keys(PRESETS).find(id => Object.entries(PRESETS[id]).every(([key, value]) => normalized[key] === value)) || 'custom';
  }
  const api = { DEFAULTS, PRESETS, normalizeSettings, matchPreset, applyPreset, keyGroup, validBinding, bindingLabel, resolveEventCode, eventBinding };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else { window.CinnamonBoost = window.CinnamonBoost || {}; window.CinnamonBoost.settings = api; }
})();
