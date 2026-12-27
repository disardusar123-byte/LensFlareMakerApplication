/* Color picker with HEX, RGB and HSV fields. */
'use strict';
(function () {
  const FF = window.FF;
  const clamp = FF.clamp;

  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgbToHex(c) { return '#' + c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
  function rgbToHsv([r, g, b]) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    let h = 0;
    if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, max ? (d / max) * 100 : 0, max * 100];
  }
  function hsvToRgb([h, s, v]) {
    s /= 100; v /= 100;
    const f = (n) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
    return [f(5), f(3), f(1)];
  }

  let open = null;
  function close() {
    if (!open) return;
    const o = open;
    open = null;
    o.el.remove();
    document.removeEventListener('pointerdown', o.outside, true);
    if (o.changed) o.onCommit();
  }

  function show(anchor, value, onInput, onCommit) {
    close();
    const el = document.createElement('div');
    el.className = 'picker';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Color picker');
    const field = (id, label, max) => `<label>${label}<input type="number" data-f="${id}" min="0" max="${max}"></label>`;
    el.innerHTML = `<div class="sv"><i></i></div><input type="range" class="hue" min="0" max="360" aria-label="Hue">
      <div class="row"><span class="chip"></span><label class="hexl">HEX<input type="text" data-f="hex" maxlength="7"></label><button type="button" class="ok">Done</button></div>
      <div class="row">${field('r', 'R', 255)}${field('g', 'G', 255)}${field('b', 'B', 255)}</div>
      <div class="row">${field('h', 'H', 360)}${field('s', 'S', 100)}${field('v', 'V', 100)}</div>
      <div class="swatches"></div>`;
    document.body.appendChild(el);
    const $ = (s) => el.querySelector(s);
    let hsv = rgbToHsv(hexToRgb(value));
    const o = { el, onCommit, changed: false };

    function paint(source) {
      const rgb = hsvToRgb(hsv), hex = rgbToHex(rgb);
      $('.sv').style.background = `linear-gradient(to top,#000,transparent),linear-gradient(to right,#fff,hsl(${hsv[0]},100%,50%))`;
      $('.sv i').style.left = hsv[1] + '%';
      $('.sv i').style.top = 100 - hsv[2] + '%';
      $('.hue').value = hsv[0];
      $('.chip').style.background = hex;
      const vals = { hex, r: rgb[0], g: rgb[1], b: rgb[2], h: hsv[0], s: hsv[1], v: hsv[2] };
      for (const inp of el.querySelectorAll('[data-f]')) if (inp !== source) inp.value = inp.dataset.f === 'hex' ? hex : Math.round(vals[inp.dataset.f]);
      return hex;
    }
    function emit(source) { o.changed = true; onInput(paint(source)); }

    const sv = $('.sv');
    const pick = (e) => {
      const r = sv.getBoundingClientRect();
      hsv = [hsv[0], clamp(((e.clientX - r.left) / r.width) * 100, 0, 100), clamp(100 - ((e.clientY - r.top) / r.height) * 100, 0, 100)];
      emit();
    };
    sv.addEventListener('pointerdown', (e) => { sv.setPointerCapture(e.pointerId); pick(e); });
    sv.addEventListener('pointermove', (e) => { if (sv.hasPointerCapture(e.pointerId)) pick(e); });
    $('.hue').addEventListener('input', (e) => { hsv[0] = +e.target.value; emit(); });
    for (const inp of el.querySelectorAll('[data-f]')) {
      inp.addEventListener('input', () => {
        const f = inp.dataset.f;
        if (f === 'hex') {
          const m = inp.value.trim().replace(/^#?/, '#');
          if (!/^#[0-9a-f]{6}$/i.test(m)) return;
          hsv = rgbToHsv(hexToRgb(m));
        } else {
          const v = parseFloat(inp.value);
          if (!Number.isFinite(v)) return;
          if ('rgb'.includes(f)) {
            const c = hsvToRgb(hsv);
            c['rgb'.indexOf(f)] = clamp(v, 0, 255);
            hsv = rgbToHsv(c);
          } else hsv['hsv'.indexOf(f)] = clamp(v, 0, f === 'h' ? 360 : 100);
        }
        emit(inp);
      });
    }
    for (const c of ['#ffffff', '#ffc45a', '#ff8a1e', '#ff3b30', '#ff4fd8', '#8a5cff', '#2a6bff', '#38d8ff', '#3dffb0', '#b6ff4a']) {
      const s = document.createElement('button');
      s.type = 'button';
      s.style.background = c;
      s.setAttribute('aria-label', c);
      s.onclick = () => { hsv = rgbToHsv(hexToRgb(c)); emit(); };
      $('.swatches').appendChild(s);
    }
    $('.ok').onclick = close;
    paint();
    const r = anchor.getBoundingClientRect();
    const h = el.offsetHeight, w = el.offsetWidth;
    el.style.left = clamp(r.right - w, 8, Math.max(8, innerWidth - w - 8)) + 'px';
    el.style.top = (r.bottom + h + 8 < innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
    o.outside = (e) => { if (!el.contains(e.target) && e.target !== anchor) close(); };
    document.addEventListener('pointerdown', o.outside, true);
    open = o;
  }

  FF.picker = { show, close, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb };
})();
