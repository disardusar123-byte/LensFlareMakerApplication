/* Reader for .ofp flare preset files that YOU own, so their layout can be rebuilt with this engine.
 * The format is undocumented; the mapping below was worked out from the files themselves, so imports
 * are an interpretation (layers, colors, brightness, size, rotation, position), not a pixel copy.
 * Nothing is uploaded anywhere: files are read on your device. */
'use strict';
(function () {
  const FF = window.FF;
  const TYPE = { 1: 'Glow', 2: 'Streak', 4: 'Multi Iris', 5: 'Shimmer', 6: 'Ring', 7: 'Hoop', 8: 'Glint', 9: 'Sparkle', 11: 'Spike Ball', 12: 'Caustic', 14: 'Lens Orbs', 15: 'Iris' };

  function parse(buffer) {
    const b = new Uint8Array(buffer), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (b.length < 16 || b[0] !== 0x4f || b[1] !== 0x46 || b[2] !== 0x50) throw new Error('Not an .ofp flare file');
    const at = (i, sig) => sig.every((v, k) => b[i + k] === v);
    const global = {}, objects = [];
    let cur = null;
    for (let i = 3; i + 4 <= b.length;) {
      // field 1 = object type, immediately followed by field 2 = name (length varies by file version)
      if (i + 12 <= b.length && at(i, [1, 0, 4, 0]) && at(i + 8, [2, 0])) {
        const type = dv.getUint32(i + 4, true), len = dv.getUint16(i + 10, true), start = i + 12;
        if (TYPE[type] && len > 0 && len <= 256 && start + len <= b.length) {
          let name = '';
          for (let k = start; k < start + len && b[k]; k++) name += String.fromCharCode(b[k]);
          cur = { type, name, p: {} };
          objects.push(cur);
          i = start + len;
          continue;
        }
      }
      if (i + 52 <= b.length && at(i, [0x32, 0, 4, 0]) && at(i + 8, [0x33, 0, 4, 0]) && at(i + 16, [0x34, 0, 32, 0])) {
        const id = dv.getUint32(i + 4, true), kind = dv.getUint32(i + 12, true), v = i + 20;
        let value;
        if (kind === 0) value = dv.getFloat32(v, true);
        else if (kind === 1) value = [dv.getFloat32(v, true), dv.getFloat32(v + 4, true)];
        else if (kind === 2) value = '#' + [0, 1, 2].map((k) => b[v + k].toString(16).padStart(2, '0')).join('');
        else if (kind === 3 || kind === 4) value = dv.getInt32(v, true);
        if (value !== undefined) (cur ? cur.p : global)[id] = value;
        i += 52;
        continue;
      }
      i++;
    }
    if (!objects.length) throw new Error('No lens objects found in this file');
    return { global, objects };
  }

  const clamp = FF.clamp;
  const num = (v, d) => (Number.isFinite(v) ? v : d);

  function convertObject(o, globalColor) {
    const P = o.p;
    const bright = clamp(num(P[0], 100), 0, 1000);
    const scale = clamp(num(P[1], 100), 0, 1000);
    const dist = P[2] ? num(P[2][0], 0) : 0;
    const move = P[3] || [0, 0];
    const rot = num(P[5], 0) % 360;
    const stretch = clamp(num(P[8], 1), 0.05, 90);
    const squash = P[85] || [100, 100];
    let color = P[4] || '#ffffff';
    if (color === '#ffffff' && globalColor && globalColor !== '#ffffff') {
      const g = FF.rgb(globalColor);
      color = '#' + g.map((c) => Math.round((c * 0.75 + 0.25) * 255).toString(16).padStart(2, '0')).join('');
    }
    const base = {
      color, rotation: rot,
      x: clamp(num(move[0], 0), -100, 100), y: clamp(num(move[1], 0), -100, 100),
      axis: clamp(dist, -100, 300),
    };
    const sx = clamp(num(squash[0], 100) / 100, 0.02, 10), sy = clamp(num(squash[1], 100) / 100, 0.02, 10);
    const make = (type, p) => FF.makeLayer(type, Object.assign({}, base, p), o.name || TYPE[o.type] || 'Lens object');

    switch (o.type) {
      case 1: // Glow
        if (scale <= 16) {
          return make('core', { coreSize: clamp(scale * 0.32 * sy, 0.2, 14), coreBrightness: bright * 1.7, glowRadius: clamp(scale * 2.6, 2, 70), bloomAmt: 40, coreColor: '#ffffff', highlight: 70 });
        }
        // Very wide glows are dimmed so they stay a wash instead of filling the frame with white.
        return make('radial', { radius: clamp(scale * 1.3, 1, 260), brightness: bright * 0.55 * Math.min(1, 70 / Math.max(1, scale * 1.3)), falloff: 2.4, stretchX: clamp(100 * sx * stretch, 5, 500), stretchY: clamp(100 * sy, 5, 500), color2: color });
      case 2: { // Streak, or a multi-arm star when the arm count is above one
        const arms = Math.floor(num(P[32], 1));
        if (arms > 1) {
          return make('spikes', { count: clamp(arms, 2, 32), length: clamp((scale / 100) * num(P[68], 200) * 0.28 * sx, 6, 200), thickness: clamp((num(P[69], 40) / 100) * 1.2, 0.22, 3), brightness: bright, color2: color });
        }
        return make('streak', {
          length: clamp((scale / 100) * sx * stretch * (num(P[67], 110) / 110) * 150, 2, 320),
          thickness: clamp((scale / 100) * sy * (num(P[69], 40) / 40) * 0.9, 0.08, 8),
          brightness: bright * 0.85, color2: color, color3: color, core: 90, center: 30, softness: 40, chroma: 0,
        });
      }
      case 4: // Multi Iris
      case 15: { // Iris
        const multi = o.type === 4;
        const sides = Math.round(num(P[12], 0));
        const count = multi ? clamp(Math.round(num(P[14], 20)), 1, 60) : 1;
        const size = clamp(scale * 0.14 * sy, 0.3, 80);
        // Many large overlapping discs would add up to solid white, so dim by how much they cover.
        const crowd = Math.min(1, Math.pow(0.15 / (count * (size / 100) * (size / 100)), 0.6));
        return make('ghosts', {
          count,
          spread: multi ? clamp(num(P[13], 100) * 1.5, 0, 400) : 0,
          size,
          sizeVar: multi ? 70 : 0,
          stretch: clamp(100 * stretch * (sx / sy), 5, 800),
          sides: sides >= 3 && sides <= 12 ? sides : 0,
          brightness: clamp(bright * (multi ? 0.3 * crowd : 0.18), 0, 400),
          axis: multi && !dist ? 100 : base.axis,
          softness: 35, rim: 45, fill: 55, hueVar: 8, jitter: 0,
          seed: clamp(Math.round(Math.abs(num(P[18], 5000) - 5000) * 10) + 1, 1, 999),
        });
      }
      case 6: { // Ring
        const radius = clamp(scale * 0.24, 1, 190);
        return make('rings', { radius, thickness: clamp(radius * (num(P[56], 26) / 100) * 0.4, 0.15, radius), brightness: bright * 0.2, arc: clamp(num(P[49], 360) || 360, 5, 360), arcRotation: num(P[60], 0), feather: clamp(num(P[50], 0) * 2.5, 0, 100), rainbow: 20, ellipseX: clamp(100 * sx, 10, 300), ellipseY: clamp(100 * sy, 10, 300) });
      }
      case 7: { // Hoop
        const radius = clamp(scale * 0.38, 2, 190);
        return make('rings', { radius, thickness: radius * 0.22, brightness: bright * 0.22, arc: clamp(num(P[49], 90) * 1.6 || 120, 40, 360), arcRotation: num(P[103], 180) - 180, feather: 75, rainbow: 55, softness: 85, inside: 0 });
      }
      case 5: case 8: case 9: case 11: { // Shimmer, Glint, Sparkle, Spike Ball
        const len = { 5: 40, 8: 55, 9: 32, 11: 38 }[o.type];
        return make('rays', {
          count: clamp(Math.round(num(P[52], 80)), 4, 800), length: clamp((scale / 100) * len * sx, 1, 200),
          thickness: o.type === 5 ? 0.9 : 0.13, softness: o.type === 5 ? 70 : 15, randomness: 80,
          rayBrightness: clamp(bright * 0.3, 0, 300), color2: color, outer: 30,
          seed: clamp(Math.round(Math.abs(num(P[18], 5000) - 5000) * 10) + o.type, 1, 999),
        });
      }
      case 12: // Caustic
        return make('scatter', { radius: clamp(scale * 0.55, 3, 250), noise: 100, noiseScale: 4, brightness: bright * 0.3, stretchX: clamp(100 * sx, 10, 400) });
      case 14: // Lens Orbs
        return make('orbs', { count: clamp(Math.round(num(P[14], 100)), 1, 400), areaX: 95, areaY: 80, size: clamp((num(P[63], 40) * Math.max(scale, 20)) / 1500, 0.3, 12), brightness: bright * 0.35, hueVar: 10 });
      default:
        return null;
    }
  }

  function convert(buffer, fileName) {
    const { global, objects } = parse(buffer);
    const layers = [];
    for (const o of objects) {
      const l = convertObject(o, global[4]);
      if (!l) continue;
      // Zero-brightness objects are dormant trigger elements: keep them, switched off.
      if (o.p[0] === 0) { l.enabled = false; l.p.brightness = 100; }
      layers.push(l);
    }
    if (!layers.length) throw new Error('No supported lens objects in this file');
    const name = String(fileName || 'Imported flare').replace(/^.*\//, '').replace(/\.ofp$/i, '');
    // A file holding one element is a building block; lift it so it can be seen on its own.
    const global2 = { x: -20, y: -16 };
    if (layers.length === 1) Object.assign(global2, { brightness: 260, scale: 150 });
    return FF.normalize({ name, global: global2, layers });
  }

  /* Minimal ZIP reader (stored + deflate) so a whole preset pack can be imported in one go. */
  async function unzip(buffer, filter) {
    const b = new Uint8Array(buffer), dv = new DataView(buffer);
    let end = -1;
    for (let i = b.length - 22; i >= 0 && i > b.length - 65558; i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('Not a ZIP file');
    const count = Math.min(dv.getUint16(end + 10, true), 2000);
    let off = dv.getUint32(end + 16, true), total = 0;
    const out = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
      const nlen = dv.getUint16(off + 28, true), xlen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const local = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(b.subarray(off + 46, off + 46 + nlen));
      off += 46 + nlen + xlen + clen;
      if (name.endsWith('/') || (filter && !filter.test(name))) continue;
      total += usize;
      if (usize > 8e6 || total > 64e6) throw new Error('ZIP is too large to import');
      const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      let data = b.slice(start, start + csize);
      if (method === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unzip; unzip first and pick the .ofp files');
        data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      } else if (method !== 0) continue;
      out.push({ name, data: data.buffer });
    }
    return out;
  }

  FF.ofp = { parse, convert, unzip };
})();
