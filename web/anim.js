/* Keyframes, easing and per-component motion. */
'use strict';
(function () {
  const FF = window.FF;
  const EASINGS = ['linear', 'ease-in', 'ease-out', 'ease-in-out', 'hold', 'custom'];
  const PRESET_BZ = { 'ease-in': [0.42, 0, 1, 1], 'ease-out': [0, 0, 0.58, 1], 'ease-in-out': [0.42, 0, 0.58, 1] };

  /* CSS-style cubic bezier: solve x(s) = u, return y(s). */
  function bezier(x1, y1, x2, y2, u) {
    x1 = FF.clamp(x1, 0, 1); x2 = FF.clamp(x2, 0, 1);
    const f = (a, b, s) => 3 * a * s * (1 - s) * (1 - s) + 3 * b * s * s * (1 - s) + s * s * s;
    let lo = 0, hi = 1, s = u;
    for (let i = 0; i < 24; i++) {
      s = (lo + hi) / 2;
      if (f(x1, x2, s) < u) lo = s; else hi = s;
    }
    return f(y1, y2, s);
  }

  function ease(key, u) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    if (key.e === 'hold') return 0;
    if (key.e === 'linear') return u;
    const b = key.e === 'custom' && key.bz ? key.bz : PRESET_BZ[key.e] || PRESET_BZ['ease-in-out'];
    return bezier(b[0], b[1], b[2], b[3], u);
  }

  function lerpValue(a, b, u) {
    if (typeof a === 'number') return a + (b - a) * u;
    if (typeof a === 'string' && a[0] === '#') {
      const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
      let out = 0;
      for (const sh of [16, 8, 0]) {
        const ca = (x >> sh) & 255, cb = (y >> sh) & 255;
        out |= FF.clamp(Math.round(ca + (cb - ca) * u), 0, 255) << sh;
      }
      return '#' + out.toString(16).padStart(6, '0');
    }
    return u >= 1 ? b : a;
  }

  /* The easing stored on a key shapes the segment that starts at that key. */
  function valueAt(keys, t) {
    if (t <= keys[0].t) return keys[0].v;
    const last = keys[keys.length - 1];
    if (t >= last.t) return last.v;
    let i = 0;
    while (keys[i + 1].t < t) i++;
    const a = keys[i], b = keys[i + 1];
    return lerpValue(a.v, b.v, ease(a, (t - a.t) / (b.t - a.t || 1)));
  }

  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  function vnoise(x) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return hash(i) * (1 - u) + hash(i + 1) * u;
  }

  function evalGlobal(doc, t) {
    const g = Object.assign({}, doc.global);
    for (const k in doc.gkeys) if (doc.gkeys[k].length) g[k] = valueAt(doc.gkeys[k], t);
    return g;
  }

  /* Resolve one layer at time t: keyframes first, then procedural motion. */
  function evalLayer(layer, t, index) {
    const p = Object.assign({}, layer.p);
    let visible = layer.visible;
    for (const k in layer.keys) {
      const keys = layer.keys[k];
      if (!keys.length) continue;
      if (k === 'visible') visible = valueAt(keys, t);
      else p[k] = valueAt(keys, t);
    }
    const lt = t + (p.timeOffset || 0);
    let gain = 1;
    if (p.spin) p.rotation += p.spin * lt;
    if (p.pulse) gain *= Math.max(0, 1 + (p.pulse / 100) * Math.sin(lt * p.pulseSpeed * Math.PI * 2));
    if (p.flicker) gain *= Math.max(0, 1 + (p.flicker / 100) * (vnoise(lt * 14 + (index || 0) * 37.7) - 0.5) * 1.6);
    if (p.drift) {
      p.x += p.drift * Math.sin(lt * p.driftSpeed * Math.PI * 2);
      p.y += p.drift * 0.6 * Math.sin(lt * p.driftSpeed * Math.PI * 2 * 1.31 + 1.7);
    }
    p._gain = gain;
    p._time = lt;
    return { p, visible };
  }

  Object.assign(FF, { EASINGS, bezier, ease, valueAt, evalGlobal, evalLayer });
})();
