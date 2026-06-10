/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — FLUID + LIQUID-GLASS ENGINE
   Raw WebGL, no libraries. Two layers:
     1. A fluid light field — domain-warped noise flowing behind the page,
        tinted by the current section's accent.
     2. Liquid-glass solids — each project is a smooth-shaded translucent
        3D model: fresnel rim light at grazing angles, a moving specular
        sheen, additive translucency that lets you see through the body,
        and a slow liquid undulation across the surface. The cursor tilts
        the object rigidly and adds a soft glow; nothing distorts.
   app.js feeds morph/override/colors through the same EGGL API as before.
   (Particle engine: commit 920a0cb · wireframe engine: commit 76ff992.)
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const canvas = document.getElementById('gl');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canvas || reduced) { document.documentElement.classList.add('no-gl'); return; }

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, powerPreference: 'high-performance' });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; }

  const rnd = (() => {
    let s = 1234567;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TAU = Math.PI * 2;

  /* ══════════════ MESH BUILDING — smooth-welded triangle soup ═════════ */
  const fillVerts = [];   // x y z  nx ny nz   (6 floats per vertex)
  const meshes = [];      // {f0, fn} vertex ranges per shape

  /* Each builder collects raw triangles; finishMesh welds vertices by
     position and averages their face normals → soft, liquid shading. */
  let tris = [];
  const T3 = (a, b, c) => tris.push([a, b, c]);
  const Q4 = (a, b, c, d) => { T3(a, b, c); T3(a, c, d); };
  const finishMesh = () => {
    const key = (p) => `${Math.round(p[0] * 500)},${Math.round(p[1] * 500)},${Math.round(p[2] * 500)}`;
    const acc = new Map();
    for (const [a, b, c] of tris) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const p of [a, b, c]) {
        const k = key(p);
        const e = acc.get(k);
        if (e) { e[0] += nx; e[1] += ny; e[2] += nz; }
        else acc.set(k, [nx, ny, nz]);
      }
    }
    const f0 = fillVerts.length / 6;
    for (const tri of tris) {
      for (const p of tri) {
        const n = acc.get(key(p));
        const len = Math.hypot(n[0], n[1], n[2]) || 1;
        fillVerts.push(p[0], p[1], p[2], n[0] / len, n[1] / len, n[2] / len);
      }
    }
    meshes.push({ f0, fn: fillVerts.length / 6 - f0 });
    tris = [];
  };
  const cylinder = (cx, cy, z0, z1, r, seg, axisY) => {
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU;
      const u = cx + Math.cos(th) * r, v = cy + Math.sin(th) * r;
      const P = (zz) => (axisY ? [u, zz, v] : [u, v, zz]);
      if (prev) {
        Q4(prev.a, P(z0), P(z1), prev.b);
        T3(axisY ? [cx, z1, cy] : [cx, cy, z1], prev.b, P(z1));
      }
      prev = { a: P(z0), b: P(z1) };
    }
  };

  /* — 0 · airfoil — */
  (() => {
    const naca = (t) =>
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 5 * 0.12 * 2.3;
    const SEG = 30, ring = [];
    for (let i = 0; i <= SEG; i++) { const t = i / SEG; ring.push([-1.15 + 2.3 * t, naca(t)]); }
    for (let i = SEG - 1; i > 0; i--) { const t = i / SEG; ring.push([-1.15 + 2.3 * t, -naca(t)]); }
    const M = ring.length, Z = 5, z0 = -0.55, z1 = 0.55;
    for (let i = 0; i < M; i++) {
      const a = ring[i], b = ring[(i + 1) % M];
      for (let k = 0; k < Z; k++) {
        const za = z0 + (k / Z) * (z1 - z0), zb = z0 + ((k + 1) / Z) * (z1 - z0);
        Q4([a[0], a[1], za], [b[0], b[1], za], [b[0], b[1], zb], [a[0], a[1], zb]);
      }
      T3([0, 0, z0], [b[0], b[1], z0], [a[0], a[1], z0]);
      T3([0, 0, z1], [a[0], a[1], z1], [b[0], b[1], z1]);
    }
    finishMesh();
  })();

  /* — 1 · penny hockey board — */
  (() => {
    const W = 1.3, H = 0.8, WALL = 0.22, NX = 12, NY = 8;
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        const x0 = -W + (i / NX) * 2 * W, x1 = -W + ((i + 1) / NX) * 2 * W;
        const y0 = -H + (j / NY) * 2 * H, y1 = -H + ((j + 1) / NY) * 2 * H;
        Q4([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]);
      }
    }
    const wall = (ax, ay, bx, by) => {
      for (let i = 0; i < 12; i++) {
        const t0 = i / 12, t1 = (i + 1) / 12;
        const p0 = [ax + (bx - ax) * t0, ay + (by - ay) * t0];
        const p1 = [ax + (bx - ax) * t1, ay + (by - ay) * t1];
        Q4([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], WALL], [p0[0], p0[1], WALL]);
        Q4([p0[0], p0[1], WALL], [p1[0], p1[1], WALL],
           [p1[0] * 0.96, p1[1] * 0.96, WALL], [p0[0] * 0.96, p0[1] * 0.96, WALL]);
      }
    };
    wall(-W, -H, W, -H); wall(W, -H, W, H); wall(W, H, -W, H); wall(-W, H, -W, -H);
    cylinder(0.5, 0.16, 0, 0.1, 0.26, 24, false);
    finishMesh();
  })();

  /* — 2 · 2×4 Lego brick — */
  (() => {
    const L = 1.1, Hh = 0.36, Wd = 0.55;
    const gridFace = (o, du, dv, nu, nv) => {
      const p = (u, v) => [
        o[0] + du[0] * u + dv[0] * v,
        o[1] + du[1] * u + dv[1] * v,
        o[2] + du[2] * u + dv[2] * v,
      ];
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          Q4(p(i / nu, j / nv), p((i + 1) / nu, j / nv), p((i + 1) / nu, (j + 1) / nv), p(i / nu, (j + 1) / nv));
        }
      }
    };
    gridFace([-L, Hh, -Wd], [2 * L, 0, 0], [0, 0, 2 * Wd], 10, 5);
    gridFace([-L, -Hh, -Wd], [0, 0, 2 * Wd], [2 * L, 0, 0], 5, 10);
    gridFace([-L, -Hh, Wd], [2 * L, 0, 0], [0, 2 * Hh, 0], 10, 3);
    gridFace([-L, -Hh, -Wd], [0, 2 * Hh, 0], [2 * L, 0, 0], 3, 10);
    gridFace([L, -Hh, -Wd], [0, 2 * Hh, 0], [0, 0, 2 * Wd], 3, 3);
    gridFace([-L, -Hh, -Wd], [0, 0, 2 * Wd], [0, 2 * Hh, 0], 3, 3);
    for (const sx of [-0.825, -0.275, 0.275, 0.825]) {
      for (const sz of [-0.275, 0.275]) {
        cylinder(sx, sz, Hh, Hh + 0.18, 0.17, 12, true);
      }
    }
    finishMesh();
  })();

  /* — 3 · EG monogram, extruded liquid-glass letters — */
  (() => {
    let inside = null;
    try {
      const c = document.createElement('canvas');
      c.width = 320; c.height = 160;
      const x2 = c.getContext('2d', { willReadFrequently: true });
      x2.fillStyle = '#fff';
      x2.font = '900 124px "Arial Black", Arial, sans-serif';
      x2.textAlign = 'center'; x2.textBaseline = 'middle';
      x2.fillText('EG', 160, 86);
      const d = x2.getImageData(0, 0, 320, 160).data;
      inside = (x, y) => {
        const px = Math.round((x / 3.1 + 0.5) * 320);
        const py = Math.round((0.5 - y / 1.55) * 160);
        if (px < 0 || px >= 320 || py < 0 || py >= 160) return false;
        return d[(py * 320 + px) * 4 + 3] > 120;
      };
    } catch (e) { inside = null; }
    if (inside) {
      const COLS = 40, ROWS = 20, X0 = -1.55, Y0 = -0.78, CW = 3.1 / COLS, CH = 1.56 / ROWS, TH = 0.14;
      const fillCell = [];
      for (let j = 0; j < ROWS; j++) {
        fillCell.push([]);
        for (let i = 0; i < COLS; i++) {
          fillCell[j].push(inside(X0 + (i + 0.5) * CW, Y0 + (j + 0.5) * CH));
        }
      }
      const F = (i, j) => (i >= 0 && i < COLS && j >= 0 && j < ROWS) ? fillCell[j][i] : false;
      const V = (i, j, z) => [X0 + i * CW, Y0 + j * CH, z];
      for (let j = 0; j < ROWS; j++) {
        for (let i = 0; i < COLS; i++) {
          if (!F(i, j)) continue;
          Q4(V(i, j, TH), V(i + 1, j, TH), V(i + 1, j + 1, TH), V(i, j + 1, TH));        // front
          Q4(V(i, j, -TH), V(i, j + 1, -TH), V(i + 1, j + 1, -TH), V(i + 1, j, -TH));    // back
          if (!F(i - 1, j)) Q4(V(i, j, -TH), V(i, j, TH), V(i, j + 1, TH), V(i, j + 1, -TH));
          if (!F(i + 1, j)) Q4(V(i + 1, j, -TH), V(i + 1, j + 1, -TH), V(i + 1, j + 1, TH), V(i + 1, j, TH));
          if (!F(i, j - 1)) Q4(V(i, j, -TH), V(i + 1, j, -TH), V(i + 1, j, TH), V(i, j, TH));
          if (!F(i, j + 1)) Q4(V(i, j + 1, -TH), V(i, j + 1, TH), V(i + 1, j + 1, TH), V(i + 1, j + 1, -TH));
        }
      }
    } else {
      cylinder(0, 0, -0.12, 0.12, 1.0, 32, false);
    }
    finishMesh();
  })();

  /* ══════════════ SHADERS ══════════════ */
  const FLUID_VS = `
  precision mediump float;
  attribute vec2 aClip;
  varying vec2 vUv;
  void main() { vUv = aClip; gl_Position = vec4(aClip, 0.0, 1.0); }`;

  const FLUID_FS = `
  precision mediump float;
  uniform float uTime, uAspect, uDim, uBoot, uMorph, uShiftX;
  uniform vec2 uMouseN;
  uniform vec3 uColA, uColB;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
               mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }
  void main() {
    vec2 uv = vec2(vUv.x * uAspect, vUv.y) * 1.25;
    uv.x -= uShiftX * 0.4;
    float t = uTime * 0.045;
    vec2 q = vec2(fbm(uv + vec2(0.0, t)), fbm(uv - vec2(t, 0.0) + 5.2));
    vec2 r = vec2(fbm(uv + 2.4 * q + vec2(1.7 + uMorph * 0.8, 9.2) + t * 1.4),
                  fbm(uv + 2.4 * q + vec2(8.3, 2.8) - t));
    float f = fbm(uv + 2.8 * r);
    float ribbon = pow(smoothstep(0.28, 0.95, f), 1.7);
    vec2 muv = vec2(uMouseN.x * uAspect, uMouseN.y) * 1.25;
    float glow = exp(-dot(uv - muv, uv - muv) * 0.9);
    vec3 col = mix(uColA, uColB, clamp(q.y * 1.5, 0.0, 1.0));
    col = col * ribbon * (0.34 + glow * 0.5) + col * 0.025;
    col *= uDim * uBoot;
    gl_FragColor = vec4(col, 1.0);
  }`;

  const GLASS_VS = `
  precision mediump float;
  attribute vec3 aPos; attribute vec3 aNorm;
  uniform float uTime, uYaw, uPitch;
  uniform vec2 uMouse;
  uniform mat4 uProj;
  varying vec3 vN; varying vec3 vP; varying float vGlow;
  vec3 spinP(vec3 p) {
    float ang = sin(uTime * 0.22) * 0.18 + uYaw;
    float c = cos(ang), s = sin(ang);
    p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    float tx = 0.2 + uPitch;
    float ct = cos(tx), st = sin(tx);
    return vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  }
  void main() {
    /* liquid undulation: the surface breathes along its normal */
    float w = sin(uTime * 1.05 + aPos.x * 2.2 + aPos.y * 1.6)
            + sin(uTime * 0.7 + aPos.z * 2.8 + aPos.x * 1.2)
            + sin(uTime * 1.5 + aPos.y * 3.1);
    vec3 p0 = aPos + aNorm * w * 0.018;
    vec3 p = spinP(p0);
    vec3 n = normalize(spinP(aNorm));
    vec3 mv = p + vec3(0.0, 0.0, -3.05);
    vP = mv;
    vN = n;
    float dist = length(mv.xy - uMouse);
    vGlow = exp(-dist * dist * 2.4);
    gl_Position = uProj * vec4(mv, 1.0);
  }`;

  const GLASS_FS = `
  precision mediump float;
  uniform vec3 uCol; uniform float uMix, uTime;
  varying vec3 vN; varying vec3 vP; varying float vGlow;
  void main() {
    vec3 V = normalize(-vP);
    vec3 N = normalize(vN);
    float ndv = abs(dot(N, V));
    float fres = pow(1.0 - ndv, 2.4);                       /* glass rim */
    vec3 L = normalize(vec3(cos(uTime * 0.4), 0.7, sin(uTime * 0.4) + 0.8));
    vec3 H = normalize(L + V);
    float spec = pow(max(dot(N, H), 0.0), 56.0);            /* moving sheen */
    float body = 0.05 + 0.09 * ndv * ndv;                   /* translucent interior */
    vec3 col = uCol * (body * 2.2 + fres * 0.85)
             + vec3(1.0) * (spec * 0.7 + fres * 0.22)
             + vec3(0.85, 0.95, 1.0) * vGlow * 0.22;
    float a = uMix * (body + fres * 0.8 + spec * 0.6 + vGlow * 0.12);
    gl_FragColor = vec4(col, a);
  }`;

  /* ══════════════ GL PLUMBING ══════════════ */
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
  const program = (vsSrc, fsSrc, uniforms, attrs) => {
    const vs = compile(gl.VERTEX_SHADER, vsSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.error('EG/gl link:', gl.getProgramInfoLog(p));
      return null;
    }
    const out = { prog: p, u: {}, a: {} };
    uniforms.forEach((n) => { out.u[n] = gl.getUniformLocation(p, n); });
    attrs.forEach((n) => { out.a[n] = gl.getAttribLocation(p, n); });
    return out;
  };

  const FLUID = program(FLUID_VS, FLUID_FS,
    ['uTime', 'uAspect', 'uDim', 'uBoot', 'uMorph', 'uShiftX', 'uMouseN', 'uColA', 'uColB'], ['aClip']);
  const GLASS = program(GLASS_VS, GLASS_FS,
    ['uTime', 'uYaw', 'uPitch', 'uMouse', 'uProj', 'uCol', 'uMix'], ['aPos', 'aNorm']);
  if (!FLUID || !GLASS) { document.documentElement.classList.add('no-gl'); return; }

  const makeBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return b;
  };
  const quadBuf = makeBuf([-1, -1, 3, -1, -1, 3]);
  const fillBuf = makeBuf(fillVerts);

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);

  const FOV = 50 * Math.PI / 180, NEAR = 0.1, FAR = 20;
  let aspect = 1, halfH = Math.tan(FOV / 2) * 3.05;
  const proj = new Float32Array(16);
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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
  };
  resize();
  window.addEventListener('resize', resize);

  /* ══════════════ STATE + API (unchanged contract) ══════════════ */
  const state = {
    morph: 0, scrollMorph: 0,
    override: null, overCurrent: 5, overMix: 0,
    dim: 1, dimTarget: 1, shiftX: 0, shiftXTarget: 0,
    boot: 0, bootTarget: 0,
    mouse: [0, -10], mouseTarget: [0, -10],
    mouseN: [0, -2], mouseNTarget: [0, -2],
    colA: [0.384, 0.851, 1.0], colB: [0.384, 0.851, 1.0],
    colATarget: [0.384, 0.851, 1.0], colBTarget: [0.384, 0.851, 1.0],
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  window.EGGL = {
    boot() { state.bootTarget = 1; },
    setMorph(m) { state.scrollMorph = Math.max(0, Math.min(4, m)); },
    setOverride(s) { state.override = s == null ? null : Math.max(5, Math.min(8, s)); },
    setMouse(nx, ny) {
      state.mouseTarget[0] = nx * halfH * aspect;
      state.mouseTarget[1] = ny * halfH;
      state.mouseNTarget[0] = nx;
      state.mouseNTarget[1] = ny;
    },
    setComposition(dim, shiftX) {
      state.dimTarget = dim;
      state.shiftXTarget = shiftX;
    },
    setColors(a, b) { state.colATarget = hex(a); state.colBTarget = hex(b); },
  };

  /* ══════════════ RENDER LOOP ══════════════ */
  const lerp = (a, b, t) => a + (b - a) * t;
  let raf = 0;
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    const time = t * 0.001;
    state.morph = lerp(state.morph, state.scrollMorph, 0.06);

    const want = state.override;
    if (want != null && want !== state.overCurrent && state.overMix > 0.04) {
      state.overMix = lerp(state.overMix, 0, 0.2);
    } else if (want != null) {
      state.overCurrent = want;
      state.overMix = lerp(state.overMix, 1, 0.08);
    } else {
      state.overMix = lerp(state.overMix, 0, 0.07);
    }
    const dimGoal = want != null ? 0.45 : state.dimTarget;
    state.dim = lerp(state.dim, dimGoal, 0.05);
    state.shiftX = lerp(state.shiftX, want != null ? 0 : state.shiftXTarget, 0.05);
    state.boot = lerp(state.boot, state.bootTarget, 0.03);
    state.mouse[0] = lerp(state.mouse[0], state.mouseTarget[0], 0.12);
    state.mouse[1] = lerp(state.mouse[1], state.mouseTarget[1], 0.12);
    state.mouseN[0] = lerp(state.mouseN[0], state.mouseNTarget[0], 0.12);
    state.mouseN[1] = lerp(state.mouseN[1], state.mouseNTarget[1], 0.12);
    for (let i = 0; i < 3; i++) {
      state.colA[i] = lerp(state.colA[i], state.colATarget[i], 0.04);
      state.colB[i] = lerp(state.colB[i], state.colBTarget[i], 0.04);
    }

    gl.clear(gl.COLOR_BUFFER_BIT);

    /* 1 — fluid background */
    gl.useProgram(FLUID.prog);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(FLUID.u.uTime, time);
    gl.uniform1f(FLUID.u.uAspect, aspect);
    gl.uniform1f(FLUID.u.uDim, state.dim);
    gl.uniform1f(FLUID.u.uBoot, state.boot);
    gl.uniform1f(FLUID.u.uMorph, state.morph);
    gl.uniform1f(FLUID.u.uShiftX, state.shiftX);
    gl.uniform2f(FLUID.u.uMouseN, state.mouseN[0], state.mouseN[1]);
    gl.uniform3fv(FLUID.u.uColA, state.colA);
    gl.uniform3fv(FLUID.u.uColB, state.colB);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(FLUID.a.aClip);
    gl.vertexAttribPointer(FLUID.a.aClip, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(FLUID.a.aClip);

    /* 2 — liquid-glass solid, when held */
    if (state.overMix > 0.01) {
      const mesh = meshes[Math.round(state.overCurrent) - 5] || meshes[0];
      gl.useProgram(GLASS.prog);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform1f(GLASS.u.uTime, time);
      gl.uniform1f(GLASS.u.uYaw, state.mouse[0] * 0.09);
      gl.uniform1f(GLASS.u.uPitch, -state.mouse[1] * 0.07);
      gl.uniform2f(GLASS.u.uMouse, state.mouse[0], state.mouse[1]);
      gl.uniformMatrix4fv(GLASS.u.uProj, false, proj);
      gl.uniform3fv(GLASS.u.uCol, state.colA);
      gl.uniform1f(GLASS.u.uMix, state.overMix * state.boot);
      gl.bindBuffer(gl.ARRAY_BUFFER, fillBuf);
      gl.enableVertexAttribArray(GLASS.a.aPos);
      gl.vertexAttribPointer(GLASS.a.aPos, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(GLASS.a.aNorm);
      gl.vertexAttribPointer(GLASS.a.aNorm, 3, gl.FLOAT, false, 24, 12);
      gl.drawArrays(gl.TRIANGLES, mesh.f0, mesh.fn);
      gl.disableVertexAttribArray(GLASS.a.aPos);
      gl.disableVertexAttribArray(GLASS.a.aNorm);
    }
  };
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else raf = requestAnimationFrame(frame);
  });
})();
