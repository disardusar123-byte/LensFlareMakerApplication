/* Writer for .ofp flare preset files (experimental).
 * The format is undocumented. The file layout and settings were worked out from real files, and FlareForge
 * elements have no exact equivalent in it, so each one is rebuilt from the closest object type. The mapping
 * is the reverse of ofp.js, so a file written here reads back into FlareForge with about the same layout.
 * Keyframes are not carried over: the file holds the flare as it looks at one moment. */
'use strict';
(function () {
  const FF = window.FF;
  const clamp = FF.clamp;
  const MAX_OBJECTS = 200;

  /* ---------------------------------------------------------- bytes */
  function encode(objects) {
    const out = [0x4f, 0x46, 0x50, 0x03];
    const scratch = new DataView(new ArrayBuffer(32));
    const field = (tag, bytes) => {
      out.push(tag & 255, tag >> 8, bytes.length & 255, bytes.length >> 8);
      for (const b of bytes) out.push(b);
    };
    const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    const value = (kind, v) => {
      new Uint8Array(scratch.buffer).fill(0);
      if (kind === 0) scratch.setFloat32(0, v, true);
      else if (kind === 1) { scratch.setFloat32(0, v[0], true); scratch.setFloat32(4, v[1], true); scratch.setUint32(8, 1, true); }
      else if (kind === 2) for (let k = 0; k < 3; k++) scratch.setUint8(k, parseInt(v.slice(k * 2, k * 2 + 2), 16));
      else if (kind === 3 || kind === 4) scratch.setInt32(0, Math.round(v), true);
      return new Uint8Array(scratch.buffer);
    };
    const settings = (type, set) => {
      for (const [id, kind, def] of FF.ofpTemplates[type]) {
        field(50, u32(id));
        field(51, u32(kind));
        field(52, value(kind, set && id in set ? set[id] : def));
        field(2000, [0]);
      }
    };
    field(3000, [0]);
    settings(0);
    field(4000, [0]);
    for (const o of objects) {
      field(1, u32(o.type));
      const name = new Uint8Array(64);
      const clean = o.name.replace(/[^\x20-\x7e]/g, '').trim() || 'Object';
      for (let k = 0; k < Math.min(63, clean.length); k++) name[k] = clean.charCodeAt(k);
      field(2, name);
      field(3, [0]);
      field(4, [0]);
      settings(o.type, o.set);
      field(1000, [0]);
    }
    return new Uint8Array(out);
  }

  /* ---------------------------------------------------------- layers to objects */
  const hex = (rgb) => rgb.map((c) => Math.round(clamp(c, 0, 1) * 255).toString(16).padStart(2, '0')).join('');

  function hsv(h, s) {
    const f = (n) => { const k = (n + h / 60) % 6; return 1 - s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return [f(5), f(3), f(1)];
  }

  /* One layer's shared numbers, plus `add` to place an object. Offsets dx/dy are in % of the short frame side. */
  function context(doc, g, layer, p, out) {
    const [W, H] = ({ '16:9': [16, 9], '9:16': [9, 16], '1:1': [1, 1], '4:5': [4, 5], '21:9': [21, 9] })[doc.frame];
    const U = Math.min(W, H);
    const tint = FF.rgb(g.tint), ta = g.tintAmt / 100;
    const col = (h) => { const c = FF.rgb(h); return c.map((v, k) => v + (tint[k] - v) * ta); };
    const rot = g.rotation + p.rotation;
    const grot = (g.rotation * Math.PI) / 180;
    // Layer offsets turn with the whole flare, in screen space.
    const ox = (p.x / 100) * W, oy = (p.y / 100) * H;
    const baseX = ((Math.cos(grot) * ox - Math.sin(grot) * oy) / W) * 100;
    const baseY = ((Math.sin(grot) * ox + Math.cos(grot) * oy) / H) * 100;
    const S = (g.scale / 100) * (p.scale / 100);
    const I = (p.opacity / 100) * (p.brightness / 100) * (p.intensity / 100) * (g.brightness / 100) * (g.opacity / 100);

    const add = (type, o) => {
      const r = o.rot === undefined ? rot : o.rot;
      const rr = (r * Math.PI) / 180, dx = o.dx || 0, dy = o.dy || 0;
      const x = baseX + ((Math.cos(rr) * dx - Math.sin(rr) * dy) * U) / W;
      const y = baseY + ((Math.sin(rr) * dx + Math.cos(rr) * dy) * U) / H;
      const brightness = clamp(o.b, 0, 1000);
      if (!(brightness > 0.05) || !(o.scale > 0)) return;
      const set = Object.assign({
        0: brightness,
        1: clamp(o.scale, 0.1, 1000),
        2: [p.axis, 0],
        3: [clamp(x, -200, 200), clamp(y, -200, 200)],
        4: hex(o.color || col(p.color)),
        5: ((r % 360) + 360) % 360,
        8: o.stretch === undefined ? 1 : clamp(o.stretch, 0.05, 64),
        85: o.squash || [100, 100],
      }, o.set);
      out.push({ type, name: layer.name + (o.suffix ? ' ' + o.suffix : ''), set });
    };
    return { W, H, U, col, rot, S, I, add };
  }

  /* Glow: small scales read as a light point, large ones as a soft wash (ffb = wanted brightness, %). */
  function wash(c, ffb, radius, o) {
    const scale = Math.max(16.5, radius / 1.3);
    c.add(1, Object.assign({ b: ffb / 0.55 / Math.min(1, 70 / (scale * 1.3)), scale }, o));
  }

  function streak(c, g, o) {
    const length = o.length * c.S * (g.streakLength / 100), thickness = o.thickness * c.S;
    const scale = clamp((length / 150) * 100, 0.1, 1000);
    c.add(2, Object.assign({
      b: o.ff / 0.85, scale,
      set: { 32: 1, 67: 110, 69: clamp((thickness / 0.9 / (scale / 100)) * 40, 3, 300) },
    }, o.pos));
  }

  function iris(c, o) {
    c.add(15, Object.assign({
      b: o.ff / 0.18, scale: (o.size * c.S) / 0.14, stretch: (o.stretch || 100) / 100,
      set: { 12: o.sides >= 3 ? clamp(o.sides, 3, 12) : 10 },
    }, o.pos));
  }

  function ring(c, g, o) {
    const radius = o.radius * c.S * (g.ringSize / 100);
    const thickness = o.thickness * c.S * (g.ringSize / 100);
    if (!(radius > 0)) return;
    c.add(6, Object.assign({
      b: o.ff / 0.2, scale: radius / 0.24, squash: o.ellipse,
      set: {
        56: clamp((thickness / radius / 0.4) * 100, 2.5, 100),
        49: o.arc >= 360 ? 360 : clamp(o.arc, 5, 360),
        60: ((o.arcRotation % 360) + 360) % 360,
        50: clamp(o.feather / 2.5, 0, 40),
      },
    }, o.pos));
  }

  const RULES = {
    core(c, p) {
      const k = c.I * Math.pow(2, p.exposure) * (p.lightIntensity / 100);
      c.add(1, { b: (p.coreBrightness * k) / 1.7, scale: clamp((p.coreSize * c.S) / 0.32, 0.5, 16), color: c.col(p.coreColor), suffix: 'core' });
      wash(c, 55 * k * (p.glowRadius > 0 ? 1 : 0), p.glowRadius * c.S, { suffix: 'glow' });
    },
    radial(c, p) {
      wash(c, 100 * c.I, p.radius * c.S, { squash: [p.stretchX, p.stretchY] });
    },
    bloom(c, p) {
      wash(c, p.tight * c.I, p.radius * 0.45 * c.S, { squash: [p.stretchX, 100], suffix: 'tight' });
      wash(c, 0.6 * p.wide * c.I, p.radius * 1.6 * c.S, { squash: [p.stretchX, 100], suffix: 'wide' });
    },
    rays(c, p, g, note) {
      if (p.spread < 360) note('Partial ray spread became a full circle of rays');
      const soft = p.thickness >= 0.8 || p.softness >= 50;
      const count = Math.round(p.count);
      c.add(soft ? 5 : 8, {
        b: ((p.rayBrightness * c.I) / 0.3) * Math.max(1, count / 500),
        scale: ((p.length * c.S) / (soft ? 40 : 55)) * 100,
        rot: c.rot + p.rayRotation,
        set: { 52: clamp(count, 4, 500), 18: 5000 + (p.seed % 100) / 10 },
      });
    },
    spikes(c, p, g) {
      const count = Math.round(p.count);
      if (count < 2) return streak(c, g, { ff: 100 * c.I, length: p.length / 2, thickness: p.thickness, pos: {} });
      c.add(2, {
        b: 100 * c.I, scale: ((p.length * c.S) / 56) * 100,
        set: { 32: count, 68: 200, 69: clamp(((p.thickness * c.S) / 1.2) * 100, 3, 300) },
      });
    },
    streak(c, p, g, note) {
      const rand = FF.rng(p.seed);
      const total = Math.round(p.count), n = Math.min(total, 12);
      if (total > n) note('Only the first 12 lines of a multi-streak were kept');
      if (p.rainbow > 0) {
        // Short coloured pieces stand in for the dispersion bands on each side.
        note('Rainbow dispersion became small coloured streaks');
        const half = ((p.length * g.streakLength) / 100) * (c.W / c.U); // half length, % of the short side
        const tint = c.col('#ffffff');
        for (const side of [-1, 1]) {
          for (let k = 0; k < 5; k++) {
            const at = clamp(p.rainbowPos + (k / 4 - 0.5) * p.rainbowWidth * 2, 2, 100) / 100;
            streak(c, g, {
              ff: 40 * c.I * (p.rainbow / 100), length: (p.length * p.rainbowWidth) / 200, thickness: p.thickness * 2,
              pos: { dx: side * at * half * c.S, color: hsv(k * 62, 0.92).map((v, j) => v * tint[j]), suffix: 'spectrum' },
            });
          }
        }
      }
      const twoTone = p.useGradient && p.color2 !== p.color;
      for (let i = 0; i < n; i++) {
        const m = i - (n - 1) / 2;
        const length = n > 1 ? p.length * (1 - (p.vary / 100) * rand() * 0.8) : p.length;
        const bright = n > 1 ? 1 - (p.vary / 100) * rand() * 0.6 : 1;
        const pos = { rot: c.rot + m * p.fan, dy: m * p.spacing * c.S };
        streak(c, g, { ff: 100 * c.I * bright, length, thickness: p.thickness, pos: Object.assign({ color: c.col(twoTone ? p.color2 : p.color) }, pos) });
        if (twoTone) streak(c, g, { ff: 70 * c.I * bright, length: length * 0.45, thickness: p.thickness * 0.8, pos: Object.assign({ suffix: 'centre' }, pos) });
      }
    },
    secondary(c, p, g, note) {
      const rand = FF.rng(p.seed);
      const total = Math.round(p.count), n = Math.min(total, 16);
      if (total > n) note('Only 16 of the secondary lines were kept');
      for (let i = 0; i < n; i++) {
        const dx = (rand() - 0.5) * p.spreadX * (c.W / c.U) * c.S;
        const dy = (rand() - 0.5) * 2 * p.spreadY * c.S;
        const length = (p.length / 2) * (1 - (p.randomness / 100) * rand() * 0.85);
        const b = 1 - rand() * 0.65;
        rand(); // the preview draws one more random number per line (its width)
        streak(c, g, { ff: 100 * c.I * b, length, thickness: p.thickness, pos: { dx, dy } });
      }
    },
    chromatic(c, p, g) {
      const n = Math.min(Math.round(p.count), 6), sides = Math.round(p.sides);
      const half = (c.W / c.U / 2) * 100; // half the frame width, in % of the short side
      const len = p.length / 100, gap = p.gap / 100, tint = c.col(p.color);
      for (const side of sides === 0 ? [1] : sides === 1 ? [-1] : [1, -1]) {
        for (let i = 0; i < n; i++) {
          const r0 = p.distance / 100 + i * (len + gap);
          const fade = 1 - (i / (Math.round(p.count) + 1)) * 0.6;
          const start = p.hueShift + (side < 0 ? p.hueSpan : 0) + i * 25;
          for (let k = 0; k < 3; k++) { // three colour steps stand in for the spectrum
            const u = (k + 0.5) / 3;
            const rgb = hsv((((start + u * side * p.hueSpan) % 360) + 360) % 360, 0.92).map((v, j) => v * tint[j]);
            streak(c, g, {
              ff: 130 * c.I * fade, length: len * 24, thickness: p.thickness,
              pos: { dx: side * (r0 + u * len) * half * c.S, color: rgb, suffix: (side > 0 ? 'R' : 'L') + (i + 1) },
            });
          }
        }
      }
    },
    ghosts(c, p) {
      const count = clamp(Math.round(p.count), 1, 60);
      const size = clamp(p.size * c.S, 0.3, 80);
      const crowd = Math.min(1, Math.pow(0.15 / (count * (size / 100) * (size / 100)), 0.6));
      const ff = 100 * c.I;
      c.add(count > 1 ? 4 : 15, {
        b: count > 1 ? ff / (0.3 * crowd) : ff / 0.18, scale: size / 0.14, stretch: p.stretch / 100,
        set: { 12: p.sides >= 3 ? p.sides : 10, 13: clamp(p.spread / 1.5, 0, 500), 14: count, 18: 5000 + (p.seed % 500) / 10 },
      });
    },
    hexes(c, p) {
      const count = clamp(Math.round(p.count), 1, 60);
      const size = clamp(p.size * c.S, 0.3, 80);
      const crowd = Math.min(1, Math.pow(0.15 / (count * (size / 100) * (size / 100)), 0.6));
      c.add(count > 1 ? 4 : 15, {
        b: count > 1 ? (100 * c.I) / (0.3 * crowd) : (100 * c.I) / 0.18, scale: size / 0.14, rot: c.rot + p.tilt,
        set: { 12: 6, 13: clamp(p.spread / 1.5, 0, 500), 14: count, 18: 5000 + (p.seed % 500) / 10 },
      });
    },
    polygons(c, p) {
      iris(c, { ff: 100 * c.I, size: p.size, sides: Math.round(p.sides), stretch: p.stretch, pos: {} });
    },
    artifacts(c, p, g, note) {
      const rand = FF.rng(p.seed);
      const total = Math.round(p.count), n = Math.min(total, 24);
      if (total > n) note('Only 24 of the blue artifacts were kept');
      const half = (c.W / c.U / 2) * 100;
      for (let i = 0; i < n; i++) {
        const side = rand() > 0.5 ? 1 : -1;
        const dx = side * (p.avoid / 100 + (rand() * Math.max(0, p.spread - p.avoid)) / 100) * half * c.S;
        const dy = (rand() - 0.5) * 2 * p.scatter * c.S;
        const size = p.size * (0.35 + rand() * 0.9);
        const b = 0.3 + rand() * 0.7;
        iris(c, { ff: 100 * c.I * b, size: size * 0.5, sides: 0, stretch: p.stretch * 2, pos: { dx, dy } });
      }
    },
    orbs(c, p) {
      const total = Math.round(p.count);
      if (total >= 40) {
        const scale = 100 * c.S;
        c.add(14, { b: (100 * c.I) / 0.35, scale, set: { 14: clamp(total, 40, 1000), 63: clamp((p.size * c.S * 1500) / Math.max(scale, 20), 10, 80), 18: 5000 + (p.seed % 800) / 10 } });
        return;
      }
      const rand = FF.rng(p.seed);
      for (let i = 0; i < total; i++) {
        const dx = (rand() - 0.5) * p.areaX * (c.W / c.U) * c.S;
        const dy = (rand() - 0.5) * p.areaY * (c.H / c.U) * c.S;
        const size = p.size * Math.max(0.12, 1 - (p.sizeVar / 100) * (rand() * 1.1 - 0.3));
        const color = FF.hueShiftColor(c.col(p.color), (rand() - 0.5) * (p.hueVar / 100));
        const b = 0.25 + rand() * 0.75;
        iris(c, { ff: 100 * c.I * b, size, sides: 0, pos: { dx, dy, color } });
      }
    },
    rings(c, p, g) {
      // Hoop objects are closer for rainbow arcs, but they cannot sit along the lens axis.
      if (p.rainbow >= 50 && !p.axis) {
        c.add(7, {
          b: (100 * c.I) / 0.22, scale: (p.radius * c.S * (g.ringSize / 100)) / 0.38,
          set: { 49: clamp(p.arc / 1.6, 0, 322), 103: ((p.arcRotation % 360) + 360) % 360 + 180 },
        });
        return;
      }
      ring(c, g, { ff: 100 * c.I, radius: p.radius, thickness: p.thickness, arc: p.arc, arcRotation: p.arcRotation, feather: p.feather, ellipse: [p.ellipseX, p.ellipseY], pos: {} });
    },
    halos(c, p, g, note) {
      const total = Math.round(p.count), n = Math.min(total, 12);
      if (total > n) note('Only 12 of the concentric halos were kept');
      const base = c.col(p.color), end = c.col(p.color2);
      for (let i = 0; i < n; i++) {
        const t = total > 1 ? i / (total - 1) : 0;
        ring(c, g, {
          ff: 100 * c.I * (1 - (p.decay / 100) * t), radius: p.radius + i * p.spacing, thickness: p.thickness, arc: 360, arcRotation: 0, feather: 0,
          ellipse: [100, p.ellipseY],
          pos: { dx: p.offsetX * c.S * i, dy: p.offsetY * c.S * i, color: base.map((v, k) => v + (end[k] - v) * t), suffix: String(i + 1) },
        });
      }
    },
    scatter(c, p, g, note) {
      note('Atmosphere texture became a Caustic object, which looks different');
      c.add(12, { b: (p.density * c.I) / 0.3, scale: (p.radius * c.S) / 0.55, squash: [p.stretchX, 100] });
    },
    custom(c, p, g, note) {
      if (p.shape === 'image') return note('Image elements were left out');
      const total = Math.round(p.repeat), n = Math.min(total, 24);
      if (total > n) note('Only 24 copies of a repeated element were kept');
      const points = Math.round(p.points);
      for (let i = 0; i < n; i++) {
        const size = p.size * Math.max(0.02, 1 + (i * p.repeatScale) / 100);
        const pos = { dx: i * p.repeatStep * c.S, rot: c.rot + i * p.repeatRot };
        const ff = 100 * c.I;
        if (p.shape === 'disc') iris(c, { ff, size, sides: 0, stretch: p.stretch, pos });
        else if (p.shape === 'polygon') iris(c, { ff, size, sides: Math.max(3, points), stretch: p.stretch, pos });
        else if (p.shape === 'ring') ring(c, g, { ff, radius: size, thickness: size * (0.03 + (p.softness / 100) * 0.2), arc: 360, arcRotation: 0, feather: 0, ellipse: [p.stretch, 100], pos });
        else if (p.shape === 'line') streak(c, g, { ff, length: (size * p.stretch * c.U) / c.W / 100, thickness: size * 0.04, pos });
        else {
          const arms = p.shape === 'cross' ? 4 : clamp(points, 2, 32);
          c.add(2, Object.assign({ b: ff, scale: ((size * c.S) / 56) * 100, set: { 32: arms, 68: 200, 69: 40 } }, pos));
        }
      }
    },
  };

  /* Builds the file for the flare as it looks at time t. Returns the bytes, object count and what was lost. */
  function write(doc, t) {
    const time = t || 0;
    const g = FF.evalGlobal(doc, time);
    const objects = [], notes = new Set();
    const note = (s) => notes.add(s);
    let keyed = Object.keys(doc.gkeys || {}).length > 0;
    doc.layers.forEach((layer, i) => {
      if (!layer.enabled) return;
      const { p, visible } = FF.evalLayer(layer, time, i);
      if (Object.keys(layer.keys || {}).length || p.spin || p.pulse || p.flicker || p.drift) keyed = true;
      if (!visible) return;
      if (p.blend === 'multiply' || p.blend === 'subtract') return note('Darkening layers (multiply or subtract) were left out');
      if (p.blur > 0 || p.glow > 0) note('Per-layer blur and glow were not carried over');
      RULES[layer.type](context(doc, g, layer, p, objects), p, g, note);
    });
    if (!objects.length) throw new Error('Nothing visible can be written to an .ofp file');
    if (objects.length > MAX_OBJECTS) { objects.length = MAX_OBJECTS; note(`Only the first ${MAX_OBJECTS} objects were kept`); }
    if (keyed) note(`Animation is not saved: the file holds the frame at ${time.toFixed(2)} s`);
    note('Bloom, color grade, grain, background and light position are not part of the file');
    return { data: encode(objects), count: objects.length, notes: [...notes] };
  }

  FF.ofp.write = write;
})();
