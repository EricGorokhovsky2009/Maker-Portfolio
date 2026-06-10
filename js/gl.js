/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — PARTICLE ENGINE
   Raw WebGL, no libraries. One draw call. Every particle carries nine
   precomputed target positions: five section shapes driven by scroll
   (galaxy, torus knot, vortex tunnel, brick lattice, ring) and four
   project shapes driven by hover (airfoil, penny-hockey board, Lego
   brick, EG monogram). The vertex shader blends between them and bends
   the field away from the cursor. app.js feeds morph/override/color.
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const canvas = document.getElementById('gl');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canvas || reduced) { document.documentElement.classList.add('no-gl'); return; }

  const gl = canvas.getContext('webgl', { antialias: false, alpha: true, powerPreference: 'high-performance' });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; }

  const isMobile = matchMedia('(max-width: 880px)').matches;
  const N = isMobile ? 4500 : 9000;

  /* ── shape generators — each returns Float32Array(N*3) ─────────────── */
  const rnd = (() => {            // deterministic, so reloads look identical
    let s = 1234567;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TAU = Math.PI * 2;

  /* 0 · spiral galaxy — HOME */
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
  /* 1 · torus knot — PROFILE */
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
  /* 2 · vortex tunnel — SCHOOL PROJECTS */
  const vortex = () => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const t = rnd();
      const z = -2.4 + t * 3.2;
      const r = 1.55 - t * 1.0 + (rnd() - 0.5) * 0.14;
      const th = rnd() * TAU + t * 4.2;
      a[i * 3] = Math.cos(th) * r;
      a[i * 3 + 1] = Math.sin(th) * r * 0.72;
      a[i * 3 + 2] = z;
    }
    return a;
  };
  /* 3 · brick lattice — PERSONAL */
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
  /* 4 · ring + halo — CONTACT */
  const ring = () => {
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.82) {
        const t = rnd() * TAU, j = rnd() * TAU, m = 0.05 + rnd() * 0.05;
        a[i * 3] = Math.cos(t) * (1.32 + Math.cos(j) * m);
        a[i * 3 + 1] = Math.sin(t) * (1.32 + Math.cos(j) * m) * 0.42;
        a[i * 3 + 2] = Math.sin(j) * m * 2.0;
      } else {
        const r = 1.6 + rnd() * 1.3, t = rnd() * TAU, ph = Math.acos(2 * rnd() - 1);
        a[i * 3] = r * Math.sin(ph) * Math.cos(t);
        a[i * 3 + 1] = r * Math.sin(ph) * Math.sin(t) * 0.6;
        a[i * 3 + 2] = r * Math.cos(ph) * 0.5;
      }
    }
    return a;
  };
  /* 5 · airfoil in a wind stream — WIND TUNNEL */
  const airfoil = () => {
    const a = new Float32Array(N * 3);
    const naca = (t) =>      // NACA 0012 half-thickness, scaled for presence
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 5 * 0.12 * 2.3;
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.6) {                       // the wing, extruded in z
        const t = rnd();
        const side = rnd() < 0.5 ? 1 : -1;
        a[i * 3] = -1.15 + t * 2.3;
        a[i * 3 + 1] = side * naca(t) + (rnd() - 0.5) * 0.02;
        a[i * 3 + 2] = (rnd() - 0.5) * 1.1;
      } else {                                 // streamlines bending around it
        const lane = [-0.72, -0.42, 0.42, 0.72, 1.0, -1.0][(rnd() * 6) | 0];
        const x = -1.7 + rnd() * 3.4;
        const bulge = Math.exp(-x * x * 1.1) * 0.28 * Math.sign(lane);
        a[i * 3] = x;
        a[i * 3 + 1] = lane + bulge + (rnd() - 0.5) * 0.03;
        a[i * 3 + 2] = (rnd() - 0.5) * 1.1;
      }
    }
    return a;
  };
  /* 6 · penny hockey board — PENNY HOCKEY */
  const pennyBoard = () => {
    const a = new Float32Array(N * 3);
    const W = 1.3, H = 0.8;                     // half extents of the board
    for (let i = 0; i < N; i++) {
      const r = rnd();
      let x, y, z;
      if (r < 0.52) {                           // perimeter walls with height
        const t = rnd() * 2 * (W + H) * 2;
        const peri = 2 * (W + H);
        const s = t % peri;
        if (s < 2 * W) { x = -W + s; y = rnd() < 0.5 ? -H : H; }
        else { x = rnd() < 0.5 ? -W : W; y = -H + (s - 2 * W) % (2 * H); }
        z = rnd() * 0.22;
      } else if (r < 0.62) {                    // center line
        x = (rnd() - 0.5) * 0.02; y = -H + rnd() * 2 * H; z = 0.02;
      } else if (r < 0.8) {                     // the penny itself
        const th = rnd() * TAU, rr = 0.26 * Math.sqrt(rnd());
        x = 0.5 + Math.cos(th) * rr; y = 0.16 + Math.sin(th) * rr; z = 0.07;
      } else {                                  // corner goal arcs
        const cx = rnd() < 0.5 ? -W : W, cy = rnd() < 0.5 ? -H : H;
        const th = rnd() * (TAU / 4) + (cx > 0 ? (cy > 0 ? Math.PI : Math.PI / 2) : (cy > 0 ? -Math.PI / 2 : 0));
        x = cx + Math.cos(th) * 0.3; y = cy + Math.sin(th) * 0.3; z = 0.02;
      }
      a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z;
    }
    return a;
  };
  /* 7 · 2×4 Lego brick — LEGO FIELD */
  const legoBrick = () => {
    const a = new Float32Array(N * 3);
    const L = 1.1, Hh = 0.36, Wd = 0.55;        // half-length, half-height, half-width
    const studX = [-0.825, -0.275, 0.275, 0.825], studZ = [-0.275, 0.275];
    for (let i = 0; i < N; i++) {
      if (rnd() < 0.58) {                       // brick body faces
        const f = (rnd() * 6) | 0;
        const u = rnd() * 2 - 1, v = rnd() * 2 - 1;
        if (f === 0) { a[i * 3] = u * L; a[i * 3 + 1] = Hh; a[i * 3 + 2] = v * Wd; }
        else if (f === 1) { a[i * 3] = u * L; a[i * 3 + 1] = -Hh; a[i * 3 + 2] = v * Wd; }
        else if (f === 2) { a[i * 3] = u * L; a[i * 3 + 1] = v * Hh; a[i * 3 + 2] = Wd; }
        else if (f === 3) { a[i * 3] = u * L; a[i * 3 + 1] = v * Hh; a[i * 3 + 2] = -Wd; }
        else if (f === 4) { a[i * 3] = L; a[i * 3 + 1] = u * Hh; a[i * 3 + 2] = v * Wd; }
        else { a[i * 3] = -L; a[i * 3 + 1] = u * Hh; a[i * 3 + 2] = v * Wd; }
      } else {                                  // the eight studs
        const sx = studX[(rnd() * 4) | 0], sz = studZ[(rnd() * 2) | 0];
        const th = rnd() * TAU;
        if (rnd() < 0.6) {                      // stud side wall
          a[i * 3] = sx + Math.cos(th) * 0.17;
          a[i * 3 + 1] = Hh + rnd() * 0.17;
          a[i * 3 + 2] = sz + Math.sin(th) * 0.17;
        } else {                                // stud top
          const rr = 0.17 * Math.sqrt(rnd());
          a[i * 3] = sx + Math.cos(th) * rr;
          a[i * 3 + 1] = Hh + 0.17;
          a[i * 3 + 2] = sz + Math.sin(th) * rr;
        }
      }
    }
    return a;
  };
  /* 8 · EG monogram, sampled from a 2D canvas — THIS WEBSITE */
  const egMono = () => {
    const pts = [];
    try {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 160;
      const x2 = c.getContext('2d', { willReadFrequently: true });
      x2.fillStyle = '#fff';
      x2.font = '900 124px "Arial Black", Arial, sans-serif';
      x2.textAlign = 'center'; x2.textBaseline = 'middle';
      x2.fillText('EG', 160, 86);
      const d = x2.getImageData(0, 0, 320, 160).data;
      for (let py = 0; py < 160; py += 2) {
        for (let px = 0; px < 320; px += 2) {
          if (d[(py * 320 + px) * 4 + 3] > 120) {
            pts.push([(px / 320 - 0.5) * 3.1, -(py / 160 - 0.5) * 1.55]);
          }
        }
      }
    } catch (e) { /* canvas blocked → fall through */ }
    if (!pts.length) return knot();
    const a = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const p = pts[(rnd() * pts.length) | 0];
      a[i * 3] = p[0] + (rnd() - 0.5) * 0.03;
      a[i * 3 + 1] = p[1] + (rnd() - 0.5) * 0.03;
      a[i * 3 + 2] = (rnd() - 0.5) * 0.18;
    }
    return a;
  };

  /* ── shaders ────────────────────────────────────────────────────────── */
  const VS = `
  attribute vec3 aP0; attribute vec3 aP1; attribute vec3 aP2;
  attribute vec3 aP3; attribute vec3 aP4; attribute vec3 aP5;
  attribute vec3 aP6; attribute vec3 aP7; attribute vec3 aP8;
  attribute vec4 aSeed;
  uniform float uMorph;   /* 0..4 continuous, scroll-driven */
  uniform float uOver;    /* project shape index, blended in directly */
  uniform float uOverMix; /* 0 = scroll shape, 1 = project shape */
  uniform float uTime;
  uniform float uSpin;    /* rotation freezes for readable project shapes */
  uniform float uBoot;
  uniform float uDim;     /* field recedes behind text-heavy sections */
  uniform float uShiftX;  /* composition: object sits beside the copy */
  uniform vec2  uMouse;
  uniform mat4  uProj;
  uniform float uDpr;
  varying float vMix;
  varying float vAlpha;
  varying float vGlow;

  vec3 shape(float i) {
    if (i < 0.5) return aP0;
    if (i < 1.5) return aP1;
    if (i < 2.5) return aP2;
    if (i < 3.5) return aP3;
    if (i < 4.5) return aP4;
    if (i < 5.5) return aP5;
    if (i < 6.5) return aP6;
    if (i < 7.5) return aP7;
    return aP8;
  }
  void main() {
    float i = floor(uMorph);
    float f = uMorph - i;
    f = f * f * (3.0 - 2.0 * f);
    vec3 p = mix(shape(i), shape(min(i + 1.0, 4.0)), f);

    /* project hover/case shape blends in directly — no cascade */
    float om = uOverMix * uOverMix * (3.0 - 2.0 * uOverMix);
    p = mix(p, shape(uOver), om);

    /* boot-in: particles fly in from an exploded shell */
    vec3 burst = normalize(p + aSeed.xyz - 0.5) * (3.5 + aSeed.w * 3.0);
    p = mix(burst, p, uBoot);

    /* idle organic drift */
    p.x += 0.022 * sin(uTime * 0.7 + aSeed.x * 40.0);
    p.y += 0.022 * cos(uTime * 0.6 + aSeed.y * 40.0);
    p.z += 0.022 * sin(uTime * 0.8 + aSeed.z * 40.0);

    /* slow rotation, damped while a project shape is held */
    float ang = (uTime * 0.1 + uMorph * 1.45) * uSpin + sin(uTime * 0.22) * 0.16 * (1.0 - uSpin);
    float c = cos(ang), s = sin(ang);
    p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    float tilt = 0.28 * uSpin + 0.12;
    float ct = cos(tilt), st = sin(tilt);
    p = vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);

    /* cursor: the whole object tilts to face the pointer — rigid, intact */
    float yaw = uMouse.x * 0.085;
    float cy = cos(yaw), sy = sin(yaw);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
    float pit = -uMouse.y * 0.065;
    float cp = cos(pit), sp = sin(pit);
    p = vec3(p.x, p.y * cp - p.z * sp, p.y * sp + p.z * cp);

    /* camera + composition shift */
    vec3 mv = p + vec3(uShiftX, 0.0, -3.1);

    /* cursor light sweep: nearby particles brighten and swell, never move */
    float dist = length(mv.xy - uMouse);
    float glow = exp(-dist * dist * 3.0);

    gl_Position = uProj * vec4(mv, 1.0);
    float size = mix(1.6, 3.6, aSeed.w) * (1.0 + glow * 0.9) * uDpr * (3.2 / -mv.z);
    gl_PointSize = clamp(size, 1.0, 9.0);
    vMix = aSeed.x;
    vGlow = glow;
    vAlpha = mix(0.4, 1.0, aSeed.w) * smoothstep(-6.0, -1.4, mv.z)
           * (0.35 + 0.65 * uBoot) * uDim * (1.0 + glow * 0.7);
  }`;

  const FS = `
  precision mediump float;
  uniform vec3 uColA; uniform vec3 uColB;
  varying float vMix; varying float vAlpha; varying float vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.12, d) * vAlpha;
    if (a < 0.004) discard;
    vec3 col = mix(uColA, uColB, vMix);
    col += (1.0 - smoothstep(0.0, 0.22, d)) * 0.35;  /* hot core */
    col += vGlow * 0.5;                              /* cursor light sweep */
    gl_FragColor = vec4(col, min(a, 1.0));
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
  bindAttr('aP5', airfoil(), 3);
  bindAttr('aP6', pennyBoard(), 3);
  bindAttr('aP7', legoBrick(), 3);
  bindAttr('aP8', egMono(), 3);
  const seed = new Float32Array(N * 4);
  for (let i = 0; i < N * 4; i++) seed[i] = rnd();
  bindAttr('aSeed', seed, 4);

  const U = {};
  ['uMorph', 'uOver', 'uOverMix', 'uTime', 'uSpin', 'uBoot', 'uDim', 'uShiftX', 'uMouse', 'uProj', 'uDpr', 'uColA', 'uColB']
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
    morph: 0, scrollMorph: 0,
    override: null, overCurrent: 0, overMix: 0,
    dim: 1, dimTarget: 1, shiftX: 0, shiftXTarget: 0,
    spin: 1, boot: 0, bootTarget: 0,
    mouse: [0, -10], mouseTarget: [0, -10],
    colA: [0.384, 0.851, 1.0], colB: [0.384, 0.851, 1.0],
    colATarget: [0.384, 0.851, 1.0], colBTarget: [0.384, 0.851, 1.0],
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  window.EGGL = {
    boot() { state.bootTarget = 1; },
    setMorph(m) { state.scrollMorph = Math.max(0, Math.min(4, m)); },
    setOverride(s) { state.override = s == null ? null : Math.max(0, Math.min(8, s)); },
    setMouse(nx, ny) {
      state.mouseTarget[0] = nx * halfH * aspect;
      state.mouseTarget[1] = ny * halfH;
    },
    setComposition(dim, shiftX) {
      state.dimTarget = dim;
      state.shiftXTarget = shiftX;
    },
    setColors(a, b) { state.colATarget = hex(a); state.colBTarget = hex(b); },
  };

  /* ── render loop ────────────────────────────────────────────────────── */
  const lerp = (a, b, t) => a + (b - a) * t;
  let raf = 0;
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    const time = t * 0.001;
    state.morph = lerp(state.morph, state.scrollMorph, 0.06);

    /* override state machine: dissolve back, swap target, reform */
    const want = state.override;
    if (want != null && want !== state.overCurrent && state.overMix > 0.04) {
      state.overMix = lerp(state.overMix, 0, 0.18);
    } else if (want != null) {
      state.overCurrent = want;
      state.overMix = lerp(state.overMix, 1, 0.075);
    } else {
      state.overMix = lerp(state.overMix, 0, 0.06);
    }
    state.spin = lerp(state.spin, want != null ? 0 : 1, 0.06);

    /* held project shapes take center stage at full strength */
    const dimGoal = want != null ? 1 : state.dimTarget;
    const shiftGoal = want != null ? 0 : state.shiftXTarget;
    state.dim = lerp(state.dim, dimGoal, 0.05);
    state.shiftX = lerp(state.shiftX, shiftGoal, 0.05);
    state.boot = lerp(state.boot, state.bootTarget, 0.025);
    state.mouse[0] = lerp(state.mouse[0], state.mouseTarget[0], 0.12);
    state.mouse[1] = lerp(state.mouse[1], state.mouseTarget[1], 0.12);
    for (let i = 0; i < 3; i++) {
      state.colA[i] = lerp(state.colA[i], state.colATarget[i], 0.04);
      state.colB[i] = lerp(state.colB[i], state.colBTarget[i], 0.04);
    }
    gl.uniform1f(U.uMorph, state.morph);
    gl.uniform1f(U.uOver, state.overCurrent);
    gl.uniform1f(U.uOverMix, state.overMix);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uSpin, state.spin);
    gl.uniform1f(U.uBoot, state.boot);
    gl.uniform1f(U.uDim, state.dim);
    gl.uniform1f(U.uShiftX, state.shiftX);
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
