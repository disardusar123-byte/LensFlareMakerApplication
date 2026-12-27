/* Full-resolution export. Uses its own renderer, so preview quality never affects the output. */
'use strict';
(function () {
  const FF = window.FF;

  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  /* shortSide = 720 / 1080 / 1440 / 2160 */
  function frameSize(aspect, shortSide) {
    const [a, b] = aspect.split(':').map(Number);
    let w = a >= b ? (shortSide * a) / b : shortSide;
    let h = a >= b ? shortSide : (shortSide * b) / a;
    const k = Math.min(1, 4096 / Math.max(w, h));
    return [even(w * k), even(h * k)];
  }

  async function withEngine(doc, w, h, fn) {
    const canvas = document.createElement('canvas');
    const engine = new FF.Engine(canvas);
    try {
      engine.resize(w, h);
      await engine.whenReady(doc);
      return await fn(engine, canvas);
    } finally {
      engine.dispose();
    }
  }

  const toBlob = (canvas) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not encode PNG'))), 'image/png'));
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  const check = (job) => { if (job.cancelled) throw new Error('cancelled'); };

  async function png(doc, { time, width, height, transparent }) {
    return withEngine(doc, width, height, (engine, canvas) => {
      engine.render(doc, time, { transparent });
      return toBlob(canvas);
    });
  }

  /* ---- ZIP (stored, PNG is already compressed) ---- */
  const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  function crc32(d) { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function makeZip(files) {
    const enc = new TextEncoder(), parts = [], central = [];
    let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data);
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(12, 33, true);
      head.setUint32(14, crc, true); head.setUint32(18, f.data.length, true); head.setUint32(22, f.data.length, true);
      head.setUint16(26, name.length, true);
      parts.push(head.buffer, name, f.blob || f.data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(14, 33, true);
      c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(c.buffer, name);
      off += 30 + name.length + f.data.length;
    }
    const size = central.reduce((s, p) => s + p.byteLength, 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
    e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...central, e.buffer], { type: 'application/zip' });
  }

  const frameCount = (doc) => Math.max(1, Math.round(doc.anim.duration * doc.anim.fps));

  async function sequence(doc, { width, height, transparent }, job) {
    const total = frameCount(doc);
    if (total * width * height > 1800 * 1920 * 1080) throw new Error('That sequence is too large for browser memory. Lower the size, duration or FPS.');
    return withEngine(doc, width, height, async (engine, canvas) => {
      const files = [];
      for (let i = 0; i < total; i++) {
        check(job);
        engine.render(doc, i / doc.anim.fps, { transparent });
        const blob = await toBlob(canvas);
        const data = new Uint8Array(await blob.arrayBuffer());
        files.push({ name: `frame_${String(i + 1).padStart(4, '0')}.png`, data });
        job.progress((i + 1) / total);
        await breathe();
      }
      return makeZip(files);
    });
  }

  /* ---- video ---- */
  async function pickEncoder(width, height, fps) {
    if (typeof VideoEncoder === 'undefined' || typeof Mp4Muxer === 'undefined') return null;
    const bitrate = Math.min(60e6, Math.round(width * height * fps * 0.22));
    const options = [
      ['avc1.640034', 'avc'], ['avc1.640033', 'avc'], ['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42001f', 'avc'],
      ['vp09.00.51.08', 'vp9'], ['vp09.00.40.08', 'vp9'],
    ];
    for (const [codec, mux] of options) {
      const config = { codec, width, height, bitrate, framerate: fps };
      try { if ((await VideoEncoder.isConfigSupported(config)).supported) return { config, mux }; } catch (e) { /* try the next one */ }
    }
    return null;
  }

  async function video(doc, { width, height }, job) {
    const fps = doc.anim.fps, total = frameCount(doc);
    width = even(width); height = even(height);
    const enc = await pickEncoder(width, height, fps);
    return withEngine(doc, width, height, async (engine, canvas) => {
      if (!enc) return record(doc, engine, canvas, total, fps, job);
      const target = new Mp4Muxer.ArrayBufferTarget();
      const muxer = new Mp4Muxer.Muxer({ target, video: { codec: enc.mux, width, height, frameRate: fps }, fastStart: 'in-memory' });
      let failure = null;
      const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e; } });
      try {
        encoder.configure(enc.config);
        // Frames are rendered offline, so slow devices still get every frame at exact timing.
        for (let i = 0; i < total; i++) {
          check(job);
          if (failure) throw failure;
          engine.render(doc, i / fps);
          const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps), alpha: 'discard' });
          encoder.encode(frame, { keyFrame: i % fps === 0 });
          frame.close();
          while (encoder.encodeQueueSize > 4) await breathe();
          job.progress((i + 1) / total);
          await breathe();
        }
        await encoder.flush();
        if (failure) throw failure;
        muxer.finalize();
      } finally {
        if (encoder.state !== 'closed') encoder.close();
      }
      return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4', codec: enc.mux === 'avc' ? 'H.264' : 'VP9' };
    });
  }

  /* Fallback for browsers without WebCodecs: real-time capture. */
  async function record(doc, engine, canvas, total, fps, job) {
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) throw new Error('This browser cannot encode video. Export a PNG sequence instead.');
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    if (!type) throw new Error('No video format available. Export a PNG sequence instead.');
    const stream = canvas.captureStream(0);
    const track = stream.getVideoTracks()[0];
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 30e6 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    const start = performance.now();
    try {
      for (let i = 0; i < total; i++) {
        check(job);
        engine.render(doc, i / fps);
        if (track.requestFrame) track.requestFrame();
        job.progress((i + 1) / total);
        await new Promise((r) => setTimeout(r, Math.max(0, start + ((i + 1) * 1000) / fps - performance.now())));
      }
    } finally {
      rec.stop();
      await done;
      track.stop();
    }
    const ext = type.startsWith('video/mp4') ? 'mp4' : 'webm';
    return { blob: new Blob(chunks, { type: type.split(';')[0] }), ext, codec: ext === 'mp4' ? 'H.264' : 'WebM', realtime: true };
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  const safeName = (s) => String(s).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().slice(0, 60) || 'flare';

  FF.exporter = { frameSize, png, sequence, video, makeZip, download, safeName, frameCount };
})();
