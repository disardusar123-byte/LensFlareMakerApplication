/* Component definitions: every editable property of every element lives here. */
'use strict';
const FF = window.FF || (window.FF = {});

(function () {
  const R = (k, label, min, max, def, step, extra) =>
    Object.assign({ k, label, type: 'range', min, max, def, step: step || 1 }, extra || {});
  const C = (k, label, def) => ({ k, label, type: 'color', def });
  const S = (k, label, options, def) => ({ k, label, type: 'select', options, def });
  const T = (k, label, def) => ({ k, label, type: 'toggle', def });

  const BLENDS = ['add', 'screen', 'lighten', 'normal', 'multiply', 'subtract'];

  /* Shared by every component */
  const COMMON = [
    { group: 'Basics', params: [
      R('opacity', 'Opacity', 0, 100, 100),
      R('brightness', 'Brightness', 0, 400, 100),
      R('intensity', 'Overall intensity', 0, 400, 100),
      C('color', 'Color', '#ffffff'),
      S('blend', 'Blend mode', BLENDS, 'add'),
      R('blur', 'Blur', 0, 100, 0),
      R('glow', 'Glow intensity', 0, 300, 0),
    ] },
    { group: 'Transform', params: [
      R('scale', 'Scale', 0, 500, 100),
      R('rotation', 'Rotation', -360, 360, 0, 0.5),
      R('x', 'Horizontal position', -150, 150, 0, 0.1),
      R('y', 'Vertical position', -150, 150, 0, 0.1),
      R('axis', 'Lens axis position', -100, 300, 0, 1,
        { hint: '0 = on the light, 100 = frame centre, 200 = mirrored' }),
    ] },
    { group: 'Animation', params: [
      R('spin', 'Spin (°/sec)', -180, 180, 0, 0.5),
      R('pulse', 'Pulse amount', 0, 100, 0),
      R('pulseSpeed', 'Pulse speed (Hz)', 0, 10, 1, 0.05),
      R('flicker', 'Flicker', 0, 100, 0),
      R('drift', 'Drift amount', 0, 50, 0, 0.1),
      R('driftSpeed', 'Drift speed (Hz)', 0, 5, 0.25, 0.01),
      R('timeOffset', 'Time offset (sec)', -10, 10, 0, 0.05,
        { hint: '0 keeps this element in sync with the others' }),
    ] },
  ];

  const TYPES = {
    core: { name: 'Central Light Source', cat: 'Light', icon: '✦', groups: [
      { group: 'Core', params: [
        C('coreColor', 'Core color', '#fffdf2'),
        R('coreBrightness', 'Core brightness', 0, 600, 260),
        R('coreSize', 'Light radius', 0, 30, 2.6, 0.1),
        R('lightIntensity', 'Light intensity', 0, 300, 100),
        R('highlight', 'Highlight intensity', 0, 300, 100),
      ] },
      { group: 'Glow', params: [
        R('glowRadius', 'Glow radius', 0, 150, 26, 0.5),
        R('softness', 'Glow softness', 0, 100, 50),
        R('diffusion', 'Light diffusion', 0, 100, 35),
        R('bloomAmt', 'Bloom intensity', 0, 300, 70),
      ] },
      { group: 'Tone', params: [
        R('exposure', 'Exposure (stops)', -4, 4, 0, 0.05),
        R('temperature', 'Temperature', -100, 100, 0),
        R('saturation', 'Saturation', 0, 200, 100),
        R('contrast', 'Contrast', 0, 200, 100),
      ] },
    ], defaults: { color: '#ffb03a' } },

    rays: { name: 'Starburst Rays', cat: 'Rays', icon: '✳', groups: [
      { group: 'Ray generator', params: [
        R('count', 'Number of rays', 1, 1500, 160),
        R('length', 'Ray length', 1, 200, 34, 0.5),
        R('thickness', 'Ray thickness', 0.02, 8, 0.22, 0.01),
        R('sharpness', 'Ray sharpness', 0, 100, 70),
        R('rayBrightness', 'Ray brightness', 0, 300, 55),
        R('spread', 'Ray spread (°)', 1, 360, 360),
        R('rayRotation', 'Ray rotation', -360, 360, 0, 0.5),
      ] },
      { group: 'Shape', params: [
        R('randomness', 'Randomness', 0, 100, 70),
        R('symmetry', 'Symmetry (folds)', 0, 16, 0),
        R('softness', 'Softness', 0, 100, 20),
        R('innerRadius', 'Inner radius', 0, 60, 0.5, 0.1),
        R('inner', 'Inner intensity', 0, 200, 100),
        R('outer', 'Outer intensity', 0, 200, 25),
        C('color2', 'Tip color', '#ff7a18'),
        R('seed', 'Random seed', 1, 999, 7),
      ] },
    ], defaults: { color: '#ffd27a' } },

    radial: { name: 'Radial Glow', cat: 'Light', icon: '◉', groups: [
      { group: 'Glow', params: [
        R('radius', 'Radius', 0, 300, 45, 0.5),
        R('falloff', 'Falloff', 0.3, 6, 2, 0.05),
        R('stretchX', 'Stretch X', 5, 500, 100),
        R('stretchY', 'Stretch Y', 5, 500, 100),
        C('color2', 'Outer color', '#c4560c'),
      ] },
    ], defaults: { color: '#ffa630', brightness: 60 } },

    streak: { name: 'Anamorphic Streak', cat: 'Streaks', icon: '━', groups: [
      { group: 'Size', params: [
        R('length', 'Horizontal length', 1, 400, 130),
        R('thickness', 'Vertical thickness', 0.05, 15, 0.55, 0.05),
        R('softness', 'Softness', 0, 100, 45),
        R('taper', 'Falloff', 0.2, 6, 1.3, 0.05),
      ] },
      { group: 'Light', params: [
        R('core', 'Core intensity', 0, 400, 120),
        R('center', 'Center brightness', 0, 400, 80),
        R('left', 'Left intensity', 0, 200, 100),
        R('right', 'Right intensity', 0, 200, 100),
        R('asym', 'Asymmetry', -100, 100, 0),
      ] },
      { group: 'Color', params: [
        T('useGradient', 'Gradient colors', true),
        C('color2', 'Middle color', '#1f8cff'),
        C('color3', 'End color', '#0a3cff'),
        R('rainbow', 'Rainbow dispersion', 0, 300, 0),
        R('rainbowPos', 'Rainbow position', 0, 100, 38),
        R('rainbowWidth', 'Rainbow width', 1, 100, 16),
        R('chroma', 'Chromatic aberration', 0, 100, 12),
      ] },
      { group: 'Multiple streaks', params: [
        R('count', 'Streak count', 1, 40, 1),
        R('spacing', 'Spacing', 0, 60, 4, 0.1),
        R('fan', 'Rotation between streaks', -90, 90, 0, 0.5),
        R('vary', 'Length variation', 0, 100, 40),
        R('seed', 'Random seed', 1, 999, 3),
      ] },
    ], defaults: { color: '#7fd4ff' } },

    secondary: { name: 'Secondary Light Streaks', cat: 'Streaks', icon: '≡', groups: [
      { group: 'Lines', params: [
        R('count', 'Line count', 1, 200, 8),
        R('length', 'Length', 1, 300, 55),
        R('thickness', 'Thickness', 0.02, 6, 0.2, 0.01),
        R('spreadX', 'Horizontal scatter', 0, 200, 40),
        R('spreadY', 'Vertical scatter', 0, 100, 7, 0.5),
        R('randomness', 'Length randomness', 0, 100, 70),
        R('seed', 'Random seed', 1, 999, 11),
      ] },
    ], defaults: { color: '#2f7dff', brightness: 60 } },

    chromatic: { name: 'Rainbow Chromatic Streaks', cat: 'Streaks', icon: '🌈', groups: [
      { group: 'Segments', params: [
        R('count', 'Segments per side', 1, 30, 2),
        R('distance', 'Distance from light', 0, 200, 42),
        R('gap', 'Gap between segments', 0, 100, 22),
        R('length', 'Segment length', 1, 150, 18),
        R('thickness', 'Thickness', 0.05, 10, 0.7, 0.05),
        R('hueShift', 'Hue shift', 0, 360, 0),
        R('hueSpan', 'Hue span', 30, 720, 300),
        R('sides', 'Mirror (0 right, 1 left, 2 both)', 0, 2, 2),
      ] },
    ], defaults: {} },

    ghosts: { name: 'Lens Ghosts', cat: 'Lens', icon: '◌', groups: [
      { group: 'Ghost chain', params: [
        R('count', 'Count', 1, 200, 6),
        R('spread', 'Spread along axis', 0, 400, 130),
        R('size', 'Size', 0.2, 80, 6, 0.1),
        R('sizeVar', 'Size variation', 0, 100, 60),
        R('softness', 'Softness', 0, 100, 30),
        R('rim', 'Rim brightness', 0, 300, 70),
        R('fill', 'Fill brightness', 0, 200, 40),
        R('sides', 'Sides (0 = circle)', 0, 12, 0),
        R('stretch', 'Stretch', 5, 800, 100),
        R('hueVar', 'Color variation', 0, 100, 25),
        R('jitter', 'Off-axis jitter', 0, 100, 5),
        R('seed', 'Random seed', 1, 999, 21),
      ] },
    ], defaults: { color: '#6f9dff', brightness: 25, axis: 100 } },

    rings: { name: 'Circular Lens Ring', cat: 'Rings', icon: '○', groups: [
      { group: 'Ring', params: [
        { k: 'inner', label: 'Inner radius', type: 'range', min: 0, max: 200, step: 0.1, virtual: true,
          get: (p) => Math.max(0, p.radius - p.thickness), set: (p, v) => { p.thickness = Math.max(0.05, p.radius - v); } },
        R('radius', 'Outer radius', 0.5, 200, 17, 0.1),
        R('thickness', 'Thickness', 0.05, 100, 1.4, 0.05),
        R('softness', 'Ring softness', 0, 100, 70),
        R('ellipseX', 'Elliptical distortion X', 10, 300, 100),
        R('ellipseY', 'Elliptical distortion Y', 10, 300, 100),
      ] },
      { group: 'Color', params: [
        C('color2', 'Gradient color', '#ff9a3c'),
        R('gradient', 'Gradient amount', 0, 100, 40),
        R('rainbow', 'Spectral color', 0, 100, 0),
        R('inside', 'Inner haze', 0, 100, 8),
      ] },
      { group: 'Arc', params: [
        R('arc', 'Visible arc (°)', 0, 360, 360),
        R('feather', 'Arc feather', 0, 100, 20),
        R('arcRotation', 'Arc rotation', -360, 360, 0),
      ] },
    ], defaults: { color: '#ffc060', brightness: 30 } },

    halos: { name: 'Concentric Halos', cat: 'Rings', icon: '◎', groups: [
      { group: 'Halos', params: [
        R('count', 'Ring count', 1, 40, 4),
        R('radius', 'First radius', 1, 150, 14, 0.5),
        R('spacing', 'Spacing', 0, 60, 6, 0.1),
        R('thickness', 'Thickness', 0.05, 30, 0.7, 0.05),
        R('softness', 'Softness', 0, 100, 60),
        R('offsetX', 'Center drift X', -30, 30, 0, 0.1),
        R('offsetY', 'Center drift Y', -30, 30, 2.5, 0.1),
        R('decay', 'Outer fade', 0, 100, 30),
        R('ellipseY', 'Elliptical distortion', 10, 300, 100),
        C('color2', 'Outer color', '#7a8cff'),
        R('fill', 'Disc fill', 0, 100, 10),
      ] },
    ], defaults: { color: '#ffb560', brightness: 16 } },

    artifacts: { name: 'Blue Lens Artifacts', cat: 'Lens', icon: '▬', groups: [
      { group: 'Artifacts', params: [
        R('count', 'Count', 1, 100, 9),
        R('spread', 'Spread along streak', 1, 300, 120),
        R('size', 'Size', 0.1, 30, 1.6, 0.1),
        R('stretch', 'Elongation', 20, 1500, 380),
        R('softness', 'Softness', 0, 100, 65),
        R('scatter', 'Vertical scatter', 0, 50, 0.6, 0.1),
        R('avoid', 'Keep clear of light', 0, 80, 10),
        R('seed', 'Random seed', 1, 999, 5),
      ] },
    ], defaults: { color: '#4aa8ff', brightness: 90 } },

    orbs: { name: 'Colored Reflection Orbs', cat: 'Lens', icon: '●', groups: [
      { group: 'Orbs', params: [
        R('count', 'Count', 1, 500, 14),
        R('areaX', 'Area width', 1, 300, 70),
        R('areaY', 'Area height', 1, 300, 45),
        R('size', 'Size', 0.1, 40, 1.8, 0.1),
        R('sizeVar', 'Size variation', 0, 100, 70),
        R('softness', 'Softness', 0, 100, 45),
        R('rim', 'Rim brightness', 0, 300, 40),
        R('hueVar', 'Color variation', 0, 100, 60),
        R('seed', 'Random seed', 1, 999, 31),
      ] },
    ], defaults: { color: '#ff8a50', brightness: 30 } },

    hexes: { name: 'Hexagonal Lens Artifacts', cat: 'Lens', icon: '⬡', groups: [
      { group: 'Hexagons', params: [
        R('count', 'Count', 1, 100, 4),
        R('spread', 'Spread along axis', 0, 400, 90),
        R('size', 'Size', 0.2, 60, 5, 0.1),
        R('sizeVar', 'Size variation', 0, 100, 60),
        R('softness', 'Softness', 0, 100, 18),
        R('rim', 'Rim brightness', 0, 300, 80),
        R('fill', 'Fill brightness', 0, 200, 45),
        R('tilt', 'Shape rotation', -180, 180, 0),
        R('hueVar', 'Color variation', 0, 100, 30),
        R('seed', 'Random seed', 1, 999, 41),
      ] },
    ], defaults: { color: '#58d0b0', brightness: 22, axis: 130 } },

    polygons: { name: 'Polygonal Reflection', cat: 'Lens', icon: '⬠', groups: [
      { group: 'Polygon', params: [
        R('sides', 'Sides', 3, 12, 5),
        R('size', 'Size', 0.5, 120, 14, 0.5),
        R('roundness', 'Roundness', 0, 100, 15),
        R('softness', 'Softness', 0, 100, 25),
        R('rim', 'Rim brightness', 0, 300, 60),
        R('fill', 'Fill brightness', 0, 200, 50),
        R('fringe', 'Color fringe', 0, 100, 35),
        R('stretch', 'Stretch', 10, 500, 100),
      ] },
    ], defaults: { color: '#a070ff', brightness: 20, axis: 160 } },

    spikes: { name: 'Diffraction Spikes', cat: 'Rays', icon: '✚', groups: [
      { group: 'Spikes', params: [
        R('count', 'Spike count', 1, 32, 6),
        R('length', 'Length', 1, 250, 45, 0.5),
        R('thickness', 'Thickness', 0.05, 8, 0.35, 0.01),
        R('sharpness', 'Sharpness', 0, 100, 85),
        R('alternate', 'Alternate length', 0, 100, 0),
        R('softness', 'Softness', 0, 100, 15),
        C('color2', 'Tip color', '#ff8c28'),
      ] },
    ], defaults: { color: '#ffe0a0', brightness: 80 } },

    scatter: { name: 'Atmospheric Scattering', cat: 'Glow', icon: '☁', groups: [
      { group: 'Atmosphere', params: [
        R('radius', 'Radius', 1, 300, 75),
        R('density', 'Density', 0, 300, 100),
        R('noise', 'Texture amount', 0, 100, 55),
        R('noiseScale', 'Texture scale', 1, 60, 9, 0.5),
        R('stretchX', 'Stretch X', 10, 400, 140),
        R('evolve', 'Evolve speed', 0, 100, 0),
        R('seed', 'Random seed', 1, 999, 17),
      ] },
    ], defaults: { color: '#b06a28', brightness: 18 } },

    bloom: { name: 'Bloom & Soft Glow', cat: 'Glow', icon: '✺', groups: [
      { group: 'Bloom', params: [
        R('radius', 'Spread', 1, 300, 90),
        R('tight', 'Tight glow', 0, 200, 60),
        R('wide', 'Wide glow', 0, 200, 35),
        R('stretchX', 'Stretch X', 10, 400, 100),
      ] },
    ], defaults: { color: '#ff9d3c', brightness: 40 } },

    custom: { name: 'Custom Light Element', cat: 'Custom', icon: '✎', groups: [
      { group: 'Element', params: [
        S('shape', 'Shape', ['disc', 'ring', 'star', 'line', 'cross', 'polygon', 'image'], 'star'),
        { k: 'image', label: 'Image (black background PNG/JPG)', type: 'image', def: '' },
        R('size', 'Size', 0.2, 200, 12, 0.1),
        R('stretch', 'Stretch', 5, 800, 100),
        R('points', 'Points / sides', 2, 24, 4),
        R('softness', 'Softness', 0, 100, 30),
        R('repeat', 'Copies', 1, 100, 1),
        R('repeatStep', 'Copy distance', -100, 100, 12, 0.5),
        R('repeatScale', 'Copy scale step', -50, 50, 0),
        R('repeatRot', 'Copy rotation step', -180, 180, 0),
      ] },
    ], defaults: {} },
  };

  const ORDER = ['core', 'rays', 'radial', 'streak', 'secondary', 'chromatic', 'ghosts', 'rings', 'halos',
    'artifacts', 'orbs', 'hexes', 'polygons', 'spikes', 'scatter', 'bloom', 'custom'];

  const GLOBAL = [
    { group: 'Light position', params: [
      R('x', 'Horizontal position', -100, 100, 0, 0.1),
      R('y', 'Vertical position', -100, 100, 0, 0.1),
      R('scale', 'Scale', 0, 400, 100),
      R('rotation', 'Rotation', -360, 360, 0, 0.5),
    ] },
    { group: 'Light', params: [
      R('brightness', 'Brightness', 0, 400, 100),
      R('opacity', 'Opacity', 0, 100, 100),
      R('glow', 'Glow intensity', 0, 300, 100),
      C('tint', 'Global tint', '#ffffff'),
      R('tintAmt', 'Tint amount', 0, 100, 0),
      R('streakLength', 'Streak length multiplier', 0, 300, 100),
      R('ringSize', 'Ring size multiplier', 0, 300, 100),
    ] },
    { group: 'Camera & grade', params: [
      R('exposure', 'Exposure (stops)', -4, 4, 0, 0.05),
      R('temperature', 'Temperature', -100, 100, 0),
      R('saturation', 'Saturation', 0, 200, 100),
      R('contrast', 'Contrast', 50, 200, 100),
      R('bloom', 'Optical bloom', 0, 200, 35),
      R('highlight', 'Highlight whitening', 0, 100, 50),
      R('aberration', 'Lens chromatic aberration', 0, 100, 8),
      R('distortion', 'Lens distortion', -100, 100, 0),
      R('grain', 'Film grain', 0, 100, 0),
      C('background', 'Background', '#000000'),
    ] },
  ];

  const paramCache = {};
  function paramsFor(type) {
    if (paramCache[type]) return paramCache[type];
    const t = TYPES[type];
    const list = [];
    for (const g of [...t.groups, ...COMMON]) for (const p of g.params) {
      const q = Object.assign({}, p);
      if (t.defaults && q.k in t.defaults) q.def = t.defaults[q.k];
      list.push(q);
    }
    const map = {};
    for (const p of list) map[p.k] = p;
    return (paramCache[type] = { list, map });
  }

  const globalMap = {};
  for (const g of GLOBAL) for (const p of g.params) globalMap[p.k] = p;

  let uid = 0;
  const newId = () => 'l' + Date.now().toString(36) + (uid++).toString(36) + Math.floor(Math.random() * 1e4).toString(36);

  function makeLayer(type, over, name) {
    const p = {};
    for (const d of paramsFor(type).list) if (!d.virtual) p[d.k] = d.def;
    Object.assign(p, over || {});
    return { id: newId(), type, name: name || TYPES[type].name, enabled: true, visible: true, p, keys: {} };
  }

  function makeGlobal(over) {
    const p = {};
    for (const k in globalMap) p[k] = globalMap[k].def;
    return Object.assign(p, over || {});
  }

  /* Accepts anything loaded from disk and returns a safe, complete document. */
  function normalize(raw) {
    const out = {
      version: 1,
      name: String((raw && raw.name) || 'Untitled').slice(0, 80),
      frame: raw && ['16:9', '9:16', '1:1', '4:5', '21:9'].includes(raw.frame) ? raw.frame : '16:9',
      global: makeGlobal(),
      gkeys: {},
      anim: Object.assign({ duration: 4, fps: 30 }, (raw && raw.anim) || {}),
      layers: [],
    };
    out.anim.duration = clamp(+out.anim.duration || 4, 0.2, 60);
    out.anim.fps = clamp(Math.round(+out.anim.fps) || 30, 1, 120);
    if (!raw) return out;
    copyParams(raw.global, out.global, globalMap);
    copyKeys(raw.gkeys, out.gkeys, globalMap);
    for (const l of Array.isArray(raw.layers) ? raw.layers : []) {
      if (!l || !TYPES[l.type]) continue;
      const n = makeLayer(l.type, null, String(l.name || TYPES[l.type].name).slice(0, 80));
      if (l.id) n.id = String(l.id).replace(/[^a-z0-9_-]/gi, '') || n.id;
      n.enabled = l.enabled !== false;
      n.visible = l.visible !== false;
      const map = paramsFor(l.type).map;
      copyParams(l.p, n.p, map);
      copyKeys(l.keys, n.keys, Object.assign({ visible: { type: 'toggle' } }, map));
      out.layers.push(n);
    }
    return out;
  }

  function validValue(d, v) {
    if (d.type === 'range') return Number.isFinite(v);
    if (d.type === 'color') return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
    if (d.type === 'select') return d.options.includes(v);
    if (d.type === 'toggle') return typeof v === 'boolean';
    if (d.type === 'image') return typeof v === 'string' && (v === '' || v.startsWith('data:image/'));
    return false;
  }
  /* Ranges are clamped with head-room: typed values may exceed the slider, but not without limit. */
  function safeValue(d, v) {
    if (d.type !== 'range') return v;
    const span = d.max - d.min;
    const lo = d.min >= 0 ? d.min : d.min - span;
    const hi = d.k === 'count' || d.k === 'repeat' ? d.max : d.max + span;
    return clamp(v, lo, hi);
  }
  function copyParams(src, dst, map) {
    if (!src) return;
    for (const k in dst) if (map[k] && k in src && validValue(map[k], src[k])) dst[k] = safeValue(map[k], src[k]);
  }
  function copyKeys(src, dst, map) {
    if (!src) return;
    for (const k in src) {
      if (!map[k] || !Array.isArray(src[k])) continue;
      const list = src[k].filter((q) => q && Number.isFinite(q.t) && validValue(map[k], q.v))
        .map((q) => ({ t: q.t, v: safeValue(map[k], q.v), e: q.e || 'ease-in-out', bz: Array.isArray(q.bz) ? q.bz.slice(0, 4).map(Number) : undefined }))
        .sort((a, b) => a.t - b.t);
      if (list.length) dst[k] = list;
    }
  }

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  Object.assign(FF, { TYPES, ORDER, COMMON, GLOBAL, BLENDS, paramsFor, globalMap, makeLayer, makeGlobal, normalize, newId, clamp });
})();
