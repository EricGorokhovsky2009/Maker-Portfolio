/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — PARTICLE ENGINE
   Raw WebGL, no libraries. One draw call. Every particle carries five
   precomputed target positions (galaxy, torus knot, vortex tunnel, brick
   lattice, ring); the vertex shader blends between them as you scroll and
   bends the field away from the cursor. app.js feeds morph/mouse/color.
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const canvas = document.getElementById('gl');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canvas || reduced) { document.documentElement.classList.add('no-gl'); return; }

  const gl = canvas.getContext('webgl', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; }

  const isMobile = matchMedia('(max-width: 880px)').matches;
  const N = isMobile ? 6500 : 15000;

  /* ── shape generators — each returns Float32Array(N*3) ─────────────── */
  const rnd = (() => {            // deterministic, so reloads look identical
    let s = 1234567;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TAU = Math.PI * 2;

  const galaxy = () => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const arm = i % 3, r = Math.pow(rnd(), 0.6) * 1.65;
      const th = arm * (TAU / 3) + r * 2.6 + (rnd() - 0.5) * (0.7 - r * 0.25);
      a[i * 3] = Math.cos(th) * r;
      a[i * 3 + 1] = (rnd() - 0.5) * 0.22 * (1.7 - r);
      a[i * 3 + 2] = Math.sin(th) * r * 0.62;
    }
    return a;
  };
  const knot = () => {
    const a = new Float32Array(N * 3), p = 2, q = 3;
    for (let i = 0; i < N; i++) {
      const t = rnd() * TAU;
      const r = 0.62 + 0.26 * Math.cos(q * t);
      const cx = r * Math.cos(p * t), cy = r * Math.sin(p * t), cz = -0.26 * Math.sin(q * t);
      const j = 0.085 * rnd(), ja = rnd() * TAU, jb = rnd() * TAU;
      a[i * 3] = (cx + j * Math.cos(ja) * Math.sin(jb)) * 1.15;
      a[i * 3 + 1] = (cy + j * Math.sin(ja) * Math.sin(jb)) * 1.15;
      a[i * 3 + 2] = (cz + j * Math.cos(jb)) * 1.15;
    }
    return a;
  };
  const vortex = () => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const t = rnd();                                   // 0 far → 1 near
      const z = -2.4 + t * 3.2;
      const r = 1.55 - t * 1.0 + (rnd() - 0.5) * 0.14;
      const th = rnd() * TAU + t * 4.2;
      a[i * 3] = Math.cos(th) * r;
      a[i * 3 + 1] = Math.sin(th) * r * 0.72;
      a[i * 3 + 2] = z;
    }
    return a;
  };
  const lattice = () => {
    const a = new Float32Array(N * 3);
    const X = 16, Y = 9, Z = 5, cell = N / (X * Y * Z);
    for (let i = 0; i < N; i++) {
      const c = Math.floor(i / cell);
      const x = c % X, y = Math.floor(c / X) % Y, z = Math.floor(c / (X * Y)) % Z;
      a[i * 3] = (x / (X - 1) - 0.5) * 2.6 + (rnd() - 0.5) * 0.05;
      a[i * 3 + 1] = (y / (Y - 1) - 0.5) * 1.5 + (rnd() - 0.5) * 0.05;
      a[i * 3 + 2] = (z / (Z - 1) - 0.5) * 0.9 + (rnd() - 0.5) * 0.05;
    }
    return a;
  };
  const ring = () => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.82) {
        const t = rnd() * TAU, j = rnd() * TAU, m = 0.05 + rnd() * 0.05;
        a[i * 3] = Math.cos(t) * (1.32 + Math.cos(j) * m);
        a[i * 3 + 1] = Math.sin(t) * (1.32 + Math.cos(j) * m) * 0.42;
        a[i * 3 + 2] = Math.sin(j) * m * 2.0;
      } else {                                            // sparse halo
        const r = 1.6 + rnd() * 1.3, t = rnd() * TAU, ph = Math.acos(2 * rnd() - 1);
        a[i * 3] = r * Math.sin(ph) * Math.cos(t);
        a[i * 3 + 1] = r * Math.sin(ph) * Math.sin(t) * 0.6;
        a[i * 3 + 2] = r * Math.cos(ph) * 0.5;
      }
    }
    return a;
  };

  /* ── shaders ────────────────────────────────────────────────────────── */
  const VS = `
  attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2;
  attribute vec3 aP3; attribute vec3 aP4; attribute vec4 aSeed;
  uniform float uMorph;   /* 0..4 continuous */
  uniform float uTime;
  uniform float uBoot;    /* 0 scattered → 1 assembled */
  uniform vec2  uMouse;   /* view-plane coords */
  uniform mat4  uProj;
  uniform float uDpr;
  varying float vMix;
  varying float vAlpha;

  vec3 shape(float i) {
    if (i < 0.5) return aP0;
    if (i < 1.5) return aP1;
    if (i < 2.5) return aP2;
    if (i < 3.5) return aP3;
    return aP4;
  }
  void main() {
    float i = floor(uMorph);
    float f = uMorph - i;
    f = f * f * (3.0 - 2.0 * f);
    vec3 p = mix(shape(i), shape(min(i + 1.0, 4.0)), f);

    /* boot-in: particles fly in from an exploded shell */
    vec3 burst = normalize(p + aSeed.xyz - 0.5) * (3.5 + aSeed.w * 3.0);
    p = mix(burst, p, uBoot);

    /* idle organic drift */
    p.x += 0.035 * sin(uTime * 0.7 + aSeed.x * 40.0);
    p.y += 0.035 * cos(uTime * 0.6 + aSeed.y * 40.0);
    p.z += 0.035 * sin(uTime * 0.8 + aSeed.z * 40.0);

    /* slow rotation, plus extra turn as morph advances */
    float ang = uTime * 0.1 + uMorph * 1.45;
    float c = cos(ang), s = sin(ang);
    p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    float tilt = 0.28;
    float ct = cos(tilt), st = sin(tilt);
    p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);

    /* camera */
    vec3 mv = p + vec3(0.0, 0.0, -3.1);

    /* cursor repulsion on the view plane */
    vec2 d = mv.xy - uMouse;
    float dist = length(d);
    mv.xy += (d / max(dist, 0.0001)) * exp(-dist * dist * 5.0) * 0.34;

    gl_Position = uProj * vec4(mv, 1.0);
    float size = mix(1.6, 3.6, aSeed.w) * uDpr * (3.2 / -mv.z);
    gl_PointSize = clamp(size, 1.0, 7.0);
    vMix = aSeed.x;
    vAlpha = mix(0.4, 1.0, aSeed.w) * smoothstep(-6.0, -1.4, mv.z) * (0.35 + 0.65 * uBoot);
  }`;

  const FS = `
  precision mediump float;
  uniform vec3 uColA; uniform vec3 uColB;
  varying float vMix; varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.12, d) * vAlpha;
    if (a < 0.004) discard;
    vec3 col = mix(uColA, uColB, vMix);
    col += (1.0 - smoothstep(0.0, 0.22, d)) * 0.35;  /* hot core */
    gl_FragColor = vec4(col, a);
  }`;

  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.error('EG/gl shader:', gl.getShaderInfoLog(sh));
      return null;
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const fs = compile(gl.FRAGMENT_SHADER, FS);
  if (!vs || !fs) { document.documentElement.classList.add('no-gl'); return; }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.error('EG/gl link:', gl.getProgramInfoLog(prog));
    document.documentElement.classList.add('no-gl');
    return;
  }
  gl.useProgram(prog);

  /* ── buffers ────────────────────────────────────────────────────────── */
  const bindAttr = (name, data, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bindAttr('aP0', galaxy(), 3);
  bindAttr('aP1', knot(), 3);
  bindAttr('aP2', vortex(), 3);
  bindAttr('aP3', lattice(), 3);
  bindAttr('aP4', ring(), 3);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = rnd();
  bindAttr('aSeed', seed, 4);

  const U = {};
  ['uMorph', 'uTime', 'uBoot', 'uMouse', 'uProj', 'uDpr', 'uColA', 'uColB']
    .forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  gl.clearColor(0, 0, 0, 0);

  /* ── projection + resize ────────────────────────────────────────────── */
  const FOV = 50 * Math.PI / 180, NEAR = 0.1, FAR = 20;
  let dpr = 1, halfH = Math.tan(FOV / 2) * 3.1, aspect = 1;
  const proj = new Float32Array(16);
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
    aspect = w / h;
    const f = 1 / Math.tan(FOV / 2);
    proj.set([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (FAR + NEAR) / (NEAR - FAR), -1,
      0, 0, (2 * FAR * NEAR) / (NEAR - FAR), 0,
    ]);
    gl.uniformMatrix4fv(U.uProj, false, proj);
    gl.uniform1f(U.uDpr, dpr);
  };
  resize();
  window.addEventListener('resize', resize);

  /* ── state fed by app.js ────────────────────────────────────────────── */
  const state = {
    morph: 0, morphTarget: 0,
    boot: 0, bootTarget: 0,
    mouse: [0, -10], mouseTarget: [0, -10],
    colA: [0.384, 0.851, 1.0], colB: [0.384, 0.851, 1.0],
    colATarget: [0.384, 0.851, 1.0], colBTarget: [0.384, 0.851, 1.0],
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  window.EGGL = {
    boot() { state.bootTarget = 1; },
    setMorph(m) { state.morphTarget = Math.max(0, Math.min(4, m)); },
    setMouse(nx, ny) {   /* nx, ny in -1..1 (y up) */
      state.mouseTarget[0] = nx * halfH * aspect;
      state.mouseTarget[1] = ny * halfH;
    },
    setColors(a, b) { state.colATarget = hex(a); state.colBTarget = hex(b); },
  };

  /* ── render loop ────────────────────────────────────────────────────── */
  const lerp = (a, b, t) => a + (b - a) * t;
  let raf = 0;
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    const time = t * 0.001;
    state.morph = lerp(state.morph, state.morphTarget, 0.06);
    state.boot = lerp(state.boot, state.bootTarget, 0.025);
    state.mouse[0] = lerp(state.mouse[0], state.mouseTarget[0], 0.08);
    state.mouse[1] = lerp(state.mouse[1], state.mouseTarget[1], 0.08);
    for (let i = 0; i < 3; i++) {
      state.colA[i] = lerp(state.colA[i], state.colATarget[i], 0.04);
      state.colB[i] = lerp(state.colB[i], state.colBTarget[i], 0.04);
    }
    gl.uniform1f(U.uMorph, state.morph);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uBoot, state.boot);
    gl.uniform2f(U.uMouse, state.mouse[0], state.mouse[1]);
    gl.uniform3fv(U.uColA, state.colA);
    gl.uniform3fv(U.uColB, state.colB);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS, 0, N);
  };
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else raf = requestAnimationFrame(frame);
  });
})();
