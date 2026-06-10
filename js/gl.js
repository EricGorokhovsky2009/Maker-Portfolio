/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — PARTICLE-MORPH ENGINE
   Raw WebGL1, zero dependencies. Inspired by igloo.inc's particle
   simulation: one swarm of ~26,000 particles, simulated with spring
   physics on the CPU every frame, that forms a different machine per
   section — and glows hotter the faster it moves.

   Shapes the swarm can form (all sampled procedurally in code):
     0 — gear                (home / contact — the maker mark)
     1 — arduino board       (profile)
     2 — NACA 0012 wing      (school default · wind tunnel)
     3 — penny hockey board  (penny hockey)
     4 — 2×4 lego brick      (lego field)
     5 — wireframe globe     (this website)
     6 — padlock             (personal — the locked vault)

   Intro choreography, all rendered live in-engine: the swarm is already
   drifting behind the preloader counter; when the count completes it
   whips into a vortex ring, then the ring collapses into the gear and
   locks with a flash. Scroll/hover retargets every particle; transit
   speed drives a hot glow that cools as the new shape settles. The
   cursor is a gentle local force: nothing shatters, nothing distorts.

   app.js feeds morph/override/colors through the same EGGL API as before.
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const canvas = document.getElementById('gl');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canvas || reduced) { document.documentElement.classList.add('no-gl'); return; }

  const gl = canvas.getContext('webgl', {
    antialias: false, alpha: false, depth: false,
    powerPreference: 'high-performance',
  });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; }

  const rnd = (() => {            // deterministic, so reloads look identical
    let s = 1234567;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TAU = Math.PI * 2;

  const N = 26000;                // particles in the swarm

  /* ══════════════ SHAPE SAMPLING ═══════════════════════════════════════
     Each shape is a list of primitives with surface areas; N points are
     scattered across them proportionally, each with a surface normal.
     Points are sorted by angle around Y so that when the swarm retargets,
     neighbours travel together and the morph reads as a sweep, not noise. */

  function makeShape(prims) {
    const total = prims.reduce((s, pr) => s + pr.A, 0);
    const items = [];
    for (let i = 0; i < N; i++) {
      let r = rnd() * total, k = 0;
      while (k < prims.length - 1 && r > prims[k].A) { r -= prims[k].A; k++; }
      items.push(prims[k].fn());
    }
    items.sort((a, b) =>
      (Math.atan2(a[0][2], a[0][0]) - Math.atan2(b[0][2], b[0][0])) ||
      (a[0][1] - b[0][1]));
    const pos = new Float32Array(N * 3), nor = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const [p, n] = items[i];
      pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      nor[i * 3] = n[0]; nor[i * 3 + 1] = n[1]; nor[i * 3 + 2] = n[2];
    }
    const norBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nor, gl.STATIC_DRAW);
    return { pos, norBuf };
  }

  // rectangle face: origin o, edges e1/e2, fixed normal n
  const quad = (o, e1, e2, n) => ({
    A: Math.hypot(e1[0], e1[1], e1[2]) * Math.hypot(e2[0], e2[1], e2[2]),
    fn: () => {
      const u = rnd(), v = rnd();
      return [[o[0] + e1[0] * u + e2[0] * v, o[1] + e1[1] * u + e2[1] * v, o[2] + e1[2] * u + e2[2] * v], n];
    },
  });

  // axis-aligned box: center c, half-extents h → 6 face primitives
  function boxPrims(c, h) {
    const [cx, cy, cz] = c, [hx, hy, hz] = h;
    return [
      quad([cx - hx, cy + hy, cz - hz], [2 * hx, 0, 0], [0, 0, 2 * hz], [0, 1, 0]),
      quad([cx - hx, cy - hy, cz - hz], [2 * hx, 0, 0], [0, 0, 2 * hz], [0, -1, 0]),
      quad([cx - hx, cy - hy, cz + hz], [2 * hx, 0, 0], [0, 2 * hy, 0], [0, 0, 1]),
      quad([cx - hx, cy - hy, cz - hz], [2 * hx, 0, 0], [0, 2 * hy, 0], [0, 0, -1]),
      quad([cx + hx, cy - hy, cz - hz], [0, 0, 2 * hz], [0, 2 * hy, 0], [1, 0, 0]),
      quad([cx - hx, cy - hy, cz - hz], [0, 0, 2 * hz], [0, 2 * hy, 0], [-1, 0, 0]),
    ];
  }

  // upright cylinder: side + caps
  function cylPrims(c, r, h, capTop = true, capBot = true) {
    const [cx, cy, cz] = c;
    const prims = [{
      A: TAU * r * h,
      fn: () => {
        const a = rnd() * TAU, ca = Math.cos(a), sa = Math.sin(a);
        return [[cx + ca * r, cy + (rnd() - 0.5) * h, cz + sa * r], [ca, 0, sa]];
      },
    }];
    for (const [on, s] of [[capTop, 1], [capBot, -1]]) {
      if (!on) continue;
      prims.push({
        A: Math.PI * r * r,
        fn: () => {
          const a = rnd() * TAU, rr = Math.sqrt(rnd()) * r;
          return [[cx + Math.cos(a) * rr, cy + s * h / 2, cz + Math.sin(a) * rr], [0, s, 0]];
        },
      });
    }
    return prims;
  }

  /* ── 0 · gear — the maker mark; teeth, faces, hub bore ─────────────── */
  function shapeGear() {
    const R0 = 0.74, T = 0.17, HOLE = 0.26, HH = 0.13, TEETH = 10;
    const Rt = (a) => R0 + T * Math.max(-1, Math.min(1, Math.sin(a * TEETH) * 2.6));
    return makeShape([
      { // toothed rim
        A: TAU * (R0 + T / 2) * (HH * 2) * 1.4,
        fn: () => {
          const a = rnd() * TAU, r = Rt(a);
          return [[Math.cos(a) * r, (rnd() - 0.5) * 2 * HH, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)]];
        },
      },
      ...[1, -1].map((s) => ({ // faces
        A: Math.PI * ((R0 + T / 2) ** 2 - HOLE ** 2),
        fn: () => {
          const a = rnd() * TAU;
          const r = Math.sqrt(HOLE * HOLE + rnd() * (Rt(a) ** 2 - HOLE * HOLE));
          return [[Math.cos(a) * r, s * HH, Math.sin(a) * r], [0, s, 0]];
        },
      })),
      { // hub bore
        A: TAU * HOLE * HH * 2,
        fn: () => {
          const a = rnd() * TAU;
          return [[Math.cos(a) * HOLE, (rnd() - 0.5) * 2 * HH, Math.sin(a) * HOLE], [-Math.cos(a), 0, -Math.sin(a)]];
        },
      },
    ]);
  }

  /* ── 1 · arduino — slab, MCU chip, USB, two pin headers ────────────── */
  function shapeArduino() {
    const prims = [
      ...boxPrims([0, 0, 0], [0.80, 0.035, 0.55]),          // pcb
      ...boxPrims([0.12, 0.085, 0.02], [0.17, 0.05, 0.17]), // mcu
      ...boxPrims([-0.70, 0.10, -0.18], [0.13, 0.062, 0.12]), // usb
      ...boxPrims([0.52, 0.085, 0.30], [0.05, 0.05, 0.05]), // capacitor
      ...boxPrims([0.52, 0.085, 0.12], [0.05, 0.05, 0.05]),
    ];
    for (const zr of [0.47, -0.47]) prims.push({ // pin headers
      A: 0.5,
      fn: () => {
        const k = Math.floor(rnd() * 16);
        return [[-0.55 + k * 0.073 + (rnd() - 0.5) * 0.02,
          0.035 + rnd() * 0.11, zr + (rnd() - 0.5) * 0.04], [0, 1, 0]];
      },
    });
    return makeShape(prims);
  }

  /* ── 2 · wing — tapered, swept NACA 0012 ───────────────────────────── */
  function shapeWing() {
    const NACA = (x) => 0.6 * (0.2969 * Math.sqrt(Math.max(x, 0)) - 0.126 * x
      - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    const surf = (side) => ({
      A: 2.2,
      fn: () => {
        const s = rnd() * 2 - 1, xc = rnd();
        const chord = 0.92 * (1 - 0.3 * Math.abs(s));
        const sweep = 0.24 * Math.abs(s);
        const slope = (NACA(Math.min(xc + 0.01, 1)) - NACA(Math.max(xc - 0.01, 0))) / 0.02;
        const nl = Math.hypot(slope, 1);
        return [
          [s * 1.16, side * NACA(xc) * chord, (xc - 0.42) * chord + sweep],
          [0, side / nl, -side * slope / nl],
        ];
      },
    });
    return makeShape([surf(1), surf(-1)]);
  }

  /* ── 3 · penny hockey board — deck, walls, goal gaps, penny ────────── */
  function shapeBoard() {
    const prims = [
      ...boxPrims([0, -0.01, 0], [1.0, 0.05, 0.68]),                    // deck
      ...boxPrims([0, 0.12, -0.645], [1.0, 0.08, 0.035]),               // long walls
      ...boxPrims([0, 0.12, 0.645], [1.0, 0.08, 0.035]),
      ...boxPrims([-0.965, 0.12, -0.45], [0.035, 0.08, 0.19]),          // short walls
      ...boxPrims([-0.965, 0.12, 0.45], [0.035, 0.08, 0.19]),           //  (goal gaps between)
      ...boxPrims([0.965, 0.12, -0.45], [0.035, 0.08, 0.19]),
      ...boxPrims([0.965, 0.12, 0.45], [0.035, 0.08, 0.19]),
      ...boxPrims([0, 0.045, 0], [0.012, 0.006, 0.6]),                  // center line
      ...cylPrims([0.34, 0.06, 0.17], 0.115, 0.04, true, false),        // the penny
    ];
    return makeShape(prims);
  }

  /* ── 4 · lego brick — 2×4 with 8 studs ─────────────────────────────── */
  function shapeBrick() {
    const prims = [...boxPrims([0, 0.14, 0], [1.0, 0.28, 0.5])];
    for (const x of [-0.75, -0.25, 0.25, 0.75]) for (const z of [-0.25, 0.25]) {
      prims.push(...cylPrims([x, 0.49, z], 0.155, 0.14, true, false));
    }
    return makeShape(prims);
  }

  /* ── 5 · globe — latitude + longitude rings (the web) ──────────────── */
  function shapeGlobe() {
    const R = 0.88, prims = [];
    for (let k = -4; k <= 4; k++) {
      const ph = (k / 5) * (Math.PI / 2), r = R * Math.cos(ph), y = R * Math.sin(ph);
      prims.push({
        A: TAU * r,
        fn: () => {
          const a = rnd() * TAU, j = () => (rnd() - 0.5) * 0.018;
          const p = [Math.cos(a) * r + j(), y + j(), Math.sin(a) * r + j()];
          const l = Math.hypot(p[0], p[1], p[2]) || 1;
          return [p, [p[0] / l, p[1] / l, p[2] / l]];
        },
      });
    }
    for (let m = 0; m < 8; m++) {
      const am = (m / 8) * Math.PI, ca = Math.cos(am), sa = Math.sin(am);
      prims.push({
        A: TAU * R,
        fn: () => {
          const t = rnd() * TAU, j = () => (rnd() - 0.5) * 0.018;
          const x = Math.cos(t) * R, y = Math.sin(t) * R;
          const p = [x * ca + j(), y + j(), x * sa + j()];
          const l = Math.hypot(p[0], p[1], p[2]) || 1;
          return [p, [p[0] / l, p[1] / l, p[2] / l]];
        },
      });
    }
    return makeShape(prims);
  }

  /* ── 6 · padlock — body + shackle, for the locked vault ────────────── */
  function shapePadlock() {
    const prims = [...boxPrims([0, -0.30, 0], [0.50, 0.42, 0.17])];
    const R = 0.30, TUBE = 0.07, C = [0, 0.12, 0];
    prims.push({ // shackle — torus arc through the top
      A: Math.PI * R * TAU * TUBE * 2,
      fn: () => {
        const th = -0.5 + rnd() * (Math.PI + 1.0);  // legs reach into the body
        const ph = rnd() * TAU;
        const ring = [Math.cos(th), Math.sin(th), 0];
        const p = [
          C[0] + ring[0] * (R + TUBE * Math.cos(ph)),
          C[1] + ring[1] * (R + TUBE * Math.cos(ph)),
          C[2] + TUBE * Math.sin(ph),
        ];
        return [p, [Math.cos(ph) * ring[0], Math.cos(ph) * ring[1], Math.sin(ph)]];
      },
    });
    return makeShape(prims);
  }

  /* ── intro-only shape — the vortex ring the swarm forms first ──────── */
  function shapeRing() {
    const R = 1.18;
    return makeShape([{
      A: 1,
      fn: () => {
        const a = rnd() * TAU;
        const r = R + (rnd() + rnd() + rnd() - 1.5) * 0.11;   // gaussian tube
        const y = (rnd() + rnd() + rnd() - 1.5) * 0.07;
        return [[Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)]];
      },
    }]);
  }

  const SHAPES = [
    shapeGear(), shapeArduino(), shapeWing(),
    shapeBoard(), shapeBrick(), shapeGlobe(), shapePadlock(),
  ];
  const RING = shapeRing();
  // presentation pitch per shape — how far it tips toward the camera
  const PITCH = [0.52, 0.55, 0.40, 0.62, 0.50, 0.16, 0.10];
  const SECTION_SHAPE = [0, 1, 2, 6, 0];          // per scroll section
  const OVERRIDE_SHAPE = { 5: 2, 6: 3, 7: 4, 8: 5 }; // per hovered project

  /* ══════════════ SIMULATION STATE ═════════════════════════════════════ */

  const P = new Float32Array(N * 3);   // positions
  const V = new Float32Array(N * 3);   // velocities
  const STIFF = new Float32Array(N);   // per-particle spring stiffness
  const OUT = new Float32Array(N * 4); // upload: xyz + glow

  for (let i = 0; i < N; i++) {
    STIFF[i] = 17 + rnd() * 9;
    // spawn far out on a sphere shell, with tangential velocity — the
    // springs will pull the swarm into a spiral assembly on boot
    const a = rnd() * TAU, c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c);
    const r = 2.4 + rnd() * 1.2;
    P[i * 3] = Math.cos(a) * s * r;
    P[i * 3 + 1] = c * r;
    P[i * 3 + 2] = Math.sin(a) * s * r;
    V[i * 3] = -P[i * 3 + 2] * 0.55;
    V[i * 3 + 1] = (rnd() - 0.5) * 0.4;
    V[i * 3 + 2] = P[i * 3] * 0.55;
  }
  const ANCHOR = P.slice();   // where the ambient pre-show drifts around

  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, OUT, gl.DYNAMIC_DRAW);

  /* ══════════════ SHADERS ══════════════════════════════════════════════ */

  const BG_VS = `
  precision mediump float;
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() { vUv = aPos; gl_Position = vec4(aPos, 0.0, 1.0); }`;

  // deep field with a luminous halo where the swarm lives
  const BG_FS = `
  precision mediump float;
  uniform float uAspect, uBoot, uDim, uShiftX;
  uniform vec3 uColA;
  varying vec2 vUv;
  void main() {
    vec2 p = vec2(vUv.x * uAspect, vUv.y);
    float r = length(p * vec2(0.72, 1.0));
    vec3 col = vec3(0.016, 0.020, 0.028) * (1.1 - 0.4 * r);
    vec2 hc = vec2(uShiftX * 0.55, -0.05);
    col += uColA * exp(-dot(p - hc, p - hc) * 1.3) * 0.085 * uDim;
    float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    col += (n - 0.5) * 0.012;
    gl_FragColor = vec4(col * uBoot, 1.0);
  }`;

  const PT_VS = `
  precision mediump float;
  attribute vec4 aPos;    // xyz + glow
  attribute vec3 aNor;
  uniform float uRotY, uRotX, uScale, uShiftX, uAspect, uSize;
  varying vec3 vNor;
  varying float vGlow, vFade;
  void main() {
    float cy = cos(uRotY), sy = sin(uRotY), cx = cos(uRotX), sx = sin(uRotX);
    mat3 R = mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx)
           * mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
    vec3 pv = R * (aPos.xyz * uScale) + vec3(uShiftX, -0.05, -2.55);
    vNor = R * aNor;
    vGlow = aPos.w;
    vFade = clamp((pv.z + 3.9) / 1.9, 0.30, 1.0);   // depth cue: far side dims
    const float F = 2.3, zn = 0.5, zf = 12.0;
    gl_Position = vec4(pv.x * F / uAspect, pv.y * F,
      (-pv.z * (zf + zn) - 2.0 * zf * zn) / (zf - zn), -pv.z);
    gl_PointSize = clamp(uSize / -pv.z, 1.0, 14.0);
  }`;

  // soft luminous sprites, lit by their surface normal; glow runs hot
  const PT_FS = `
  precision mediump float;
  uniform vec3 uColA, uColB;
  uniform float uDim, uBoot, uFlash;
  varying vec3 vNor;
  varying float vGlow, vFade;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d2 = dot(q, q);
    if (d2 > 1.0) discard;
    float soft = exp(-d2 * 3.4);
    vec3 Nn = normalize(vNor);
    float lit = 0.22 + 0.78 * max(dot(Nn, normalize(vec3(0.45, 0.75, 0.55))), 0.0);
    vec3 col = mix(uColA * 0.5, mix(uColA, vec3(1.0), 0.42), lit) * vFade;
    col += uColB * vGlow;
    col += (uColB * 0.6 + uColA * 0.4) * uFlash;    // the lock-in pulse
    gl_FragColor = vec4(col * soft * uDim * uBoot * 0.46, 1.0);
  }`;

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  function program(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const loc = (n) => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n)));
    return {
      p,
      f: (n, v) => { const l = loc(n); if (l) gl.uniform1f(l, v); },
      v3: (n, a, b, c) => { const l = loc(n); if (l) gl.uniform3f(l, a, b, c); },
      a: (n) => gl.getAttribLocation(p, n),
    };
  }

  let PBG, PPT;
  try { PBG = program(BG_VS, BG_FS); PPT = program(PT_VS, PT_FS); }
  catch (e) {
    document.documentElement.classList.add('no-gl');
    console.warn('EGGL:', e);
    return;
  }

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  /* ══════════════ STATE + PUBLIC API ═══════════════════════════════════ */

  const hex = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  };

  const S = {
    mode: 'pre',                          // pre → intro → run
    introT: 0, flash: 0,
    boot: 0.0, settle: 0,                 // settle: 0→1 after a retarget
    cur: 0, morph: 0, override: null,
    dim: 1, dimC: 1, shiftX: 0, shiftXC: 0,
    pitchC: 0.55,
    mx: 0, my: 0, mxC: 0, myC: 0,
    colA: hex('#62d9ff'), colB: hex('#e8f4ff'),
    colAC: hex('#62d9ff'), colBC: hex('#e8f4ff'),
    dolly: 1.55,
  };

  window.EGGL = {
    boot() { if (S.mode === 'pre') { S.mode = 'intro'; S.introT = 0; } },
    setMorph(m) { S.morph = Math.max(0, Math.min(4, m)); },
    setOverride(s) { S.override = s == null ? null : (OVERRIDE_SHAPE[s] ?? null); },
    setMouse(nx, ny) { S.mx = nx; S.my = ny; },
    setComposition(dim, shiftX) { S.dim = dim; S.shiftX = shiftX; },
    setColors(a, b) { S.colA = hex(a); S.colB = hex(b); },
  };

  let W = 1, H = 1;
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    S.size = 8.0 * dpr;
  }
  resize();
  addEventListener('resize', resize);

  /* ══════════════ FRAME LOOP — simulate, then draw ═════════════════════ */

  const lerp = (a, b, k) => a + (b - a) * k;
  let last = performance.now();

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min((now - last) / 1000, 0.033);
    last = now;
    const time = now / 1000;
    const aspect = W / H || 1;

    /* ── choreography: pre-show → intro (ring, then gear) → run ── */
    let T, norBuf, swirl, dollyGoal, bootGoal, pitchGoal;
    if (S.mode === 'pre') {
      // ambient drift behind the preloader — the swarm is already alive
      T = ANCHOR; norBuf = RING.norBuf;
      swirl = 0.7; dollyGoal = 1.55; bootGoal = 0.3; pitchGoal = 0.55;
    } else if (S.mode === 'intro') {
      S.introT += dt; bootGoal = 1;
      if (S.introT < 1.05) {            // beat 1 — the swarm whips into a vortex ring
        T = RING.pos; norBuf = RING.norBuf;
        swirl = 4.8; dollyGoal = 1.18; pitchGoal = 0.62;
      } else {                          // beat 2 — the ring collapses into the gear
        T = SHAPES[0].pos; norBuf = SHAPES[0].norBuf;
        swirl = Math.max(0, 3.0 * (1 - (S.introT - 1.05) / 0.9));
        dollyGoal = 1.0; pitchGoal = PITCH[0];
      }
      if (S.introT >= 2.3) {            // lock-in — flash, hand over to scroll
        S.mode = 'run'; S.flash = 1; S.cur = 0; S.settle = 0.5;
      }
    } else {
      const want = S.override != null
        ? S.override
        : SECTION_SHAPE[Math.max(0, Math.min(4, Math.round(S.morph)))];
      if (want !== S.cur) { S.cur = want; S.settle = 0; }
      S.settle = Math.min(1, S.settle + dt * 0.7);
      T = SHAPES[S.cur].pos; norBuf = SHAPES[S.cur].norBuf;
      swirl = (1 - S.settle) * 3.2; dollyGoal = 1.0; bootGoal = 1; pitchGoal = PITCH[S.cur];
    }
    S.boot = lerp(S.boot, bootGoal, 0.045);
    S.dolly = lerp(S.dolly, dollyGoal, 0.035);
    S.flash = Math.max(0, S.flash - dt * 1.7);

    S.dimC = lerp(S.dimC, S.dim, 0.05);
    S.shiftXC = lerp(S.shiftXC, S.shiftX, 0.05);
    S.mxC = lerp(S.mxC, S.mx, 0.1);
    S.myC = lerp(S.myC, S.my, 0.1);
    S.pitchC = lerp(S.pitchC, pitchGoal, 0.04);
    for (let i = 0; i < 3; i++) {
      S.colAC[i] = lerp(S.colAC[i], S.colA[i], 0.06);
      S.colBC[i] = lerp(S.colBC[i], S.colB[i], 0.06);
    }

    const rotY = time * 0.22 + S.mxC * 0.35;
    const rotX = S.pitchC - S.myC * 0.22;
    const scale = 0.78 * S.dolly;

    // cursor → object space (undo shift, scale, then rotations)
    let mvx = (S.mxC * aspect * 2.55) / 2.3 - S.shiftXC;
    let mvy = (S.myC * 2.55) / 2.3 + 0.05;
    let mvz = 0;
    { // inverse pitch, then inverse yaw
      const c = Math.cos(-rotX), s = Math.sin(-rotX);
      const y2 = mvy * c - mvz * s, z2 = mvy * s + mvz * c;
      mvy = y2; mvz = z2;
      const cy = Math.cos(-rotY), sy = Math.sin(-rotY);
      const x2 = mvx * cy + mvz * sy, z3 = -mvx * sy + mvz * cy;
      mvx = x2 / scale; mvy /= scale; mvz = z3 / scale;
    }

    // ── spring simulation ──
    const pre = S.mode === 'pre';
    const kMul = pre ? 0.10 : 1;                  // pre-show: loose, slow orbits
    const damp = pre ? 1.7 : 5.2, R2 = 0.20;      // cursor radius² (~0.45)
    {
      for (let i = 0; i < N; i++) {
        const i3 = i * 3, i4 = i * 4;
        const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
        const dx = T[i3] - px, dy = T[i3 + 1] - py, dz = T[i3 + 2] - pz;
        const k = STIFF[i] * kMul;
        let ax = dx * k - V[i3] * damp - dz * swirl;
        let ay = dy * k - V[i3 + 1] * damp;
        let az = dz * k - V[i3 + 2] * damp + dx * swirl;
        const cx = px - mvx, cy = py - mvy, cz = pz - mvz;
        const cr2 = cx * cx + cy * cy + cz * cz;
        let prox = 0;
        if (cr2 < R2) {
          prox = 1 - cr2 / R2;
          const f = prox * 3.0;
          ax += cx * f; ay += cy * f; az += cz * f;
        }
        const vx = V[i3] + ax * dt, vy = V[i3 + 1] + ay * dt, vz = V[i3 + 2] + az * dt;
        V[i3] = vx; V[i3 + 1] = vy; V[i3 + 2] = vz;
        OUT[i4] = P[i3] = px + vx * dt;
        OUT[i4 + 1] = P[i3 + 1] = py + vy * dt;
        OUT[i4 + 2] = P[i3 + 2] = pz + vz * dt;
        const sp2 = vx * vx + vy * vy + vz * vz;
        OUT[i4 + 3] = Math.min(1.4, sp2 * 0.45) + prox * 0.9;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, OUT);
    }

    // ── draw ──
    gl.disable(gl.BLEND);
    gl.clearColor(0.016, 0.02, 0.028, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(PBG.p);
    PBG.f('uAspect', aspect); PBG.f('uBoot', Math.min(1, S.boot * 1.6));
    PBG.f('uDim', S.dimC); PBG.f('uShiftX', S.shiftXC);
    PBG.v3('uColA', S.colAC[0], S.colAC[1], S.colAC[2]);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    const aBg = PBG.a('aPos');
    gl.enableVertexAttribArray(aBg);
    gl.vertexAttribPointer(aBg, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(aBg);

    if (S.boot > 0.01) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);               // additive — the swarm glows
      gl.useProgram(PPT.p);
      PPT.f('uRotY', rotY); PPT.f('uRotX', rotX);
      PPT.f('uScale', scale); PPT.f('uShiftX', S.shiftXC * 0.55);
      PPT.f('uAspect', aspect); PPT.f('uSize', S.size);
      PPT.f('uDim', 0.35 + 0.65 * S.dimC); PPT.f('uBoot', S.boot);
      PPT.f('uFlash', S.flash);
      PPT.v3('uColA', S.colAC[0], S.colAC[1], S.colAC[2]);
      PPT.v3('uColB', S.colBC[0], S.colBC[1], S.colBC[2]);
      const aP = PPT.a('aPos'), aN = PPT.a('aNor');
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 4, gl.FLOAT, false, 16, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
      gl.enableVertexAttribArray(aN);
      gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, N);
      gl.disableVertexAttribArray(aP);
      gl.disableVertexAttribArray(aN);
    }
  }
  requestAnimationFrame(frame);
})();
