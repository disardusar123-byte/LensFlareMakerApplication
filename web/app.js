/* Editor: state, history, panels, timeline and preview interaction. */
'use strict';
(function () {
  const FF = window.FF;
  const { TYPES, ORDER, GLOBAL, clamp } = FF;
  const $ = (s) => document.querySelector(s);

  function h(tag, attrs, ...kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k in e && typeof v !== 'string') e[k] = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  }

  const state = {
    doc: null, sel: 'global', solo: null, time: 0, playing: false, baseline: null, comparing: false,
    zoom: 1, panX: 0, panY: 0, quality: FF.store.get('quality', 'auto'), autoScale: 0.8,
    path: ['Built-in'], saved: [], selKey: null, openGroups: new Map(),
  };

  /* ------------------------------------------------------------ history */
  const imagePool = new Map(), imageIds = new Map();
  function pack(doc) {
    return JSON.stringify(doc, (k, v) => {
      if (k !== 'image' || typeof v !== 'string' || !v) return v;
      if (!imageIds.has(v)) { const id = 'img:' + imageIds.size; imageIds.set(v, id); imagePool.set(id, v); }
      return imageIds.get(v);
    });
  }
  const unpack = (s) => JSON.parse(s, (k, v) => (k === 'image' && imagePool.has(v) ? imagePool.get(v) : v));
  const history = { list: [], i: 0 };
  let autosaveTimer = 0;
  function autosave() {
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => FF.store.set('autosave', state.doc), 400);
  }
  function commit() {
    const snap = pack(state.doc);
    if (snap === history.list[history.i]) return;
    history.list.length = history.i + 1;
    history.list.push(snap);
    if (history.list.length > 120) history.list.shift();
    history.i = history.list.length - 1;
    autosave();
    updateHistoryButtons();
    refreshStackSoon();
  }
  function stepHistory(d) {
    FF.picker.close();
    const n = history.i + d;
    if (n < 0 || n >= history.list.length) return;
    history.i = n;
    state.doc = unpack(history.list[n]);
    if (state.sel !== 'global' && !layerById(state.sel)) state.sel = 'global';
    state.selKey = null;
    autosave();
    refreshAll();
  }
  function updateHistoryButtons() {
    $('#undo').disabled = history.i <= 0;
    $('#redo').disabled = history.i >= history.list.length - 1;
  }

  /* ------------------------------------------------------------ rendering */
  let engine = null, raf = 0, lastFrame = 0, lastRender = 0, frameEma = 16, frameCount = 0;
  const canvas = $('#view');

  function requestRender() { if (!raf) raf = requestAnimationFrame(frame); }

  function factor() {
    return { draft: 0.4, balanced: 0.7, high: 1 }[state.quality] || state.autoScale;
  }

  function sizeCanvas() {
    const stage = $('#stage');
    const full = stage.classList.contains('faux') || document.fullscreenElement === stage;
    const pad = full ? 0 : 12;
    const W = Math.max(40, stage.clientWidth - pad), H = Math.max(40, stage.clientHeight - pad);
    const [a, b] = state.doc.frame.split(':').map(Number);
    const w = Math.min(W, (H * a) / b), hh = (w * b) / a;
    canvas.style.width = Math.round(w) + 'px';
    canvas.style.height = Math.round(hh) + 'px';
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.min(state.zoom, 2);
    const k = factor() * dpr;
    if (engine) engine.resize(Math.round(w) * k, Math.round(hh) * k);
  }

  function frame(now) {
    raf = 0;
    if (!engine) return;
    const dt = lastFrame ? (now - lastFrame) / 1000 : 0;
    lastFrame = state.playing ? now : 0;
    if (state.playing) {
      state.time += Math.min(dt, 0.1);
      const d = state.doc.anim.duration;
      if (state.time >= d) {
        if ($('#loop').checked) state.time %= d;
        else { state.time = d; setPlaying(false); }
      }
    }
    adapt(now);
    sizeCanvas();
    const doc = state.comparing ? state.baseline : state.doc;
    engine.render(doc, state.time, { transparent: document.body.classList.contains('alpha'), solo: state.comparing ? null : state.solo });
    $('#stats').textContent = `${engine.w}×${engine.h} · ${engine.stats.layersDrawn} drawn`;
    placeGuide();
    if (state.playing) {
      updatePlayhead();
      syncControls();
      requestRender();
    }
  }

  /* Auto quality: watch the gap between consecutive frames while something is moving. */
  function adapt(now) {
    const gap = now - lastRender;
    lastRender = now;
    if (state.quality !== 'auto' || gap > 120) return;
    frameEma = frameEma * 0.85 + gap * 0.15;
    if (++frameCount < 24) return;
    if (frameEma > 30 && state.autoScale > 0.35) { state.autoScale = Math.max(0.35, state.autoScale - 0.15); frameCount = 0; }
    else if (frameEma < 19 && state.autoScale < 1) { state.autoScale = Math.min(1, state.autoScale + 0.1); frameCount = 0; }
  }

  function placeGuide() {
    const g = $('#guides');
    if (g.hidden) return;
    const v = FF.evalGlobal(state.doc, state.time);
    g.firstElementChild.style.left = 50 + v.x + '%';
    g.firstElementChild.style.top = 50 + v.y + '%';
  }

  function setPlaying(on) {
    state.playing = on;
    lastFrame = 0;
    $('#play').textContent = on ? '⏸ Pause' : '▶ Play';
    if (on && state.time >= state.doc.anim.duration) state.time = 0;
    requestRender();
  }

  function seek(t) {
    const fps = state.doc.anim.fps;
    state.time = clamp(Math.round(t * fps) / fps, 0, state.doc.anim.duration);
    updatePlayhead();
    syncControls();
    requestRender();
  }

  /* ------------------------------------------------------------ values & keyframes */
  const layerById = (id) => state.doc.layers.find((l) => l.id === id);
  const selected = () => (state.sel === 'global' ? null : layerById(state.sel));
  const keyStore = (layer) => (layer ? layer.keys : state.doc.gkeys);
  const baseStore = (layer) => (layer ? layer.p : state.doc.global);
  const defOf = (layer, k) => (layer ? (k === 'visible' ? { k, label: 'Visible', type: 'toggle', def: true } : FF.paramsFor(layer.type).map[k]) : FF.globalMap[k]);

  function valueOf(layer, def) {
    if (def.virtual) {
      const tmp = {};
      for (const k of ['radius', 'thickness']) tmp[k] = valueOf(layer, defOf(layer, k));
      return def.get(tmp);
    }
    const keys = keyStore(layer)[def.k];
    if (keys && keys.length) return FF.valueAt(keys, state.time);
    return def.k === 'visible' ? layer.visible : baseStore(layer)[def.k];
  }

  const keyAt = (keys, t) => (keys || []).findIndex((q) => Math.abs(q.t - t) < 0.5 / state.doc.anim.fps);

  function putKey(layer, k, v) {
    const store = keyStore(layer), keys = store[k] || (store[k] = []);
    const i = keyAt(keys, state.time);
    if (i >= 0) keys[i].v = v;
    else { keys.push({ t: state.time, v, e: 'ease-in-out' }); keys.sort((a, b) => a.t - b.t); }
  }

  function setValue(layer, def, v) {
    if (def.virtual) {
      const tmp = {};
      for (const k of ['radius', 'thickness']) tmp[k] = valueOf(layer, defOf(layer, k));
      def.set(tmp, v);
      return setValue(layer, defOf(layer, 'thickness'), tmp.thickness);
    }
    const keys = keyStore(layer)[def.k];
    if (keys && keys.length) { putKey(layer, def.k, v); renderTimeline(); }
    else if (def.k === 'visible') layer.visible = v;
    else baseStore(layer)[def.k] = v;
    requestRender();
  }

  function toggleKey(layer, def) {
    const k = def.virtual ? 'thickness' : def.k;
    const d = defOf(layer, k), store = keyStore(layer);
    const v = valueOf(layer, d), i = keyAt(store[k], state.time);
    if (i >= 0) {
      store[k].splice(i, 1);
      if (!store[k].length) { delete store[k]; if (k === 'visible') layer.visible = v; else baseStore(layer)[k] = v; }
    } else putKey(layer, k, v);
    state.selKey = null;
    commit();
    renderTimeline();
    syncControls();
    requestRender();
  }

  function resetValue(layer, def) {
    const k = def.virtual ? 'thickness' : def.k;
    delete keyStore(layer)[k];
    if (k === 'visible') layer.visible = true;
    else baseStore(layer)[k] = defOf(layer, k).def;
    commit();
    renderTimeline();
    syncControls();
    requestRender();
  }

  /* ------------------------------------------------------------ controls */
  let syncers = [];
  const syncControls = () => syncers.forEach((f) => f());
  const fmt = (v) => String(Math.round(v * 100) / 100);

  function control(layer, def) {
    const id = 'c_' + def.k;
    const row = h('div', { class: 'ctl', 'data-k': def.k }, h('label', { for: id }, def.label));
    const keyBtn = h('button', { class: 'kbtn', title: 'Add or remove a keyframe here', 'aria-label': 'Keyframe ' + def.label, onclick: () => toggleKey(layer, def) }, '◆');
    const resetBtn = h('button', { class: 'rbtn', title: 'Reset', 'aria-label': 'Reset ' + def.label, onclick: () => resetValue(layer, def) }, '↺');
    let sync;
    if (def.type === 'range') {
      const range = h('input', { type: 'range', min: def.min, max: def.max, step: def.step, 'aria-label': def.label });
      const num = h('input', { type: 'number', class: 'val', id, step: def.step });
      let typing = false;
      num.addEventListener('input', () => { typing = true; });
      num.addEventListener('blur', () => { typing = false; });
      range.addEventListener('input', () => { typing = false; setValue(layer, def, +range.value); num.value = range.value; refreshKeyState(); });
      range.addEventListener('change', commit);
      num.addEventListener('change', () => {
        typing = false;
        let v = parseFloat(num.value);
        if (!Number.isFinite(v)) return sync();
        const span = def.max - def.min;
        v = clamp(v, def.min >= 0 ? def.min : def.min - span, def.k === 'count' || def.k === 'repeat' ? def.max : def.max + span);
        setValue(layer, def, v);
        commit();
        sync();
      });
      row.append(num, keyBtn, resetBtn, range);
      sync = () => {
        const v = valueOf(layer, def);
        if (!typing) num.value = fmt(v);
        range.value = v;
        refreshKeyState();
      };
    } else if (def.type === 'color') {
      const sw = h('button', { class: 'swatch val', id, 'aria-label': def.label });
      sw.onclick = () => FF.picker.show(sw, valueOf(layer, def), (v) => { setValue(layer, def, v); sw.style.background = v; }, commit);
      row.append(sw, keyBtn, resetBtn);
      sync = () => { sw.style.background = valueOf(layer, def); sw.title = valueOf(layer, def); refreshKeyState(); };
    } else if (def.type === 'select') {
      const sel = h('select', { class: 'val span', id }, def.options.map((o) => h('option', { value: o }, o)));
      sel.onchange = () => { setValue(layer, def, sel.value); commit(); };
      row.append(sel, keyBtn, resetBtn);
      sync = () => { sel.value = valueOf(layer, def); refreshKeyState(); };
    } else if (def.type === 'toggle') {
      const box = h('input', { type: 'checkbox', class: 'val span', id });
      box.onchange = () => { setValue(layer, def, box.checked); commit(); syncControls(); };
      row.append(box, keyBtn, resetBtn);
      sync = () => { box.checked = valueOf(layer, def); refreshKeyState(); };
    } else if (def.type === 'image') {
      const file = h('input', { type: 'file', accept: 'image/*', id, hidden: true });
      const btn = h('button', { class: 'val span', onclick: () => file.click() }, 'Choose…');
      file.onchange = () => loadImage(file.files[0]).then((url) => {
        layer.p.image = url;
        layer.p.shape = 'image';
        commit();
        syncControls();
        requestRender();
      }).catch(() => toast('Could not read that image'));
      row.append(btn, file);
      sync = () => { btn.textContent = layer.p.image ? 'Replace…' : 'Choose…'; };
    }
    if (def.hint) row.append(h('span', { class: 'hint' }, def.hint));
    function refreshKeyState() {
      const keys = keyStore(layer)[def.virtual ? 'thickness' : def.k];
      keyBtn.classList.toggle('has', !!(keys && keys.length));
      keyBtn.classList.toggle('at', keyAt(keys, state.time) >= 0);
    }
    syncers.push(sync);
    sync();
    return row;
  }

  function loadImage(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('none'));
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = h('canvas', { width: Math.max(1, Math.round(img.width * k)), height: Math.max(1, Math.round(img.height * k)) });
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      img.src = url;
    });
  }

  /* ------------------------------------------------------------ properties panel */
  function group(name, open, rows) {
    const isOpen = state.openGroups.has(name) ? state.openGroups.get(name) : open;
    const d = h('details', { open: isOpen }, h('summary', {}, name), rows);
    d.addEventListener('toggle', () => state.openGroups.set(name, d.open));
    return d;
  }

  function renderProps() {
    FF.picker.close();
    const box = $('#props');
    const top = box.scrollTop;
    box.textContent = '';
    syncers = [];
    const layer = selected();
    if (!layer) {
      box.append(h('div', { class: 'phead' }, h('b', {}, 'Global parameters')));
      GLOBAL.forEach((g, i) => box.append(group(g.group, i < 2, g.params.map((p) => control(null, p)))));
      box.scrollTop = top;
      return;
    }
    const type = TYPES[layer.type];
    const name = h('input', { type: 'text', value: layer.name, 'aria-label': 'Component name', maxlength: 80 });
    name.onchange = () => { layer.name = name.value.trim() || type.name; commit(); renderStack(); renderTimeline(); };
    box.append(h('div', { class: 'phead' }, name,
      h('button', { onclick: () => duplicateLayer(layer) }, 'Duplicate'),
      h('button', { onclick: () => resetLayer(layer) }, 'Reset'),
      h('button', { onclick: () => removeLayer(layer) }, 'Delete')));
    box.append(h('div', { class: 'note' }, type.name));
    box.append(group('Visibility', true, [control(layer, { k: 'visible', label: 'Visible (can be keyframed)', type: 'toggle', def: true })]));
    const map = FF.paramsFor(layer.type).map;
    [...type.groups, ...FF.COMMON].forEach((g, i) => {
      const rows = g.params.map((p) => control(layer, map[p.k]));
      box.append(group(g.group, i < 2 || g.group === 'Basics', rows));
    });
    box.scrollTop = top;
  }

  /* ------------------------------------------------------------ stack */
  function select(id) {
    state.sel = id;
    renderStack();
    renderProps();
    requestRender();
  }

  function addLayer(type) {
    const n = state.doc.layers.filter((l) => l.type === type).length;
    const l = FF.makeLayer(type, null, TYPES[type].name + (n ? ' ' + (n + 1) : ''));
    state.doc.layers.push(l);
    state.solo = null;
    state.sel = l.id;
    commit();
    renderStack();
    renderProps();
    requestRender();
    toast(l.name + ' added');
  }

  function duplicateLayer(layer) {
    const copy = JSON.parse(JSON.stringify(layer));
    copy.id = FF.newId();
    copy.name = layer.name.slice(0, 70) + ' copy';
    state.doc.layers.splice(state.doc.layers.indexOf(layer) + 1, 0, copy);
    state.sel = copy.id;
    commit();
    refreshEditor();
  }

  function removeLayer(layer) {
    state.doc.layers.splice(state.doc.layers.indexOf(layer), 1);
    if (state.sel === layer.id) state.sel = 'global';
    if (state.solo === layer.id) state.solo = null;
    state.selKey = null;
    commit();
    refreshEditor();
  }

  function resetLayer(layer) {
    layer.p = FF.makeLayer(layer.type).p;
    layer.keys = {};
    layer.visible = true;
    commit();
    refreshEditor();
  }

  function moveLayer(layer, to) {
    const list = state.doc.layers, from = list.indexOf(layer);
    to = clamp(to, 0, list.length - 1);
    if (to === from) return;
    list.splice(from, 1);
    list.splice(to, 0, layer);
    commit();
    renderStack();
    requestRender();
  }

  function scrub(layer, key, icon, title) {
    const def = defOf(layer, key);
    const el = h('span', { class: 'scrub', title: title + ' (drag, or tap to type)', tabindex: 0 });
    const paint = () => { el.textContent = icon + ' ' + Number(valueOf(layer, def)).toFixed(1); };
    let start = null;
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      start = { x: e.clientX, v: valueOf(layer, def), moved: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      if (Math.abs(dx) < 3 && !start.moved) return;
      start.moved = true;
      setValue(layer, def, clamp(Math.round(start.v + dx), def.min, def.max));
      paint();
    });
    const type = async () => {
      const v = parseFloat(await ask(title, fmt(valueOf(layer, def))));
      if (Number.isFinite(v)) { setValue(layer, def, clamp(v, def.min, def.max)); commit(); paint(); syncControls(); }
    };
    el.addEventListener('pointerup', (e) => {
      e.stopPropagation();
      const s = start;
      start = null;
      if (s && s.moved) { commit(); syncControls(); } else if (s) type();
    });
    el.addEventListener('pointercancel', () => { start = null; });
    el.addEventListener('keydown', (e) => e.key === 'Enter' && type());
    el.addEventListener('click', (e) => e.stopPropagation());
    paint();
    return el;
  }

  function renderStack() {
    const gr = $('#globalRow');
    gr.textContent = '';
    gr.classList.toggle('sel', state.sel === 'global');
    const tint = h('button', { class: 'swatch', title: 'Global color', 'aria-label': 'Global color', style: `width:34px;background:${state.doc.global.tint}` });
    tint.onclick = (e) => {
      e.stopPropagation();
      FF.picker.show(tint, state.doc.global.tint, (v) => {
        state.doc.global.tint = v;
        if (!state.doc.global.tintAmt) state.doc.global.tintAmt = 60;
        tint.style.background = v;
        requestRender();
      }, () => { commit(); syncControls(); });
    };
    gr.append(tint, h('b', {}, 'GLOBAL PARAMETERS'),
      h('button', { onclick: (e) => { e.stopPropagation(); showTab('add'); setLibTab('objects'); $('#search').focus(); } }, 'ADD'),
      h('button', { onclick: (e) => { e.stopPropagation(); savePreset(); } }, 'SAVE PRESET'));
    gr.onclick = () => { select('global'); showTab('edit'); };

    const ol = $('#layers');
    ol.textContent = '';
    // Top of the list is the front-most layer.
    [...state.doc.layers].reverse().forEach((l) => {
      const idx = state.doc.layers.indexOf(l);
      const act = (label, title, fn, pressed, cls) => h('button', { title, 'aria-label': title, 'aria-pressed': pressed === undefined ? null : String(pressed), class: cls || null, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
      const img = h('img', { alt: '' });
      thumbFor(layerThumbDoc(l), (url) => { img.src = url; });
      const handle = h('span', { class: 'handle', title: 'Drag to reorder' }, '≡');
      const li = h('li', { class: 'layer' + (l.id === state.sel ? ' sel' : '') + (l.enabled ? '' : ' off'), 'data-id': l.id, onclick: () => select(l.id), ondblclick: (e) => { if (e.target.closest('button, .scrub, .handle')) return; select(l.id); showTab('edit'); } },
        handle, img,
        h('div', { class: 'title' }, h('b', { title: TYPES[l.type].name }, l.name), scrub(l, 'brightness', '✳', 'Brightness'), scrub(l, 'scale', '▣', 'Scale')),
        h('div', { class: 'btns' },
          act(l.enabled ? 'ON' : 'OFF', 'Enable or disable', () => { l.enabled = !l.enabled; commit(); renderStack(); requestRender(); }),
          act('HIDE', 'Hide or show', () => { setValue(l, defOf(l, 'visible'), !valueOf(l, defOf(l, 'visible'))); commit(); renderStack(); syncControls(); }, !valueOf(l, defOf(l, 'visible'))),
          act('SOLO', 'Show only this', () => { state.solo = state.solo === l.id ? null : l.id; renderStack(); requestRender(); }, state.solo === l.id),
          act('Edit', 'Edit properties', () => { select(l.id); showTab('edit'); }),
          act('⧉', 'Duplicate', () => duplicateLayer(l)),
          act('✎', 'Rename', async () => { const n = await ask('Rename component', l.name); if (n) { l.name = n.slice(0, 80); commit(); refreshEditor(); } }),
          act('▲', 'Move up', () => moveLayer(l, idx + 1)),
          act('▼', 'Move down', () => moveLayer(l, idx - 1)),
          act('✕', 'Delete', () => removeLayer(l), undefined, 'del')));
      handle.addEventListener('pointerdown', (e) => dragLayer(e, l, li));
      ol.append(li);
    });
    if (!state.doc.layers.length) ol.append(h('li', { class: 'note' }, 'Empty flare. Add a component from Lens objects.'));
  }

  function dragLayer(e, layer, li) {
    e.preventDefault();
    const handle = e.currentTarget, ol = $('#layers');
    handle.setPointerCapture(e.pointerId);
    li.classList.add('dragging');
    const move = (ev) => {
      const rows = [...ol.children].filter((r) => r !== li);
      const before = rows.find((r) => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (before !== li.nextElementSibling) {
        ol.insertBefore(li, before || null);
        handle.setPointerCapture(ev.pointerId);
      }
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      const order = [...ol.children].map((r) => r.dataset.id).reverse();
      state.doc.layers.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      commit();
      renderStack();
      requestRender();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  let stackTimer = 0;
  function refreshStackSoon() {
    clearTimeout(stackTimer);
    stackTimer = setTimeout(() => { if (!document.querySelector('.layer.dragging')) renderStack(); }, 250);
  }

  /* ------------------------------------------------------------ thumbnails */
  let thumbEngine = null;
  const thumbs = new Map(), thumbQueue = [];
  let thumbBusy = false;
  function thumbFor(doc, done, key) {
    key = key || pack(doc);
    if (thumbs.has(key)) return done(thumbs.get(key));
    thumbQueue.push({ doc, done, key });
    pumpThumbs();
  }
  function pumpThumbs() {
    if (thumbBusy || !thumbQueue.length) return;
    thumbBusy = true;
    setTimeout(async () => {
      const job = thumbQueue.shift();
      try {
        let url = thumbs.get(job.key);
        if (!url) {
          if (!thumbEngine) {
            const c = document.createElement('canvas');
            thumbEngine = { c, e: new FF.Engine(c) };
            thumbEngine.e.resize(192, 108);
          }
          await thumbEngine.e.whenReady(job.doc);
          thumbEngine.e.invalidate();
          thumbEngine.e.render(job.doc, 0);
          url = thumbEngine.c.toDataURL('image/jpeg', 0.85);
          if (thumbs.size > 700) thumbs.delete(thumbs.keys().next().value);
          thumbs.set(job.key, url);
        }
        job.done(url);
      } catch (e) { console.warn('thumbnail', e); }
      thumbBusy = false;
      pumpThumbs();
    }, 0);
  }
  function layerThumbDoc(l) {
    const copy = Object.assign({}, l, { enabled: true, visible: true, keys: {}, id: 'thumb' });
    return { frame: '16:9', global: FF.makeGlobal({ exposure: 1.3 }), gkeys: {}, anim: { duration: 1, fps: 30 }, layers: [copy] };
  }

  /* ------------------------------------------------------------ component library */
  function renderLibrary() {
    const q = $('#search').value.trim().toLowerCase();
    const box = $('#objectList');
    box.textContent = '';
    const cats = new Map();
    for (const t of ORDER) {
      const d = TYPES[t];
      if (q && !(d.name + ' ' + d.cat).toLowerCase().includes(q)) continue;
      if (!cats.has(d.cat)) cats.set(d.cat, []);
      cats.get(d.cat).push(t);
    }
    for (const [cat, types] of cats) {
      const grid = h('div', { class: 'tiles' }, types.map((t) => {
        const img = h('img', { alt: '' });
        const l = FF.makeLayer(t, { brightness: Math.min(400, (FF.paramsFor(t).map.brightness.def || 100) * 1.8) });
        l.id = 'lib' + t;
        thumbFor(layerThumbDoc(l), (url) => { img.src = url; }, 'lib:' + t);
        return h('div', { class: 'tile' }, h('button', { class: 'main', 'data-type': t, onclick: () => addLayer(t) }, img, h('span', { class: 'name', title: TYPES[t].name }, TYPES[t].name)));
      }));
      box.append(h('details', { open: true }, h('summary', {}, cat), grid));
    }
    if (!cats.size) box.append(h('div', { class: 'note' }, 'No component matches that search.'));
  }

  function setLibTab(name) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.lib === name));
    $('#objects').hidden = name !== 'objects';
    $('#presets').hidden = name !== 'presets';
    if (name === 'presets') renderBrowser();
  }
  function showTab(tab) {
    document.body.dataset.tab = tab;
    document.querySelectorAll('#mobiletabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    if (tab === 'presets') setLibTab('presets');
    if (tab === 'add') setLibTab('objects');
    requestRender();
  }

  /* ------------------------------------------------------------ preset browser */
  function loadDoc(doc, message) {
    const n = FF.normalize(doc);
    setPlaying(false);
    state.doc = n;
    state.baseline = FF.normalize(n);
    state.sel = 'global';
    state.solo = null;
    state.selKey = null;
    state.time = 0;
    commit();
    refreshAll();
    if (message) toast(message);
  }

  const presetFile = (doc) => JSON.stringify({ app: 'FlareForge', preset: doc });
  const exportPreset = (doc, name) => FF.exporter.download(new Blob([presetFile(Object.assign({}, doc, { name }))], { type: 'application/json' }), FF.exporter.safeName(name) + '.flare.json');

  async function reloadSaved() {
    try { state.saved = await FF.store.all(); } catch (e) { toast('Could not read saved presets'); }
    renderBrowser();
  }
  async function putPresets(rows) {
    try {
      await FF.store.put(rows);
      return true;
    } catch (e) {
      toast('Browser storage is full or blocked. Export the preset to keep it.');
      return false;
    }
  }

  async function savePreset() {
    const name = await ask('Save preset as', state.doc.name);
    if (!name) return;
    const existing = state.saved.find((r) => r.folder === 'My Presets' && r.name === name);
    if (existing && !(await confirmBox(`Replace the saved preset “${name}”?`, 'Replace'))) return;
    state.doc.name = name.slice(0, 80);
    commit();
    if (await putPresets([{ id: existing ? existing.id : FF.newId(), name: state.doc.name, folder: 'My Presets', doc: state.doc }])) {
      state.path = ['My Presets'];
      await reloadSaved();
      toast('Saved to My Presets');
    }
  }

  async function presetMenu(entry) {
    const items = entry.builtin ? [['dup', 'Duplicate to My Presets'], ['exp', 'Export file']] : [['ren', 'Rename'], ['dup', 'Duplicate'], ['exp', 'Export file']];
    const pick = await choose(entry.name, items);
    if (!pick) return;
    if (pick === 'exp') exportPreset(entry.doc(), entry.name);
    if (pick === 'dup') {
      const folder = entry.builtin ? 'My Presets' : entry.row.folder;
      let name = entry.name + ' copy', i = 2;
      while (state.saved.some((r) => r.folder === folder && r.name === name)) name = entry.name + ' copy ' + i++;
      if (await putPresets([{ id: FF.newId(), name, folder, doc: Object.assign(FF.normalize(entry.doc()), { name }) }])) { state.path = folder.split('/'); await reloadSaved(); }
    }
    if (pick === 'ren') {
      const name = await ask('Rename preset', entry.name);
      if (name) { entry.row.name = name.slice(0, 80); entry.row.doc.name = entry.row.name; await putPresets([entry.row]); await reloadSaved(); }
    }
  }

  function renderBrowser() {
    if ($('#presets').hidden) return;
    const grid = $('#presetGrid'), crumbs = $('#crumbs');
    grid.textContent = '';
    crumbs.textContent = '';
    const path = state.path;
    crumbs.append(h('button', { onclick: () => { state.path = []; renderBrowser(); } }, 'Flares'));
    path.forEach((p, i) => crumbs.append('▸', h('button', { onclick: () => { state.path = path.slice(0, i + 1); renderBrowser(); } }, p)));

    const all = [
      ...FF.BUILTINS.map((b) => ({ name: b.name, folder: b.folder || 'Built-in', builtin: true, doc: b.build, key: 'builtin:' + b.name })),
      ...state.saved.map((r) => ({ name: r.name, folder: r.folder, row: r, doc: () => r.doc, key: 'saved:' + r.id + ':' + JSON.stringify(r.doc).length })),
    ];
    const prefix = path.join('/');
    const folders = new Set(path.length ? [] : ['Built-in', 'My Presets']);
    const here = [];
    for (const e of all) {
      if (e.folder === prefix) here.push(e);
      else if (!prefix || e.folder.startsWith(prefix + '/')) folders.add((prefix ? e.folder.slice(prefix.length + 1) : e.folder).split('/')[0]);
    }
    if (path.length) grid.append(h('div', { class: 'tile' }, h('button', { class: 'main', onclick: () => { state.path = path.slice(0, -1); renderBrowser(); } }, h('span', { class: 'ph' }, '⬅ 🗀'), h('span', { class: 'name' }, '..'))));
    for (const f of folders) grid.append(h('div', { class: 'tile' }, h('button', { class: 'main', onclick: () => { state.path = [...path, f]; renderBrowser(); } }, h('span', { class: 'ph' }, '🗀'), h('span', { class: 'name' }, f))));
    for (const e of here) {
      const img = h('img', { alt: '' });
      // Render only when the tile scrolls into view: imported packs can hold hundreds.
      lazy(img, () => thumbFor(FF.normalize(e.doc()), (url) => { img.src = url; }, e.key));
      const acts = h('div', { class: 'acts' }, h('button', { title: 'More', 'aria-label': 'More actions for ' + e.name, onclick: () => presetMenu(e) }, '⋯'));
      if (!e.builtin) acts.append(h('button', { title: 'Delete', 'aria-label': 'Delete ' + e.name, onclick: async () => { if (await confirmBox(`Delete “${e.name}”?`, 'Delete')) { await FF.store.remove(e.row.id); await reloadSaved(); } } }, '✕'));
      grid.append(h('div', { class: 'tile' }, h('button', { class: 'main', onclick: () => loadDoc(e.doc(), e.name + ' loaded') }, img, h('span', { class: 'name', title: e.name }, e.name)), acts));
    }
    if (prefix === 'My Presets' && !here.length) grid.append(h('div', { class: 'note' }, 'Nothing saved yet. Use “Save preset”.'));
  }

  const lazyMap = new WeakMap();
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { const f = lazyMap.get(en.target); observer.unobserve(en.target); if (f) f(); }
  }) : null;
  function lazy(el, fn) { if (!observer) return fn(); lazyMap.set(el, fn); observer.observe(el); }

  /* ------------------------------------------------------------ import */
  async function importFiles(files) {
    const rows = [], errors = [];
    let single = null;
    const one = (buffer, name, folder) => {
      if (/\.ofp$/i.test(name)) {
        const doc = FF.ofp.convert(buffer, name);
        rows.push({ id: FF.newId(), name: doc.name, folder, doc });
        return;
      }
      const data = JSON.parse(new TextDecoder().decode(buffer));
      const list = Array.isArray(data.presets) ? data.presets : [data];
      for (const item of list) {
        const raw = item.preset || item.doc || item;
        if (!raw || !Array.isArray(raw.layers)) throw new Error('Not a FlareForge preset');
        const doc = FF.normalize(raw);
        rows.push({ id: FF.newId(), name: doc.name, folder: String(item.folder || folder).slice(0, 120), doc });
      }
    };
    for (const file of files) {
      try {
        if (file.size > 40e6) throw new Error('File is too large');
        const buffer = await file.arrayBuffer();
        if (/\.zip$/i.test(file.name)) {
          for (const entry of await FF.ofp.unzip(buffer, /\.(ofp|json)$/i)) {
            const parts = entry.name.split('/').filter((p) => p && p !== '.' && p !== '..');
            parts.pop();
            try { one(entry.data, entry.name.split('/').pop(), ['Imported', ...parts].join('/')); } catch (e) { errors.push(entry.name + ': ' + e.message); }
          }
        } else one(buffer, file.name, 'Imported');
      } catch (e) { errors.push(file.name + ': ' + e.message); }
    }
    if (errors.length) console.warn('Import problems', errors);
    if (!rows.length) return toast('Nothing imported. ' + (errors[0] || ''));
    // Importing the same pack again replaces it instead of piling up copies.
    for (const r of rows) {
      const old = state.saved.find((x) => x.folder === r.folder && x.name === r.name);
      if (old) r.id = old.id;
    }
    if (rows.length === 1) single = rows[0];
    const stored = await putPresets(rows);
    if (single) loadDoc(single.doc);
    state.path = single ? single.folder.split('/') : ['Imported'];
    await reloadSaved();
    showTab('presets');
    setLibTab('presets');
    if (stored) toast(`Imported ${rows.length} preset${rows.length > 1 ? 's' : ''}` + (errors.length ? `, ${errors.length} skipped` : ''));
  }

  /* ------------------------------------------------------------ timeline */
  function updatePlayhead() {
    const d = state.doc.anim.duration;
    document.querySelectorAll('.playhead').forEach((p) => { p.style.left = (state.time / d) * 100 + '%'; });
    $('#clock').textContent = state.time.toFixed(2) + ' s';
  }

  function laneTime(lane, e) {
    const r = lane.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1) * state.doc.anim.duration;
  }
  function scrubLane(lane) {
    lane.addEventListener('pointerdown', (e) => {
      if (e.target.classList.contains('kf')) return;
      lane.setPointerCapture(e.pointerId);
      setPlaying(false);
      seek(laneTime(lane, e));
    });
    lane.addEventListener('pointermove', (e) => { if (lane.hasPointerCapture(e.pointerId) && e.target === lane) seek(laneTime(lane, e)); });
  }

  function renderTimeline() {
    if (document.querySelector('.kf.moving')) return;
    const box = $('#tracks');
    box.textContent = '';
    $('#duration').value = state.doc.anim.duration;
    $('#fps').value = state.doc.anim.fps;
    const row = (label, layer, k) => {
      const lane = h('div', { class: 'lane' }, h('div', { class: 'playhead' }));
      scrubLane(lane);
      if (k) for (const key of keyStore(layer)[k]) lane.append(diamond(lane, layer, k, key));
      box.append(h('div', { class: 'track' + (k ? '' : ' ruler') }, h('span', { title: label }, label), lane));
    };
    row('Time', null, null);
    for (const k in state.doc.gkeys) row('Global · ' + FF.globalMap[k].label, null, k);
    for (const l of state.doc.layers) for (const k in l.keys) row(l.name + ' · ' + defOf(l, k).label, l, k);
    if (box.children.length === 1) box.append(h('div', { class: 'note' }, 'Tap ◆ next to any property to start animating it. Spin, pulse, flicker and drift under “Animation” move an element with no keyframes.'));
    renderKeyEditor();
    updatePlayhead();
  }

  function diamond(lane, layer, k, key) {
    const d = state.doc.anim.duration;
    const sel = state.selKey && state.selKey.key === key;
    const el = h('button', { class: 'kf' + (sel ? ' sel' : ''), style: `left:${(key.t / d) * 100}%`, title: key.t.toFixed(2) + ' s', 'aria-label': 'Keyframe at ' + key.t.toFixed(2) + ' seconds' });
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      el.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, moved: false };
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || (!drag.moved && Math.abs(e.clientX - drag.x) < 4)) return;
      drag.moved = true;
      el.classList.add('moving');
      const fps = state.doc.anim.fps;
      const t = Math.round(laneTime(lane, e) * fps) / fps;
      if (keyStore(layer)[k].some((q) => q !== key && Math.abs(q.t - t) < 0.5 / fps)) return;
      key.t = t;
      keyStore(layer)[k].sort((a, b) => a.t - b.t);
      el.style.left = (t / d) * 100 + '%';
      requestRender();
    });
    const end = () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      el.classList.remove('moving');
      state.selKey = { layer, k, key };
      if (moved) commit();
      else seek(key.t);
      renderTimeline();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    return el;
  }

  function renderKeyEditor() {
    const box = $('#keyedit');
    const s = state.selKey;
    const keys = s && keyStore(s.layer)[s.k];
    box.textContent = '';
    box.hidden = !(keys && keys.includes(s.key));
    if (box.hidden) return;
    const key = s.key;
    const easing = h('select', { 'aria-label': 'Easing to the next keyframe' }, FF.EASINGS.map((e) => h('option', { value: e }, e)));
    easing.value = key.e;
    easing.onchange = () => {
      key.e = easing.value;
      if (key.e === 'custom' && !key.bz) key.bz = [0.3, 0, 0.2, 1];
      commit();
      renderKeyEditor();
      requestRender();
    };
    box.append(h('b', {}, defOf(s.layer, s.k).label + ' @ ' + key.t.toFixed(2) + ' s'), h('label', {}, 'Easing ', easing));
    const curve = h('canvas', { id: 'curve', width: 90, height: 60, 'aria-label': 'Easing curve' });
    const draw = () => {
      const c = curve.getContext('2d');
      c.clearRect(0, 0, 90, 60);
      c.strokeStyle = '#ffb23e';
      c.lineWidth = 2;
      c.beginPath();
      for (let i = 0; i <= 60; i++) {
        const u = i / 60, v = i === 60 ? 1 : FF.ease(key, u);
        c[i ? 'lineTo' : 'moveTo'](5 + u * 80, 48 - v * 36);
      }
      c.stroke();
    };
    if (key.e === 'custom') {
      ['x1', 'y1', 'x2', 'y2'].forEach((n, i) => {
        const inp = h('input', { type: 'number', step: 0.05, min: i % 2 ? -1 : 0, max: i % 2 ? 2 : 1, value: key.bz[i] });
        inp.oninput = () => { const v = parseFloat(inp.value); if (Number.isFinite(v)) { key.bz[i] = v; draw(); requestRender(); } };
        inp.onchange = commit;
        box.append(h('label', {}, n + ' ', inp));
      });
    }
    box.append(curve, h('button', {
      onclick: () => {
        keys.splice(keys.indexOf(key), 1);
        if (!keys.length) {
          delete keyStore(s.layer)[s.k];
          if (s.k === 'visible') s.layer.visible = key.v; else baseStore(s.layer)[s.k] = key.v;
        }
        state.selKey = null;
        commit();
        renderTimeline();
        syncControls();
        requestRender();
      },
    }, 'Delete keyframe'));
    draw();
  }

  function sweep() {
    const d = state.doc.anim.duration;
    state.doc.gkeys.x = [{ t: 0, v: -45, e: 'ease-in-out' }, { t: d, v: 45, e: 'ease-in-out' }];
    commit(); renderTimeline(); syncControls(); setPlaying(true);
  }
  function fade() {
    const d = state.doc.anim.duration;
    state.doc.gkeys.opacity = [{ t: 0, v: 0, e: 'ease-out' }, { t: d * 0.25, v: 100, e: 'linear' }, { t: d * 0.75, v: 100, e: 'ease-in' }, { t: d, v: 0, e: 'linear' }];
    commit(); renderTimeline(); syncControls(); setPlaying(true);
  }

  /* ------------------------------------------------------------ preview interaction */
  function applyZoom() {
    if (state.zoom <= 1) state.panX = state.panY = 0;
    $('#zoomer').style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    $('#zoomFit').textContent = Math.round(state.zoom * 100) + '%';
    requestRender();
  }
  const zoomBy = (k) => { state.zoom = clamp(state.zoom * k, 0.5, 8); applyZoom(); };

  function setupStage() {
    const stage = $('#stage'), pointers = new Map();
    let drag = null, pinch = null;
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      stage.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, e);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, z: state.zoom };
        drag = null;
        return;
      }
      let mode = $('#drag').value;
      if (e.button === 1) mode = 'pan';
      const layer = selected();
      if (mode === 'element' && !layer) { toast('Select an element in the stack first'); mode = 'light'; }
      const target = mode === 'element' ? layer : null;
      drag = { mode, target, x: e.clientX, y: e.clientY, px: state.panX, py: state.panY, moved: false };
      if (mode !== 'pan') Object.assign(drag, { vx: valueOf(target, defOf(target, 'x')), vy: valueOf(target, defOf(target, 'y')) });
    });
    stage.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, e);
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        state.zoom = clamp((pinch.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) / pinch.d, 0.5, 8);
        return applyZoom();
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      if (drag.mode === 'pan') { state.panX = drag.px + dx; state.panY = drag.py + dy; return applyZoom(); }
      const r = canvas.getBoundingClientRect();
      let mx = (dx / r.width) * 100, my = (dy / r.height) * 100;
      if (drag.target) {
        // Element offsets turn with the global rotation, so turn the finger movement back.
        const a = (-valueOf(null, defOf(null, 'rotation')) * Math.PI) / 180;
        const ox = (dx * Math.cos(a) - dy * Math.sin(a)) / r.width, oy = (dx * Math.sin(a) + dy * Math.cos(a)) / r.height;
        mx = ox * 100; my = oy * 100;
      }
      setValue(drag.target, defOf(drag.target, 'x'), Math.round((drag.vx + mx) * 10) / 10);
      setValue(drag.target, defOf(drag.target, 'y'), Math.round((drag.vy + my) * 10) / 10);
      syncControls();
    });
    const up = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pointers.size < 2) pinch = null;
      if (drag && drag.moved && drag.mode !== 'pan') commit();
      drag = null;
    };
    stage.addEventListener('pointerup', up);
    stage.addEventListener('pointercancel', up);
    stage.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
    new ResizeObserver(requestRender).observe(stage);
  }

  function toggleFull(on) {
    const stage = $('#stage');
    const active = stage.classList.contains('faux') || document.fullscreenElement === stage;
    if (on === undefined) on = !active;
    if (!on) {
      stage.classList.remove('faux');
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => { stage.classList.add('faux'); requestRender(); });
    else stage.classList.add('faux');
    requestRender();
  }

  /* ------------------------------------------------------------ dialogs */
  let closeModal = null;
  function modal(build) {
    return new Promise((resolve) => {
      if (closeModal) closeModal(null);
      FF.picker.close();
      const wrap = $('#modal'), box = wrap.firstElementChild;
      box.textContent = '';
      const done = (v) => { wrap.hidden = true; box.textContent = ''; closeModal = null; resolve(v); };
      closeModal = done;
      build(box, done);
      wrap.hidden = false;
    });
  }
  $('#about').onclick = () => modal((box, done) => {
    box.append(h('h3', null, 'FlareForge'), h('p', null, 'Created By President Fx.'), h('p', null, 'A modular optical flare editor.'), h('button', { class: 'primary', onclick: () => done(null) }, 'Close'));
  });
  const ask = (title, value) => modal((box, done) => {
    const inp = h('input', { type: 'text', value, maxlength: 80 });
    inp.addEventListener('keydown', (e) => e.key === 'Enter' && done(inp.value.trim() || null));
    box.append(h('h3', {}, title), inp, h('div', { class: 'row' }, h('button', { onclick: () => done(null) }, 'Cancel'), h('button', { class: 'primary', onclick: () => done(inp.value.trim() || null) }, 'OK')));
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  });
  const confirmBox = (title, action) => modal((box, done) => {
    box.append(h('h3', {}, title), h('div', { class: 'row' }, h('button', { onclick: () => done(false) }, 'Cancel'), h('button', { class: 'primary', onclick: () => done(true) }, action)));
  });
  const choose = (title, items) => modal((box, done) => {
    box.append(h('h3', {}, title), ...items.map(([v, label]) => h('button', { onclick: () => done(v) }, label)), h('button', { onclick: () => done(null) }, 'Cancel'));
  });

  let toastTimer = 0;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function exportDialog() {
    setPlaying(false);
    modal((box, done) => {
      const opt = (v, label) => h('option', { value: v }, label);
      const kind = h('select', {}, opt('video', 'Video (MP4) for Alight Motion'), opt('png', 'PNG still, black background'), opt('alpha', 'PNG still, transparent'), opt('seq', 'PNG sequence (ZIP)'), opt('seqa', 'Transparent PNG sequence (ZIP)'), opt('json', 'Preset file (.json)'), opt('ofp', 'Optical Flares preset (.ofp), experimental'), opt('all', 'All my saved presets (.json)'));
      const size = h('select', {}, [720, 1080, 1440, 2160].map((s) => opt(s, FF.exporter.frameSize(state.doc.frame, s).join(' × '))));
      size.value = FF.store.get('exportSize', 1080);
      const info = h('p', {});
      const bar = h('progress', { max: 1, value: 0, hidden: true });
      const job = { cancelled: false, progress: (v) => { bar.value = v; } };
      const go = h('button', { class: 'primary' }, 'Export');
      const cancel = h('button', { onclick: () => { job.cancelled = true; done(); } }, 'Close');
      const share = h('button', { hidden: true }, 'Share…');
      const describe = () => {
        const d = state.doc.anim;
        const still = `Frame at ${state.time.toFixed(2)} s.`;
        const moving = `${d.duration} s at ${d.fps} fps (${FF.exporter.frameCount(state.doc)} frames). Set length and FPS on the timeline.`;
        info.textContent = {
          video: moving + ' In Alight Motion, add it above your footage and set the layer blending mode to Screen.',
          png: still + ' Use Screen blending in Alight Motion.', alpha: still + ' Has real transparency; Normal blending works.',
          seq: moving, seqa: moving + ' Large sizes need a lot of memory.',
          json: 'Settings only, to import again later or share.',
          ofp: `${still} An approximation for the Optical Flares plugin: it will not look identical, and animation is not saved. Alight Motion cannot open .ofp files.`, all: 'A backup of everything in your preset browser.',
        }[kind.value];
        size.disabled = ['json', 'all', 'ofp'].includes(kind.value);
      };
      kind.onchange = () => { share.hidden = true; describe(); };
      go.onclick = async () => {
        const [width, height] = FF.exporter.frameSize(state.doc.frame, +size.value);
        FF.store.set('exportSize', +size.value);
        const base = FF.exporter.safeName(state.doc.name);
        go.disabled = true;
        cancel.textContent = 'Cancel';
        job.cancelled = false;
        bar.hidden = false;
        bar.removeAttribute('value');
        try {
          const k = kind.value;
          let blob, file, note = '';
          if (k === 'json') { blob = new Blob([presetFile(state.doc)], { type: 'application/json' }); file = base + '.flare.json'; }
          else if (k === 'ofp') {
            const r = FF.ofp.write(state.doc, state.time);
            blob = new Blob([r.data], { type: 'application/octet-stream' }); file = base + '.ofp';
            note = ` ${r.count} objects. ${r.notes.join('. ')}.`;
          }
          else if (k === 'all') { blob = new Blob([JSON.stringify({ app: 'FlareForge', presets: state.saved.map((r) => ({ folder: r.folder, preset: r.doc })) })], { type: 'application/json' }); file = 'flare-presets.json'; }
          else if (k === 'png' || k === 'alpha') { blob = await FF.exporter.png(state.doc, { time: state.time, width, height, transparent: k === 'alpha' }); file = base + (k === 'alpha' ? ' transparent' : '') + '.png'; }
          else if (k === 'seq' || k === 'seqa') { blob = await FF.exporter.sequence(state.doc, { width, height, transparent: k === 'seqa' }, job); file = base + ' frames.zip'; }
          else {
            const r = await FF.exporter.video(state.doc, { width, height }, job);
            blob = r.blob; file = base + '.' + r.ext;
            note = ` ${r.codec}${r.realtime ? ', captured in real time (check for dropped frames)' : ''}.`;
            if (r.ext === 'webm' || r.codec === 'VP9') note += ' If Alight Motion will not open it, export a PNG sequence or use Chrome for H.264.';
          }
          if (job.cancelled) return;
          await FF.exporter.download(blob, file);
          bar.value = 1;
          info.textContent = `Saved ${file} (${(blob.size / 1048576).toFixed(1)} MB).${note}`;
          const f = new File([blob], file, { type: blob.type });
          if (navigator.canShare && navigator.canShare({ files: [f] })) { share.hidden = false; share.onclick = () => navigator.share({ files: [f] }).catch(() => {}); }
        } catch (e) {
          if (e.message !== 'cancelled') { console.error(e); info.textContent = 'Export failed: ' + e.message; bar.hidden = true; }
        }
        go.disabled = false;
        cancel.textContent = 'Close';
      };
      box.append(h('h3', {}, 'Export'), h('label', {}, 'Type', kind), h('label', {}, 'Size', size), info, bar, h('div', { class: 'row' }, cancel, share, go));
      describe();
    });
  }

  /* ------------------------------------------------------------ wiring */
  function refreshEditor() { renderStack(); renderProps(); renderTimeline(); requestRender(); }
  function refreshAll() {
    $('#aspect').value = state.doc.frame;
    updateHistoryButtons();
    refreshEditor();
  }

  function compare(on) {
    state.comparing = on;
    $('#badge').hidden = !on;
    requestRender();
  }

  function init() {
    let doc = null;
    const saved = FF.store.get('autosave', null);
    if (saved && Array.isArray(saved.layers)) doc = FF.normalize(saved);
    state.doc = doc || FF.defaultDoc();
    state.baseline = FF.normalize(state.doc);
    history.list = [pack(state.doc)];
    try {
      engine = new FF.Engine(canvas, { onInvalidate: requestRender });
    } catch (e) {
      $('#fatal').hidden = false;
      $('#fatal').textContent = 'This browser cannot run the preview: ' + e.message + ' Try the latest Chrome.';
    }

    $('#undo').onclick = () => stepHistory(-1);
    $('#redo').onclick = () => stepHistory(1);
    const cmp = $('#compare');
    cmp.addEventListener('pointerdown', (e) => { cmp.setPointerCapture(e.pointerId); compare(true); });
    cmp.addEventListener('pointerup', () => compare(false));
    cmp.addEventListener('pointercancel', () => compare(false));
    cmp.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && compare(true));
    cmp.addEventListener('keyup', () => compare(false));
    cmp.addEventListener('contextmenu', (e) => e.preventDefault());
    $('#new').onclick = async () => {
      if (await confirmBox('Start a new flare? (Undo brings the current one back.)', 'New')) loadDoc(FF.BUILTINS[FF.BUILTINS.length - 1].build());
    };
    $('#import').onclick = () => $('#importFile').click();
    $('#importFile').onchange = (e) => { const files = [...e.target.files]; e.target.value = ''; importFiles(files); };
    $('#save').onclick = savePreset;
    $('#export').onclick = exportDialog;

    document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => setLibTab(b.dataset.lib); });
    document.querySelectorAll('#mobiletabs button').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
    $('#search').oninput = renderLibrary;
    $('#addComponent').onclick = async () => {
      const t = await choose('Add component', ORDER.map((k) => [k, TYPES[k].icon + '  ' + TYPES[k].name]));
      if (t) { addLayer(t); showTab('edit'); }
    };

    $('#zoomIn').onclick = () => zoomBy(1.25);
    $('#zoomOut').onclick = () => zoomBy(0.8);
    $('#zoomFit').onclick = () => { state.zoom = 1; applyZoom(); };
    $('#quality').value = state.quality;
    $('#quality').onchange = (e) => { state.quality = e.target.value; FF.store.set('quality', state.quality); requestRender(); };
    $('#aspect').onchange = (e) => { state.doc.frame = e.target.value; commit(); requestRender(); };
    $('#guidesBtn').onclick = (e) => { const g = $('#guides'); g.hidden = !g.hidden; e.currentTarget.setAttribute('aria-pressed', String(!g.hidden)); requestRender(); };
    $('#alphaBtn').onclick = (e) => { const on = document.body.classList.toggle('alpha'); e.currentTarget.setAttribute('aria-pressed', String(on)); requestRender(); };
    $('#full').onclick = () => toggleFull();
    $('#exitFull').onclick = () => toggleFull(false);
    document.addEventListener('fullscreenchange', requestRender);

    $('#play').onclick = () => setPlaying(!state.playing);
    $('#rewind').onclick = () => { setPlaying(false); seek(0); };
    $('#duration').onchange = (e) => { state.doc.anim.duration = clamp(+e.target.value || 4, 0.2, 60); commit(); renderTimeline(); seek(state.time); };
    $('#fps').onchange = (e) => { state.doc.anim.fps = clamp(Math.round(+e.target.value) || 30, 1, 120); commit(); renderTimeline(); };
    $('#sweep').onclick = sweep;
    $('#fade').onclick = fade;

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (closeModal) closeModal(null); else toggleFull(false); FF.picker.close(); return; }
      if (e.target.matches('input, select, textarea') && !e.target.matches('[type="range"], [type="checkbox"]')) return;
      if (!$('#modal').hidden) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); stepHistory(e.shiftKey ? 1 : -1); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); stepHistory(1); }
      else if (e.key === ' ' && !e.target.matches('button, summary, input')) { e.preventDefault(); setPlaying(!state.playing); }
      else if (e.key === 'Delete' && selected()) removeLayer(selected());
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && state.playing) setPlaying(false); });
    window.addEventListener('pagehide', () => FF.store.set('autosave', state.doc));
    window.addEventListener('resize', requestRender);

    setupStage();
    renderLibrary();
    refreshAll();
    reloadSaved();

    FF.app = { state, importFiles, loadDoc, addLayer, seek, engine: () => engine };
  }

  init();
})();
