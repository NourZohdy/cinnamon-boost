(() => {
  // While it plays, LS draws the same wave again 60 times a second, each time from every sample of the file (5.7 million for
  // two minutes). LS's own drawing code stays; it gets ready-made low/high values, and is not called when nothing changed.
  const BLOCK = 64, blocks = new WeakMap(), done = new WeakSet();   // blocks: samples -> { lo, hi } of each 64 samples
  function lowHigh(samples, from, to, [lo, hi] = [samples[from], samples[from]]) {
    for (let i = from; i < to; i++) { const v = samples[i]; if (v > hi) hi = v; else if (v < lo) lo = v; }
    return [lo, hi];
  }
  function blocksOf(samples) {
    let b = blocks.get(samples);
    if (!b) {
      const n = Math.floor(samples.length / BLOCK);
      b = { lo: new Float32Array(n), hi: new Float32Array(n) };
      for (let i = 0; i < n; i++) [b.lo[i], b.hi[i]] = lowHigh(samples, i * BLOCK, (i + 1) * BLOCK);
      blocks.set(samples, b);
    }
    return b;
  }
  // Exact lowest and highest sample of samples[from..to): whole blocks, plus the loose samples at both ends.
  function rangeOf(samples, from, to) {
    const first = Math.ceil(from / BLOCK), last = Math.floor(to / BLOCK);
    if (first >= last) return lowHigh(samples, from, to);
    const { lo, hi } = blocksOf(samples);
    let found = lowHigh(samples, from, first * BLOCK);
    for (let i = first; i < last; i++) { if (lo[i] < found[0]) found[0] = lo[i]; if (hi[i] > found[1]) found[1] = hi[i]; }
    return lowHigh(samples, last * BLOCK, to, found);
  }
  const index = (v, length) => { v = Math.trunc(v) || 0; return v < 0 ? Math.max(0, length + v) : Math.min(v, length); };   // as Array.slice reads it

  function speedUp(ws) {
    // samplesPerChunk: a newer LS that loads the sound in pieces, where reading a piece downloads it. Left alone.
    const r = ws?.visualizer?.waveformRenderer;
    if (!r?.audio || done.has(r) || r.audio.decoder?.samplesPerChunk || typeof r.renderWave !== 'function' || typeof r.renderSlice !== 'function') return;
    done.add(r);
    const { renderWave, renderSlice } = r;
    let used = false, drawn = '', same = false;
    // LS cuts out the visible samples, then one piece per pixel, and only wants the lowest and highest of each piece.
    const quick = samples => ({ length: samples.length, slice(from, to) {
      const length = to - from;
      return { length, slice(a, b) { used = true; a = index(a, length); b = index(b, length); return a < b ? rangeOf(samples, from + a, from + b) : []; } };
    } });
    r.renderSlice = function (...args) {
      const audio = Object.create(this.audio, { chunks: { value: this.audio.chunks?.map(channel => channel.map(quick)) } });
      return renderSlice.apply(Object.create(this, { audio: { value: audio } }), args);
    };
    r.renderWave = function (context, channel, layer, from, to) {
      const canvas = layer.context;
      if (channel === 0) {
        const wanted = [context.width, context.zoom, context.scrollLeftPx, context.samplesPerPx, context.dataLength, ...Object.values(this.config)].join();
        same = wanted === drawn && canvas?.textAlign === 'end'
          && this.lastWaveformRenderedWidth === context.width && this.lastWaveformRenderedScrollLeftPx === context.scrollLeftPx;
        drawn = wanted;
      }
      if (same) return false;
      let result;
      try { result = renderWave.call(this, context, channel, layer, from, to); } catch (_) { used = false; }
      if (!used && to > from) {                 // another LS version, which reads its samples in its own way: step aside for good
        Object.assign(r, { renderWave, renderSlice });
        return renderWave.call(this, context, channel, layer, from, to);
      }
      if (canvas) canvas.textAlign = 'end';     // a mark: resizing a canvas wipes it and resets this unused setting
      return result;
    };
  }
  window.CinnamonBoost.features.wave = { start(ctx) {
    ctx.scheduler.onFrame(4, () => speedUp(ctx.editing().ws));
    return { speedUp };
  } };
})();
