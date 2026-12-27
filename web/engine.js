/* WebGL2 procedural renderer.
 * Every component is drawn as analytic geometry that only covers the pixels it lights, into an HDR
 * buffer; a single post pass adds bloom, grade and alpha. A checkpoint buffer keeps the composite of
 * the unchanged layers underneath the one being edited, so only layers from there up are redrawn. */
'use strict';
(function () {
  const FF = window.FF;
  const RAD = Math.PI / 180;

  const HEAD = `#version 300 es
precision highp float;
`;
  const COMMON_FS = `
uniform float uScale;   // HDR encode factor (1 when float buffers exist)
uniform int uMode;      // 0 additive, 1 clamped, 2 multiply
out vec4 outColor;
void emit(vec3 c) {
  c = max(c, 0.0);
  if (uMode == 2) {
    float a = clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0);
    outColor = vec4(mix(vec3(1.0), c / max(a, 1e-4), a), 1.0);
    return;
  }
  if (uMode == 1) c = min(c, vec3(1.0));
  outColor = vec4(c * uScale, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0));
}
vec3 hsv(float h, float s, float v) {
  vec3 k = clamp(abs(fract(h + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
  return v * mix(vec3(1.0), k, s);
}
float sq(float x) { return x * x; }
`;

  /* ---- rotated quad, used by the single-draw programs ---- */
  const QUAD_VS = HEAD + `
layout(location=0) in vec2 aCorner;
uniform vec2 uRes, uCenter, uHalf;
uniform float uRot;
out vec2 vP;
void main() {
  vP = aCorner * uHalf;
  float c = cos(uRot), s = sin(uRot);
  vec2 w = uCenter + vec2(c * vP.x - s * vP.y, s * vP.x + c * vP.y);
  gl_Position = vec4(w.x / uRes.x * 2.0 - 1.0, 1.0 - w.y / uRes.y * 2.0, 0.0, 1.0);
}`;

  const GLOW_FS = HEAD + COMMON_FS + `
in vec2 vP;
uniform vec4 uLobe[4];   // radius px, amplitude, power, kind
uniform vec3 uCol[4];
uniform vec3 uCol2;      // outer tint of lobe 0 when kind == 3
uniform vec2 uStretch;
uniform float uGamma;
void main() {
  vec2 p = vP / uStretch;
  float d = length(p);
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 L = uLobe[i];
    if (L.y <= 0.0) continue;
    float x = d / max(L.x, 0.5);
    float v = 0.0;
    vec3 col = uCol[i];
    if (L.w < 0.5) {            // hot disc
      v = 1.0 - smoothstep(0.55, 1.35, x) + 0.55 * exp(-x * x * 0.55);
      v *= 1.0 - smoothstep(3.0, 4.0, x);
    } else if (L.w < 1.5) {     // soft gaussian-like falloff
      v = max(exp(-pow(x * 2.2, L.z)) - exp(-pow(2.2, L.z)), 0.0);
    } else if (L.w < 2.5) {     // inverse-square halo
      v = max(1.0 / (1.0 + sq(x * 6.0)) - 1.0 / 37.0, 0.0) * 37.0 / 36.0;
    } else {                    // radial glow with inner/outer color
      v = pow(max(1.0 - x, 0.0), L.z);
      col = mix(uCol[i], uCol2, smoothstep(0.0, 0.8, x));
    }
    sum += col * v * L.y;
  }
  if (uGamma != 1.0) sum = pow(sum, vec3(uGamma));
  emit(sum);
}`;

  const STREAK_FS = HEAD + COMMON_FS + `
in vec2 vP;
uniform float uShift, uLenL, uLenR, uThick, uSoft, uTaper, uCore, uCenterB, uLeft, uRight, uGain;
uniform float uRainbow, uRainPos, uRainWidth, uChroma, uGrad;
uniform vec3 uC1, uC2, uC3;
float line(float y, float th) { return exp(-1.6 * sq(y / th)); }
void main() {
  float lx = vP.x + uShift, ly = vP.y;
  bool neg = lx < 0.0;
  float len = neg ? uLenL : uLenR;
  float x = abs(lx) / max(len, 1.0);
  if (x >= 1.0) discard;
  float lon = pow(1.0 - x, uTaper) * (neg ? uLeft : uRight);
  float th = uThick * (1.0 - 0.55 * x);
  float off = uChroma * th * 2.2 * smoothstep(0.0, 0.5, x);
  vec3 thin = vec3(line(ly - off, th), line(ly, th), line(ly + off, th));
  float wide = exp(-abs(ly) / (th * (1.5 + uSoft * 7.0))) * uSoft * 0.55;
  vec3 col = uC1;
  if (uGrad > 0.5) col = x < 0.22 ? mix(uC1, uC2, x / 0.22) : mix(uC2, uC3, (x - 0.22) / 0.78);
  float hot = exp(-x * 11.0);
  vec3 lineCol = mix(col, vec3(1.0), clamp(hot * uCore * 0.55, 0.0, 0.85));
  vec3 sum = (lineCol * thin * (0.55 + 1.3 * hot) * uCore + col * wide) * lon;
  float cb = exp(-x * x * 160.0) * exp(-sq(ly / (th * 3.5)));
  sum += mix(uC1, vec3(1.0), 0.6) * cb * uCenterB * (neg ? uLeft : uRight);
  if (uRainbow > 0.0) {
    float u = (x - uRainPos) / max(uRainWidth, 0.001);
    float band = exp(-u * u * 2.0);
    vec3 rb = hsv(clamp(u * 0.45 + 0.42, 0.0, 0.82), 0.95, 1.0);
    float prof = line(ly, th * 2.0) + 0.35 * exp(-abs(ly) / (th * 6.0));
    float fine = 0.75 + 0.25 * sin(x * 190.0) * sin(x * 67.0);
    sum += rb * band * prof * uRainbow * fine * pow(1.0 - x, 0.5) * (neg ? uLeft : uRight);
  }
  emit(sum * uGain);
}`;

  const RING_FS = HEAD + COMMON_FS + `
in vec2 vP;
uniform float uR, uTh, uSoft, uArc, uFeather, uArcRot, uGradAmt, uRainbow, uInside, uAmp;
uniform vec2 uEll;
uniform vec3 uC1, uC2;
void main() {
  vec2 q = vP / uEll;
  float d = length(q);
  float inner = uR - uTh, mid = uR - uTh * 0.5, hw = uTh * 0.5;
  float e = max(1.2, hw * 0.35);
  float box = smoothstep(-e, e, d - inner) * (1.0 - smoothstep(-e, e, d - uR));
  float gs = exp(-sq((d - mid) / (hw * 0.95 + 1.0)));
  float band = mix(box, gs, uSoft);
  float haze = uInside * pow(clamp(d / max(uR, 1.0), 0.0, 1.0), 4.0) * (1.0 - smoothstep(uR - e, uR + e, d));
  float ang = atan(q.y, q.x) - uArcRot;
  float mask = 1.0;
  if (uArc < 6.2831) {
    float a = abs(mod(ang + 3.14159265, 6.2831853) - 3.14159265);
    float half_ = uArc * 0.5;
    mask = 1.0 - smoothstep(half_ * (1.0 - uFeather), half_ + 0.002, a);
  }
  vec3 col = mix(uC1, uC2, uGradAmt * (0.5 + 0.5 * sin(ang)));
  if (uRainbow > 0.0) {
    float h = 0.78 * (1.0 - clamp((d - inner + e) / (uTh + 2.0 * e), 0.0, 1.0));
    col = mix(col, hsv(h, 0.9, 1.0), uRainbow);
  }
  emit(col * (band + haze) * mask * uAmp);
}`;

  const HAZE_FS = HEAD + COMMON_FS + `
in vec2 vP;
uniform float uR, uStretchX, uNoise, uNoiseScale, uTime, uSeed, uAmp;
uniform vec3 uC1;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = vec2(vP.x / uStretchX, vP.y);
  float d = length(p) / max(uR, 1.0);
  if (d >= 1.0) discard;
  float fall = sq(1.0 - d) * (1.0 - smoothstep(0.85, 1.0, d));
  vec2 q = vP / max(uNoiseScale, 1.0) + uSeed * 1.731;
  float n = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { n += a * noise(q + uTime * (0.3 + float(i) * 0.17)); q = q * 2.03 + 11.7; a *= 0.5; }
  float tex = mix(1.0, clamp((n - 0.25) * 2.2, 0.0, 2.0), uNoise);
  emit(uC1 * fall * tex * uAmp);
}`;

  const IMAGE_FS = HEAD + COMMON_FS + `
in vec2 vP;
uniform vec2 uHalf;
uniform sampler2D uTex;
uniform vec3 uC1;
uniform float uAmp, uBias;
void main() {
  vec2 uv = vP / uHalf * 0.5 + 0.5;
  vec4 t = texture(uTex, uv, uBias);
  emit(t.rgb * t.a * uC1 * uAmp);
}`;

  /* ---- instanced rays / lines / spectral segments ---- */
  const RAY_VS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA;   // origin.xy, angle, width
layout(location=2) in vec4 iB;   // r0, r1, mode, hueSpan
layout(location=3) in vec4 iC;   // rgb, intensity
layout(location=4) in vec4 iD;   // tip rgb, hueStart
layout(location=5) in vec4 iE;   // sharpness, softness, inner, outer
uniform vec2 uRes;
out vec2 vP; flat out vec4 vB, vC, vD, vE; flat out float vW;
void main() {
  float pad = iA.w * 2.0 + 2.0;
  float along = mix(iB.x - pad, iB.y + pad, aCorner.x * 0.5 + 0.5);
  float across = aCorner.y * (iA.w * 2.6 + 2.0);
  float c = cos(iA.z), s = sin(iA.z);
  vec2 w = iA.xy + vec2(c * along - s * across, s * along + c * across);
  vP = vec2(along, across); vB = iB; vC = iC; vD = iD; vE = iE; vW = iA.w;
  gl_Position = vec4(w.x / uRes.x * 2.0 - 1.0, 1.0 - w.y / uRes.y * 2.0, 0.0, 1.0);
}`;
  const RAY_FS = HEAD + COMMON_FS + `
in vec2 vP; flat in vec4 vB, vC, vD, vE; flat in float vW;
void main() {
  float mode = vB.z;
  float u = (vP.x - vB.x) / max(vB.y - vB.x, 1.0);
  float lon, w = vW;
  vec3 col = vC.rgb;
  if (mode < 0.5) {                 // tapered ray from the light outwards
    if (u < -0.01 || u > 1.0) discard;
    w *= mix(1.0, max(1.0 - u, 0.04), vE.x);
    lon = mix(vE.z, vE.w, u) * pow(max(1.0 - u, 0.0), mix(0.5, 1.7, vE.x)) * smoothstep(-0.03, 0.015, u);
    col = mix(vC.rgb, vD.rgb, smoothstep(0.0, 0.85, u));
  } else if (mode < 1.5) {          // symmetric streak segment
    float x = abs(u * 2.0 - 1.0);
    if (x >= 1.0) discard;
    lon = pow(1.0 - x, 1.4);
    w *= 1.0 - 0.5 * x;
  } else {                          // spectral segment
    if (u <= 0.0 || u >= 1.0) discard;
    lon = sq(sin(u * 3.14159265));
    col = vC.rgb * hsv(fract((vD.a + u * vB.w) / 360.0), 0.92, 1.0);
  }
  float aw = sqrt(w * w + 0.45);
  float v = vP.y / aw;
  float prof = exp(-v * v * mix(2.4, 0.8, vE.y)) * (1.0 - smoothstep(2.0, 2.6, abs(v))) * min(1.0, (w + 0.12) / aw);
  emit(col * prof * lon * vC.a);
}`;

  /* ---- instanced sprites: ghosts, orbs, polygons, dashes, stars ---- */
  const SPR_VS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iA;   // center.xy, half.xy
layout(location=2) in vec4 iB;   // rot, shape, sides/points, softness
layout(location=3) in vec4 iC;   // rgb, intensity
layout(location=4) in vec4 iD;   // rim, fill, roundness, fringe
uniform vec2 uRes;
out vec2 vP; flat out vec4 vB, vC, vD;
void main() {
  vec2 half_ = max(iA.zw, vec2(1.0));
  float grow = 1.0 + 0.12 + iD.w * 0.1;
  vec2 q = aCorner * half_ * grow;
  float c = cos(iB.x), s = sin(iB.x);
  vec2 w = iA.xy + vec2(c * q.x - s * q.y, s * q.x + c * q.y);
  vP = aCorner * grow; vB = iB; vC = iC; vD = iD;
  gl_Position = vec4(w.x / uRes.x * 2.0 - 1.0, 1.0 - w.y / uRes.y * 2.0, 0.0, 1.0);
}`;
  const SPR_FS = HEAD + COMMON_FS + `
in vec2 vP; flat in vec4 vB, vC, vD;
float shape(vec2 p) {
  float r = length(p);
  float n = vB.z;
  if (n < 2.5) return r;
  float seg = 6.2831853 / n;
  float a = mod(atan(p.y, p.x), seg) - seg * 0.5;
  return mix(r * cos(a) / cos(seg * 0.5), r, vD.z);
}
float disc(float d) {
  float soft = clamp(vB.w, 0.02, 1.0);
  float body = 1.0 - smoothstep(1.0 - soft, 1.0 + 0.03, d);
  float edge = mix(0.35, 1.0, smoothstep(0.0, 1.0, d));
  float w = 0.035 + soft * 0.12;
  float rim = exp(-sq((d - (1.0 - w * 1.2)) / w));
  return body * edge * vD.y + rim * vD.x;
}
void main() {
  float kind = vB.y;
  vec3 v;
  if (kind < 0.5) {                        // disc / polygon with chromatic fringe
    float d = shape(vP), f = vD.w * 0.09;
    v = f > 0.0 ? vec3(disc(d * (1.0 - f)), disc(d), disc(d * (1.0 + f))) : vec3(disc(d));
  } else if (kind < 1.5) {                 // soft dash / dot
    float d = length(vP);
    float k = mix(9.0, 2.5, vB.w);
    v = vec3(max(exp(-d * d * k) - exp(-k), 0.0));
  } else {                                 // star / cross
    float r = length(vP);
    float a = atan(vP.y, vP.x);
    float arms = pow(abs(cos(a * vB.z * 0.5)), mix(220.0, 8.0, vB.w) * (0.35 + r));
    v = vec3(exp(-r * r * 40.0) + arms * sq(max(1.0 - r, 0.0)) * 1.2);
  }
  emit(vC.rgb * v * vC.a);
}`;

  const FULL_VS = HEAD + `
layout(location=0) in vec2 aCorner;
out vec2 vUv;
void main() { vUv = aCorner * 0.5 + 0.5; gl_Position = vec4(aCorner, 0.0, 1.0); }`;

  const DOWN_FS = HEAD + `
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uTexel; uniform float uThresh, uDec;
vec3 s(vec2 d) { return texture(uTex, vUv + d * uTexel).rgb; }
void main() {
  vec3 c = (s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1))) * 0.25 * uDec;
  if (uThresh > 0.0) { float m = max(c.r, max(c.g, c.b)); c *= max(m - uThresh, 0.0) / max(m, 1e-4); c = min(c, vec3(4.0)); }
  o = vec4(c / uDec, 1.0);
}`;
  const UP_FS = HEAD + `
in vec2 vUv; out vec4 o;
uniform sampler2D uTex; uniform vec2 uTexel;
vec3 s(float x, float y) { return texture(uTex, vUv + vec2(x, y) * uTexel).rgb; }
void main() {
  vec3 c = s(0.,0.)*4.0 + (s(1.,0.)+s(-1.,0.)+s(0.,1.)+s(0.,-1.))*2.0 + s(1.,1.)+s(-1.,1.)+s(1.,-1.)+s(-1.,-1.);
  o = vec4(c / 16.0, 1.0);
}`;

  const POST_FS = HEAD + `
in vec2 vUv; out vec4 o;
uniform sampler2D uScene, uBloom;
uniform float uDec, uBloomAmt, uExposure, uTemp, uSat, uContrast, uHighlight, uCA, uDist, uGrain, uSeed;
uniform vec3 uBg;
uniform int uAlpha;
uniform vec2 uAspect;
vec3 hdr(vec2 uv) {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec3(0.0);
  return texture(uScene, uv).rgb * uDec + texture(uBloom, uv).rgb * uDec * uBloomAmt;
}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float shoulder(float x) { const float k = 0.7; return x < k ? x : k + (1.0 - k) * (1.0 - exp(-(x - k) / (1.0 - k))); }
void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c * uAspect, c * uAspect);
  c *= 1.0 + uDist * (r2 - 0.25);
  vec3 col;
  if (uCA > 0.0) col = vec3(hdr(0.5 + c * (1.0 - uCA)).r, hdr(0.5 + c).g, hdr(0.5 + c * (1.0 + uCA)).b);
  else col = hdr(0.5 + c);
  col *= uExposure * vec3(1.0 + uTemp * 0.3, 1.0 + uTemp * 0.04, 1.0 - uTemp * 0.3);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(lum), col, uSat), 0.0);
  if (uContrast != 1.0) col = pow(col, vec3(uContrast));
  float m = max(col.r, max(col.g, col.b));
  col = mix(col, vec3(m), uHighlight * smoothstep(0.85, 2.6, m));
  col = vec3(shoulder(col.r), shoulder(col.g), shoulder(col.b));
  if (uGrain > 0.0) col *= 1.0 + (hash(vUv * 913.7 + uSeed) - 0.5) * uGrain;
  col = clamp(col, 0.0, 1.0);
  float dither = (hash(vUv * 517.3 + 0.17) - 0.5) / 255.0;
  if (uAlpha == 1) {
    float a = max(col.r, max(col.g, col.b));
    a = a > 0.5 / 255.0 ? clamp(a + dither, 0.0, 1.0) : 0.0;
    o = vec4(min(col, vec3(a)), a);      // premultiplied: composites over black exactly like the opaque render
  } else {
    col = uBg + col * (1.0 - uBg);
    o = vec4(col + (max(col.r, max(col.g, col.b)) > 0.002 ? dither : 0.0), 1.0);
  }
}`;

  /* ---------------------------------------------------------------- helpers */
  const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
  const mix = (a, b, t) => a + (b - a) * t;
  const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  function rng(seed) {
    let a = (Math.round(seed) * 2654435761) >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hueShiftColor(c, amt) {
    if (!amt) return c;
    const a = amt * Math.PI * 2, co = Math.cos(a), si = Math.sin(a);
    const k = (1 - co) / 3, s3 = Math.sqrt(1 / 3) * si;
    return [
      Math.max(0, c[0] * (co + k) + c[1] * (k - s3) + c[2] * (k + s3)),
      Math.max(0, c[0] * (k + s3) + c[1] * (co + k) + c[2] * (k - s3)),
      Math.max(0, c[0] * (k - s3) + c[1] * (k + s3) + c[2] * (co + k)),
    ];
  }

  class Engine {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.opts = opts || {};
      const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' });
      if (!gl) throw new Error('WebGL2 is not available in this browser.');
      this.gl = gl;
      this.images = new Map();
      this.lost = false;
      canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
      canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._init(); if (this.opts.onInvalidate) this.opts.onInvalidate(); });
      this._init();
      this.stats = { layersDrawn: 0, lastMs: 0 };
    }

    _init() {
      const gl = this.gl;
      this.float = !!gl.getExtension('EXT_color_buffer_float') && !this.opts.forceLowPrecision;
      this.enc = this.float ? 1 : 0.25;
      this.prog = {
        glow: this._program(QUAD_VS, GLOW_FS), streak: this._program(QUAD_VS, STREAK_FS),
        ring: this._program(QUAD_VS, RING_FS), haze: this._program(QUAD_VS, HAZE_FS),
        image: this._program(QUAD_VS, IMAGE_FS), ray: this._program(RAY_VS, RAY_FS),
        sprite: this._program(SPR_VS, SPR_FS), down: this._program(FULL_VS, DOWN_FS),
        up: this._program(FULL_VS, UP_FS), post: this._program(FULL_VS, POST_FS),
      };
      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      this.quadVao = gl.createVertexArray();
      gl.bindVertexArray(this.quadVao);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      this.instBuf = gl.createBuffer();
      const inst = (n) => {
        const vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, quad);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
        for (let i = 0; i < n; i++) {
          gl.enableVertexAttribArray(i + 1);
          gl.vertexAttribPointer(i + 1, 4, gl.FLOAT, false, n * 16, i * 16);
          gl.vertexAttribDivisor(i + 1, 1);
        }
        return vao;
      };
      this.rayVao = inst(5);
      this.sprVao = inst(4);
      gl.bindVertexArray(null);
      this.images.clear();
      this.w = this.h = 0;
      this.targets = null;
    }

    _program(vs, fs) {
      const gl = this.gl;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      const v = compile(gl.VERTEX_SHADER, vs), f = compile(gl.FRAGMENT_SHADER, fs);
      gl.attachShader(p, v); gl.attachShader(p, f);
      gl.linkProgram(p);
      gl.deleteShader(v); gl.deleteShader(f);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
      const u = {};
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        u[info.name.replace('[0]', '')] = gl.getUniformLocation(p, info.name);
      }
      return { p, u };
    }

    _target(w, h) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, this.float ? gl.RGBA16F : gl.RGBA8, w, h);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return { tex, fb, w, h };
    }

    resize(w, h) {
      const max = Math.min(4096, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
      const k = Math.min(1, max / Math.max(w, h));
      w = Math.max(2, Math.round(w * k));
      h = Math.max(2, Math.round(h * k));
      if (w === this.w && h === this.h) return;
      const gl = this.gl;
      this._freeTargets();
      this.canvas.width = w;
      this.canvas.height = h;
      this.w = w; this.h = h;
      const bloom = [];
      let bw = w, bh = h;
      for (let i = 0; i < 6; i++) {
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
        bloom.push(this._target(bw, bh));
      }
      this.targets = { acc: this._target(w, h), check: this._target(w, h), bloom };
      this.checkCount = -1;
      this.lastKeys = [];
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _freeTargets() {
      const gl = this.gl;
      if (!this.targets) return;
      for (const t of [this.targets.acc, this.targets.check, ...this.targets.bloom]) {
        gl.deleteTexture(t.tex);
        gl.deleteFramebuffer(t.fb);
      }
      this.targets = null;
    }

    dispose() {
      const gl = this.gl;
      this._freeTargets();
      for (const e of this.images.values()) if (e.tex) gl.deleteTexture(e.tex);
      this.images.clear();
      for (const k in this.prog) gl.deleteProgram(this.prog[k].p);
      const ext = gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    }

    invalidate() { this.checkCount = -1; this.lastKeys = []; }

    _image(src) {
      let e = this.images.get(src);
      if (e) return e;
      const gl = this.gl;
      e = { tex: null, w: 1, h: 1, ready: null };
      this.images.set(src, e);
      e.ready = new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          const k = Math.min(1, 2048 / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * k));
          c.height = Math.max(1, Math.round(img.height * k));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          if (this.gl.isContextLost()) return resolve();
          e.tex = gl.createTexture();
          e.w = c.width; e.h = c.height;
          gl.bindTexture(gl.TEXTURE_2D, e.tex);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          this.invalidate();
          resolve();
          if (this.opts.onInvalidate) this.opts.onInvalidate();
        };
        img.onerror = () => resolve();
        img.src = src;
      });
      return e;
    }

    whenReady(doc) {
      return Promise.all(doc.layers.filter((l) => l.type === 'custom' && l.p.image).map((l) => this._image(l.p.image).ready));
    }

    /* ------------------------------------------------------------ frame */
    render(doc, time, opts) {
      if (this.lost || !this.targets) return;
      const t0 = performance.now();
      const gl = this.gl;
      opts = opts || {};
      const g = FF.evalGlobal(doc, time);
      const layers = [];
      const keys = [];
      const gkey = [g.x, g.y, g.scale, g.rotation, g.brightness, g.opacity, g.glow, g.tint, g.tintAmt, g.streakLength, g.ringSize].join();
      doc.layers.forEach((layer, i) => {
        if (!layer.enabled) return;
        if (opts.solo && layer.id !== opts.solo) return;
        const e = FF.evalLayer(layer, time, i);
        if (!e.visible) return;
        const animatedNoise = layer.type === 'scatter' && e.p.evolve;
        const sig = Object.assign({}, e.p);
        if (!animatedNoise) delete sig._time;
        if (sig.image) sig.image = sig.image.length + sig.image.slice(-48);
        layers.push({ layer, p: e.p });
        keys.push(layer.id + gkey + JSON.stringify(sig));
      });

      let first = 0;
      const last = this.lastKeys || [];
      while (first < keys.length && first < last.length && keys[first] === last[first]) first++;
      const acc = this.targets.acc, check = this.targets.check;
      gl.viewport(0, 0, this.w, this.h);
      let start = 0;
      this.stats.layersDrawn = 0;
      const unchanged = first === keys.length && keys.length === last.length;
      if (!unchanged) {
        if (this.checkCount > 0 && this.checkCount <= first) {
          this._blit(check, acc);
          start = this.checkCount;
        } else {
          gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
          gl.disable(gl.BLEND);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          this.checkCount = 0;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
        gl.enable(gl.BLEND);
        for (let i = start; i < layers.length; i++) {
          if (i === first && i > this.checkCount) {
            this._blit(acc, check);
            this.checkCount = i;
            gl.bindFramebuffer(gl.FRAMEBUFFER, acc.fb);
            gl.enable(gl.BLEND);
          }
          this._layer(layers[i].layer, layers[i].p, g);
          this.stats.layersDrawn++;
        }
        this.lastKeys = keys;
      }
      this._post(g, time, opts);
      this.stats.lastMs = performance.now() - t0;
    }

    _blit(from, to) {
      const gl = this.gl;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fb);
      gl.disable(gl.BLEND);
      gl.blitFramebuffer(0, 0, from.w, from.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    }

    _post(g, time, opts) {
      const gl = this.gl;
      const { acc, bloom } = this.targets;
      const dec = 1 / this.enc;
      gl.disable(gl.BLEND);
      gl.bindVertexArray(this.quadVao);
      gl.activeTexture(gl.TEXTURE0);
      const amount = g.bloom / 100;
      const draw = (prog, src, dst) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform2f(prog.u.uTexel, 1 / src.w, 1 / src.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      };
      if (amount > 0) {
        const d = this.prog.down;
        gl.useProgram(d.p);
        gl.uniform1i(d.u.uTex, 0);
        gl.uniform1f(d.u.uDec, dec);
        for (let i = 0; i < bloom.length; i++) {
          gl.uniform1f(d.u.uThresh, i === 0 ? 0.55 : 0);
          draw(d, i === 0 ? acc : bloom[i - 1], bloom[i]);
        }
        const u = this.prog.up;
        gl.useProgram(u.p);
        gl.uniform1i(u.u.uTex, 0);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = bloom.length - 1; i > 0; i--) draw(u, bloom[i], bloom[i - 1]);
        gl.disable(gl.BLEND);
      }
      const p = this.prog.post;
      gl.useProgram(p.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.w, this.h);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloom[0].tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, acc.tex);
      gl.uniform1i(p.u.uScene, 0);
      gl.uniform1i(p.u.uBloom, 1);
      gl.uniform1f(p.u.uDec, dec);
      gl.uniform1f(p.u.uBloomAmt, amount * 0.28);
      gl.uniform1f(p.u.uExposure, Math.pow(2, g.exposure));
      gl.uniform1f(p.u.uTemp, g.temperature / 100);
      gl.uniform1f(p.u.uSat, g.saturation / 100);
      gl.uniform1f(p.u.uContrast, g.contrast / 100);
      gl.uniform1f(p.u.uHighlight, g.highlight / 100);
      gl.uniform1f(p.u.uCA, (g.aberration / 100) * 0.012);
      gl.uniform1f(p.u.uDist, (g.distortion / 100) * 0.35);
      gl.uniform1f(p.u.uGrain, (g.grain / 100) * 0.5);
      gl.uniform1f(p.u.uSeed, g.grain ? (time * 61.7) % 97 : 0);
      const bg = rgb(g.background);
      gl.uniform3f(p.u.uBg, bg[0], bg[1], bg[2]);
      gl.uniform1i(p.u.uAlpha, opts.transparent ? 1 : 0);
      const m = Math.max(this.w, this.h);
      gl.uniform2f(p.u.uAspect, this.w / m, this.h / m);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /* ------------------------------------------------------------ layers */
    _blend(mode) {
      const gl = this.gl;
      gl.blendEquation(mode === 'lighten' ? gl.MAX : mode === 'subtract' ? gl.FUNC_REVERSE_SUBTRACT : gl.FUNC_ADD);
      if (mode === 'screen') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      else if (mode === 'normal') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else if (mode === 'multiply') gl.blendFunc(gl.DST_COLOR, gl.ZERO);
      else gl.blendFunc(gl.ONE, gl.ONE);
      // Screen needs both operands in 0..1, so it works on the encoded values.
      this.mode = mode === 'multiply' ? 2 : mode === 'screen' || mode === 'normal' ? 1 : 0;
    }

    _use(name) {
      const gl = this.gl, pr = this.prog[name];
      gl.useProgram(pr.p);
      gl.uniform1f(pr.u.uScale, this.enc);
      gl.uniform1i(pr.u.uMode, this.mode);
      gl.uniform2f(pr.u.uRes, this.w, this.h);
      return pr.u;
    }

    _quad(name, cx, cy, hx, hy, rot, set) {
      const gl = this.gl;
      // Skip quads that cannot touch the frame.
      const r = Math.hypot(hx, hy);
      if (cx + r < 0 || cy + r < 0 || cx - r > this.w || cy - r > this.h) return;
      const u = this._use(name);
      gl.uniform2f(u.uCenter, cx, cy);
      gl.uniform2f(u.uHalf, hx, hy);
      gl.uniform1f(u.uRot, rot);
      set(u, gl);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    _instances(name, vao, data, stride) {
      const gl = this.gl, n = data.length / stride;
      if (!n) return;
      this._use(name);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
    _rays(data) { this._instances('ray', this.rayVao, data, 20); }
    _sprites(data) { this._instances('sprite', this.sprVao, data, 16); }

    _glow(cx, cy, lobes, stretch, rot, gamma, col2) {
      const data = new Float32Array(16), cols = new Float32Array(12);
      let reach = 0;
      lobes.forEach((l, i) => {
        data.set([l.r, l.a, l.pow || 2, l.kind], i * 4);
        cols.set(l.c, i * 3);
        if (l.a > 0) reach = Math.max(reach, l.kind === 0 ? l.r * 4 : l.r);
      });
      if (!reach) return;
      const sx = stretch ? stretch[0] : 1, sy = stretch ? stretch[1] : 1;
      this._quad('glow', cx, cy, reach * sx, reach * sy, rot || 0, (u, gl) => {
        gl.uniform4fv(u.uLobe, data);
        gl.uniform3fv(u.uCol, cols);
        gl.uniform3fv(u.uCol2, col2 || [0, 0, 0]);
        gl.uniform2f(u.uStretch, sx, sy);
        gl.uniform1f(u.uGamma, gamma || 1);
      });
    }

    _layer(layer, p, g) {
      this._blend(p.blend);
      this._draw(layer.type, p, g, 0, 1);
      // The global control scales each element's glow, and above 100% adds a halo to everything.
      const glow = (p.glow / 100) * (g.glow / 100) + Math.max(0, g.glow / 100 - 1) * 0.6;
      // Glow is a second, much softer copy of the same element.
      if (glow > 0) this._draw(layer.type, p, g, 0.022 * Math.min(this.w, this.h), glow * 1.3);
    }

    _draw(type, p, g, extraBlur, gain) {
      const W = this.w, H = this.h, U = Math.min(W, H);
      const grot = g.rotation * RAD;
      const Lx = W * (0.5 + g.x / 100), Ly = H * (0.5 + g.y / 100);
      let vx = W / 2 - Lx, vy = H / 2 - Ly;
      // With the light dead centre there is no lens axis, so point it downwards.
      vy += U * 0.25 * Math.exp(-(vx * vx + vy * vy) / (U * U * 0.01));
      const axis = p.axis / 100;
      const ox = (p.x / 100) * W, oy = (p.y / 100) * H;
      const cg = Math.cos(grot), sg = Math.sin(grot);
      const cx = Lx + vx * axis + cg * ox - sg * oy;
      const cy = Ly + vy * axis + sg * ox + cg * oy;
      const S = (g.scale / 100) * (p.scale / 100);
      const rot = grot + p.rotation * RAD;
      const I = (p.opacity / 100) * (p.brightness / 100) * (p.intensity / 100) * p._gain * (g.brightness / 100) * (g.opacity / 100) * gain;
      if (I <= 0 || S <= 0) return;
      const tint = rgb(g.tint), ta = g.tintAmt / 100;
      const col = (hex) => mix3(rgb(hex), tint, ta);
      const C = col(p.color);
      const blur = (p.blur / 100) * 0.08 * U + extraBlur;
      const widen = (s) => Math.sqrt(s * s + blur * blur);
      const soft = (s) => Math.min(1, s / 100 + blur / (U * 0.04));
      const cr = Math.cos(rot), sr = Math.sin(rot);

      switch (type) {
        case 'core': {
          const expo = Math.pow(2, p.exposure);
          const temp = p.temperature / 100, sat = p.saturation / 100;
          const tone = (c) => {
            const t = [c[0] * (1 + temp * 0.35), c[1] * (1 + temp * 0.04), c[2] * (1 - temp * 0.35)];
            const l = 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
            return t.map((v) => Math.max(0, l + (v - l) * sat));
          };
          const k = I * expo * (p.lightIntensity / 100);
          const coreR = widen(p.coreSize * 0.01 * U * S);
          const glowR = widen(p.glowRadius * 0.01 * U * S);
          const sf = p.softness / 100;
          const gg = g.glow / 100;
          const hl = p.highlight / 100;
          this._glow(cx, cy, [
            { r: coreR, a: (p.coreBrightness / 100) * k * Math.sqrt((p.coreSize * 0.01 * U * S + 0.5) / (coreR + 0.5)), kind: 0, c: tone(col(p.coreColor)) },
            { r: coreR * 3.4, a: 0.62 * hl * k * gg, kind: 1, pow: 1.5, c: tone(mix3(col(p.coreColor), C, 0.45)) },
            { r: glowR, a: 0.55 * k * gg, kind: sf > 0.5 ? 1 : 2, pow: mix(2.2, 1.1, Math.max(0, sf - 0.5) * 2), c: tone(C) },
            { r: glowR * (1.8 + p.diffusion / 40), a: (p.bloomAmt / 100) * 0.2 * k * gg, kind: 1, pow: 1.2, c: tone(mix3(C, [C[0], C[1] * 0.55, C[2] * 0.3], p.diffusion / 100)) },
          ], null, 0, p.contrast / 100);
          break;
        }
        case 'radial': {
          const r = widen(p.radius * 0.01 * U * S);
          this._glow(cx, cy, [{ r, a: I * (g.glow / 100), kind: 3, pow: p.falloff, c: C }], [p.stretchX / 100, p.stretchY / 100], rot, 1, col(p.color2));
          break;
        }
        case 'bloom': {
          const r = widen(p.radius * 0.01 * U * S);
          this._glow(cx, cy, [
            { r: r * 0.45, a: (p.tight / 100) * I * (g.glow / 100), kind: 2, c: mix3(C, [1, 1, 1], 0.25) },
            { r: r * 1.6, a: (p.wide / 100) * I * 0.6 * (g.glow / 100), kind: 1, pow: 1.3, c: C },
          ], [p.stretchX / 100, 1], rot);
          break;
        }
        case 'rays': {
          const rand = rng(p.seed);
          const n = Math.round(p.count), fold = Math.round(p.symmetry);
          const len = p.length * 0.01 * U * S;
          const wBase = p.thickness * 0.01 * U * S;
          const width = widen(wBase);
          const k = I * (p.rayBrightness / 100) * (wBase + 0.5) / (width + 0.5);
          const spread = p.spread * RAD, base = rot + p.rayRotation * RAD;
          const rn = p.randomness / 100;
          const per = fold > 1 ? Math.max(1, Math.round(n / fold)) : n;
          const set = [];
          for (let i = 0; i < per; i++) {
            const step = fold > 1 ? (Math.PI * 2) / fold / per : spread / n;
            set.push({
              a: (i + 0.5) * step + (rand() - 0.5) * step * 3 * rn,
              l: 1 - rn * Math.pow(rand(), 0.6) * 0.85 + rn * (rand() > 0.93 ? 0.6 : 0),
              w: 1 + rn * (rand() - 0.5) * 1.4,
              b: 1 - rn * rand() * 0.8 + rn * (rand() > 0.9 ? 0.8 : 0),
            });
          }
          const c2 = col(p.color2), data = [];
          const folds = fold > 1 ? fold : 1;
          const offset = fold > 1 || p.spread >= 360 ? 0 : -spread / 2;
          for (let f = 0; f < folds; f++) for (const s of set) {
            const r0 = p.innerRadius * 0.01 * U * S;
            data.push(cx, cy, base + offset + s.a + (f * Math.PI * 2) / folds, width * s.w,
              r0, r0 + len * s.l, 0, 0, C[0], C[1], C[2], k * s.b, c2[0], c2[1], c2[2], 0,
              p.sharpness / 100, soft(p.softness), p.inner / 100, p.outer / 100);
          }
          this._rays(data);
          break;
        }
        case 'spikes': {
          const n = Math.round(p.count);
          const wBase = p.thickness * 0.01 * U * S, width = widen(wBase);
          const k = I * (wBase + 0.5) / (width + 0.5);
          const c2 = col(p.color2), data = [];
          for (let i = 0; i < n; i++) {
            const l = p.length * 0.01 * U * S * (i % 2 ? 1 - p.alternate / 100 : 1);
            data.push(cx, cy, rot + (i / n) * Math.PI * 2, width, 0, l, 0, 0, C[0], C[1], C[2], k,
              c2[0], c2[1], c2[2], 0, p.sharpness / 100, soft(p.softness), 1, 0.55);
          }
          this._rays(data);
          break;
        }
        case 'streak': {
          const rand = rng(p.seed);
          const n = Math.round(p.count);
          const tBase = Math.max(0.35, p.thickness * 0.01 * U * S), th = widen(tBase);
          const amp = I * Math.sqrt(tBase / th);
          const half = W * (p.length / 100) * S * (g.streakLength / 100);
          if (half < 1) break;
          const c2 = col(p.color2), c3 = col(p.color3);
          for (let i = 0; i < n; i++) {
            const m = i - (n - 1) / 2;
            const a = rot + m * p.fan * RAD;
            const len = n > 1 ? half * (1 - (p.vary / 100) * rand() * 0.8) : half;
            const bright = n > 1 ? 1 - (p.vary / 100) * rand() * 0.6 : 1;
            const lenL = len * (1 - p.asym / 100), lenR = len * (1 + p.asym / 100);
            const px = cx - Math.sin(rot) * m * p.spacing * 0.01 * U * S;
            const py = cy + Math.cos(rot) * m * p.spacing * 0.01 * U * S;
            const shift = (lenR - lenL) / 2;
            const soft01 = p.softness / 100;
            const hy = th * (3.5 + soft01 * 40) + 2;
            this._quad('streak', px + Math.cos(a) * shift, py + Math.sin(a) * shift, (lenL + lenR) / 2, hy, a, (u, gl) => {
              gl.uniform1f(u.uShift, shift);
              gl.uniform1f(u.uLenL, lenL);
              gl.uniform1f(u.uLenR, lenR);
              gl.uniform1f(u.uThick, th);
              gl.uniform1f(u.uSoft, soft01);
              gl.uniform1f(u.uTaper, p.taper);
              gl.uniform1f(u.uCore, p.core / 100);
              gl.uniform1f(u.uCenterB, p.center / 100);
              gl.uniform1f(u.uLeft, p.left / 100);
              gl.uniform1f(u.uRight, p.right / 100);
              gl.uniform1f(u.uGain, amp * bright);
              gl.uniform1f(u.uRainbow, p.rainbow / 100);
              gl.uniform1f(u.uRainPos, p.rainbowPos / 100);
              gl.uniform1f(u.uRainWidth, p.rainbowWidth / 100);
              gl.uniform1f(u.uChroma, p.chroma / 100);
              gl.uniform1f(u.uGrad, p.useGradient ? 1 : 0);
              gl.uniform3fv(u.uC1, C);
              gl.uniform3fv(u.uC2, c2);
              gl.uniform3fv(u.uC3, c3);
            });
          }
          break;
        }
        case 'secondary': {
          const rand = rng(p.seed);
          const n = Math.round(p.count);
          const wBase = p.thickness * 0.01 * U * S, width = widen(wBase);
          const k = I * (wBase + 0.5) / (width + 0.5);
          const data = [];
          for (let i = 0; i < n; i++) {
            const dx = (rand() - 0.5) * 2 * (p.spreadX / 100) * (W / 2) * S;
            const dy = (rand() - 0.5) * 2 * (p.spreadY / 100) * U * S;
            const len = (p.length / 100) * (W / 2) * S * (1 - (p.randomness / 100) * rand() * 0.85) * (g.streakLength / 100);
            const b = 1 - rand() * 0.65;
            data.push(cx + cr * dx - sr * dy, cy + sr * dx + cr * dy, rot, width * (0.6 + rand() * 0.8),
              -len, len, 1, 0, C[0], C[1], C[2], k * b, C[0], C[1], C[2], 0, 0, soft(30), 1, 1);
          }
          this._rays(data);
          break;
        }
        case 'chromatic': {
          const n = Math.round(p.count), data = [];
          const unit = (W / 2) * S;
          const len = (p.length / 100) * unit, gap = (p.gap / 100) * unit;
          const wBase = p.thickness * 0.01 * U * S, width = widen(wBase);
          const mirror = Math.round(p.sides);
          for (const side of mirror === 0 ? [1] : mirror === 1 ? [-1] : [1, -1]) {
            for (let i = 0; i < n; i++) {
              const r0 = (p.distance / 100) * unit + i * (len + gap);
              const k = I * (1 - (i / (n + 1)) * 0.6) * (wBase + 0.5) / (width + 0.5);
              data.push(cx, cy, rot + (side < 0 ? Math.PI : 0), width, r0, r0 + len, 2, side * p.hueSpan,
                C[0], C[1], C[2], k, 0, 0, 0, p.hueShift + (side < 0 ? p.hueSpan : 0) + i * 25, 0, soft(40), 1, 1);
            }
          }
          this._rays(data);
          break;
        }
        case 'ghosts':
        case 'hexes': {
          const rand = rng(p.seed);
          const n = Math.round(p.count), hex = type === 'hexes';
          const dl = Math.hypot(vx, vy) || 1, nx = -vy / dl, ny = vx / dl;
          const data = [];
          for (let i = 0; i < n; i++) {
            const f = n > 1 ? i / (n - 1) - 0.5 : 0;
            const along = f * (p.spread / 100) + (n > 1 ? (rand() - 0.5) * (p.spread / 100) / n : 0);
            const jit = (rand() - 0.5) * ((hex ? 0 : p.jitter) / 100) * U * 0.5;
            const size = widen(p.size * 0.01 * U * S * (1 - (p.sizeVar / 100) * (rand() * 0.9 - 0.25)));
            const c = hueShiftColor(C, (rand() - 0.5) * (p.hueVar / 100));
            const k = I * (0.45 + rand() * 0.55);
            const sides = hex ? 6 : Math.round(p.sides);
            const srot = hex ? rot + p.tilt * RAD : rot;
            const stretch = hex ? 1 : p.stretch / 100;
            data.push(cx + vx * along + nx * jit, cy + vy * along + ny * jit, size * stretch, size,
              srot, 0, sides, soft(p.softness), c[0], c[1], c[2], k, p.rim / 100, p.fill / 100, 0, hex ? 0.25 : 0.2);
          }
          this._sprites(data);
          break;
        }
        case 'polygons': {
          const size = widen(p.size * 0.01 * U * S);
          this._sprites([cx, cy, size * (p.stretch / 100), size, rot, 0, Math.round(p.sides), soft(p.softness),
            C[0], C[1], C[2], I, p.rim / 100, p.fill / 100, p.roundness / 100, p.fringe / 100]);
          break;
        }
        case 'orbs': {
          const rand = rng(p.seed);
          const n = Math.round(p.count), data = [];
          for (let i = 0; i < n; i++) {
            const dx = (rand() - 0.5) * (p.areaX / 100) * W * S;
            const dy = (rand() - 0.5) * (p.areaY / 100) * H * S;
            const size = widen(p.size * 0.01 * U * S * Math.max(0.12, 1 - (p.sizeVar / 100) * (rand() * 1.1 - 0.3)));
            const c = hueShiftColor(C, (rand() - 0.5) * (p.hueVar / 100));
            data.push(cx + cr * dx - sr * dy, cy + sr * dx + cr * dy, size, size, 0, 0, 0, soft(p.softness),
              c[0], c[1], c[2], I * (0.25 + rand() * 0.75), p.rim / 100, 0.9, 0, 0);
          }
          this._sprites(data);
          break;
        }
        case 'artifacts': {
          const rand = rng(p.seed);
          const n = Math.round(p.count), data = [];
          const unit = (W / 2) * S;
          for (let i = 0; i < n; i++) {
            const side = rand() > 0.5 ? 1 : -1;
            const dx = side * ((p.avoid / 100) + rand() * Math.max(0, p.spread - p.avoid) / 100) * unit;
            const dy = (rand() - 0.5) * 2 * (p.scatter / 100) * U * S;
            const size = p.size * 0.01 * U * S * (0.35 + rand() * 0.9);
            const hx = widen(size * (p.stretch / 100)), hy = widen(size * 0.5);
            data.push(cx + cr * dx - sr * dy, cy + sr * dx + cr * dy, hx, hy, rot, 1, 0, soft(p.softness),
              C[0], C[1], C[2], I * (0.3 + rand() * 0.7) * Math.sqrt((size * 0.5 + 0.5) / (hy + 0.5)), 0, 0, 0, 0);
          }
          this._sprites(data);
          break;
        }
        case 'rings':
        case 'halos': {
          const n = type === 'halos' ? Math.round(p.count) : 1;
          const ring = g.ringSize / 100;
          for (let i = 0; i < n; i++) {
            const R = (type === 'halos' ? p.radius + i * p.spacing : p.radius) * 0.01 * U * S * ring;
            if (R < 0.5) continue;
            const tBase = Math.max(0.6, p.thickness * 0.01 * U * S * ring), th = widen(tBase);
            const ex = (type === 'halos' ? 100 : p.ellipseX) / 100, ey = p.ellipseY / 100;
            const fade = type === 'halos' ? 1 - (p.decay / 100) * (n > 1 ? i / (n - 1) : 0) : 1;
            const hx = type === 'halos' ? (p.offsetX / 100) * U * S * i : 0;
            const hy = type === 'halos' ? (p.offsetY / 100) * U * S * i : 0;
            const c1 = type === 'halos' ? mix3(C, col(p.color2), n > 1 ? i / (n - 1) : 0) : C;
            const pad = th + 3;
            this._quad('ring', cx + cr * hx - sr * hy, cy + sr * hx + cr * hy, (R + pad) * ex, (R + pad) * ey, rot, (u, gl) => {
              gl.uniform1f(u.uR, R + (th - tBase) / 2);
              gl.uniform1f(u.uTh, Math.min(th, R + th));
              gl.uniform1f(u.uSoft, soft(p.softness));
              gl.uniform2f(u.uEll, ex, ey);
              gl.uniform1f(u.uArc, type === 'halos' || p.arc >= 360 ? 7 : p.arc * RAD);
              gl.uniform1f(u.uFeather, type === 'halos' ? 0 : p.feather / 100);
              gl.uniform1f(u.uArcRot, type === 'halos' ? 0 : p.arcRotation * RAD);
              gl.uniform1f(u.uGradAmt, type === 'halos' ? 0 : p.gradient / 100);
              gl.uniform1f(u.uRainbow, type === 'halos' ? 0 : p.rainbow / 100);
              gl.uniform1f(u.uInside, (type === 'halos' ? p.fill : p.inside) / 100);
              gl.uniform1f(u.uAmp, I * fade * Math.sqrt(tBase / th));
              gl.uniform3fv(u.uC1, c1);
              gl.uniform3fv(u.uC2, col(p.color2));
            });
          }
          break;
        }
        case 'scatter': {
          const R = widen(p.radius * 0.01 * U * S);
          const sx = p.stretchX / 100;
          this._quad('haze', cx, cy, R * sx, R, rot, (u, gl) => {
            gl.uniform1f(u.uR, R);
            gl.uniform1f(u.uStretchX, sx);
            gl.uniform1f(u.uNoise, Math.max(0, p.noise / 100 - blur / (U * 0.1)));
            gl.uniform1f(u.uNoiseScale, p.noiseScale * 0.01 * U * S);
            gl.uniform1f(u.uTime, p._time * (p.evolve / 100) * 2);
            gl.uniform1f(u.uSeed, p.seed);
            gl.uniform1f(u.uAmp, I * (p.density / 100));
            gl.uniform3fv(u.uC1, C);
          });
          break;
        }
        case 'custom': this._custom(p, { cx, cy, S, U, rot, I, C, blur, widen, soft }); break;
      }
    }

    _custom(p, c) {
      const { S, U, I, C, widen, soft } = c;
      const reps = Math.round(p.repeat);
      const sprites = [];
      for (let i = 0; i < reps; i++) {
        const d = i * p.repeatStep * 0.01 * U * S;
        const x = c.cx + Math.cos(c.rot) * d, y = c.cy + Math.sin(c.rot) * d;
        const size = widen(p.size * 0.01 * U * S * Math.max(0.02, 1 + (i * p.repeatScale) / 100));
        const rot = c.rot + i * p.repeatRot * RAD;
        const st = p.stretch / 100, pts = Math.round(p.points);
        const push = (shape, n, hx, hy, sf, rim, fill, r = rot) =>
          sprites.push(x, y, hx, hy, r, shape, n, sf, C[0], C[1], C[2], I, rim, fill, 0, 0);
        if (p.shape === 'disc') push(0, 0, size * st, size, soft(p.softness), 0.15, 1);
        else if (p.shape === 'polygon') push(0, Math.max(3, pts), size * st, size, soft(p.softness), 0.6, 0.6);
        else if (p.shape === 'star') push(2, pts, size * st, size, soft(p.softness), 0, 0);
        else if (p.shape === 'cross') push(2, 4, size * st, size, soft(p.softness), 0, 0);
        else if (p.shape === 'line') push(1, 0, widen(size * st), widen(size * 0.04), soft(p.softness), 0, 0);
        else if (p.shape === 'ring') {
          const th = widen(size * (0.03 + (p.softness / 100) * 0.2));
          this._quad('ring', x, y, (size + th) * st, size + th, rot, (u, gl) => {
            gl.uniform1f(u.uR, size); gl.uniform1f(u.uTh, th); gl.uniform1f(u.uSoft, p.softness / 100);
            gl.uniform2f(u.uEll, st, 1); gl.uniform1f(u.uArc, 7); gl.uniform1f(u.uFeather, 0);
            gl.uniform1f(u.uArcRot, 0); gl.uniform1f(u.uGradAmt, 0); gl.uniform1f(u.uRainbow, 0);
            gl.uniform1f(u.uInside, 0); gl.uniform1f(u.uAmp, I); gl.uniform3fv(u.uC1, C); gl.uniform3fv(u.uC2, C);
          });
        } else if (p.shape === 'image' && p.image) {
          const e = this._image(p.image);
          if (!e.tex) continue;
          const aspect = e.w / e.h, k = c.blur > 0 ? Math.log2(1 + c.blur / 2) : 0;
          this._quad('image', x, y, size * aspect * st, size, rot, (u, gl) => {
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, e.tex);
            gl.uniform1i(u.uTex, 0);
            gl.uniform3fv(u.uC1, C);
            gl.uniform1f(u.uAmp, I);
            gl.uniform1f(u.uBias, k);
          });
        }
      }
      this._sprites(sprites);
    }
  }

  FF.Engine = Engine;
  FF.rgb = rgb;
  FF.rng = rng;
  FF.hueShiftColor = hueShiftColor;
})();
