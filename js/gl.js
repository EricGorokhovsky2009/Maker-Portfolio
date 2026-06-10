/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — LIQUID GLASS + TESSELLATION ENGINE
   Raw WebGL, no libraries. Two layers:
     1. A liquid-glass field — water-caustic refraction computed per pixel,
        flowing behind the page; pattern scale, drift and tint follow the
        scroll so every section reads differently. No particles.
     2. Tessellated solids — hover a project and a triangulated wireframe
        of that machine (airfoil / penny board / Lego brick / EG monogram)
        forms, facets catching a moving light, edges glowing near the
        cursor. The cursor tilts the object rigidly; nothing distorts.
   app.js feeds morph/override/colors through the same EGGL API as before.
   (Engine lineage: particles 920a0cb · smoke bg 76ff992 · glass solids 56584fa.)
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const canvas = document.getElementById('gl');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!canvas || reduced) { document.documentElement.classList.add('no-gl'); return; }

  const gl = canvas.getContext('webgl', { antialias: true, alpha: true, powerPreference: 'high-performance' });
  if (!gl) { document.documentElement.classList.add('no-gl'); return; }

  const rnd = (() => {            // deterministic, so reloads look identical
    let s = 1234567;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
  })();
  const TAU = Math.PI * 2;

  /* ══════════════ MESH BUILDING — triangle soup + edge lines ══════════ */
  const fillVerts = [];   // x y z  nx ny nz  rand   (7 floats)
  const lineVerts = [];   // x y z  rand              (4 floats)
  const meshes = [];      // {f0, fn, l0, ln} vertex ranges per shape

  const pushEdge = (a, b, fr) => {
    lineVerts.push(a[0], a[1], a[2], fr, b[0], b[1], b[2], fr);
  };
  const pushTri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    const fr = rnd();
    for (const v of [a, b, c]) fillVerts.push(v[0], v[1], v[2], nx, ny, nz, fr);
    pushEdge(a, b, fr); pushEdge(b, c, fr); pushEdge(c, a, fr);
  };
  const pushQuad = (a, b, c, d) => { pushTri(a, b, c); pushTri(a, c, d); };
  const beginMesh = () => ({ f0: fillVerts.length / 7, l0: lineVerts.length / 4 });
  const endMesh = (m) => {
    meshes.push({
      f0: m.f0, fn: fillVerts.length / 7 - m.f0,
      l0: m.l0, ln: lineVerts.length / 4 - m.l0,
    });
  };
  const cylinder = (cx, cy, z0, z1, r, seg) => {  // axis along z
    let prev = null;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * TAU;
      const p = [cx + Math.cos(th) * r, cy + Math.sin(th) * r];
      if (prev) {
        pushQuad([prev[0], prev[1], z0], [p[0], p[1], z0], [p[0], p[1], z1], [prev[0], prev[1], z1]);
        pushTri([cx, cy, z1], [prev[0], prev[1], z1], [p[0], p[1], z1]);
      }
      prev = p;
    }
  };

  /* — 0 · airfoil in a wind stream — */
  (() => {
    const m = beginMesh();
    const naca = (t) =>
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 5 * 0.12 * 2.3;
    const SEG = 16, ring = [];
    for (let i = 0; i <= SEG; i++) { const t = i / SEG; ring.push([-1.15 + 2.3 * t, naca(t)]); }
    for (let i = SEG - 1; i > 0; i--) { const t = i / SEG; ring.push([-1.15 + 2.3 * t, -naca(t)]); }
    const M = ring.length, z0 = -0.5, z1 = 0.5;
    for (let i = 0; i < M; i++) {
      const a = ring[i], b = ring[(i + 1) % M];
      pushQuad([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]);
      pushTri([0, 0, z0], [b[0], b[1], z0], [a[0], a[1], z0]);   // caps
      pushTri([0, 0, z1], [a[0], a[1], z1], [b[0], b[1], z1]);
    }
    for (const lane of [-0.72, -0.45, 0.45, 0.72]) {            // streamlines
      const fr = rnd(); let prev = null;
      for (let i = 0; i <= 26; i++) {
        const x = -1.7 + (i / 26) * 3.4;
        const y = lane + Math.exp(-x * x * 1.1) * 0.26 * Math.sign(lane);
        const p = [x, y, (lane > 0.5 || lane < -0.5) ? 0.25 : -0.25];
        if (prev) pushEdge(prev, p, fr);
        prev = p;
      }
    }
    endMesh(m);
  })();

  /* — 1 · penny hockey board — */
  (() => {
    const m = beginMesh();
    const W = 1.3, H = 0.8, WALL = 0.2;
    const NX = 8, NY = 5;
    for (let i = 0; i < NX; i++) {                               // playing surface
      for (let j = 0; j < NY; j++) {
        const x0 = -W + (i / NX) * 2 * W, x1 = -W + ((i + 1) / NX) * 2 * W;
        const y0 = -H + (j / NY) * 2 * H, y1 = -H + ((j + 1) / NY) * 2 * H;
        pushQuad([x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]);
      }
    }
    const wall = (ax, ay, bx, by) => {                           // perimeter walls
      for (let i = 0; i < 8; i++) {
        const t0 = i / 8, t1 = (i + 1) / 8;
        const p0 = [ax + (bx - ax) * t0, ay + (by - ay) * t0];
        const p1 = [ax + (bx - ax) * t1, ay + (by - ay) * t1];
        pushQuad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], WALL], [p0[0], p0[1], WALL]);
      }
    };
    wall(-W, -H, W, -H); wall(W, -H, W, H); wall(W, H, -W, H); wall(-W, H, -W, -H);
    cylinder(0.5, 0.16, 0, 0.09, 0.26, 12);                      // the penny
    const frC = rnd();                                           // center line
    for (let i = 0; i < 8; i++) {
      pushEdge([0, -H + (i / 8) * 2 * H, 0.01], [0, -H + ((i + 0.7) / 8) * 2 * H, 0.01], frC);
    }
    endMesh(m);
  })();

  /* — 2 · 2×4 Lego brick — */
  (() => {
    const m = beginMesh();
    const L = 1.1, Hh = 0.36, Wd = 0.55;
    const gridFace = (o, du, dv, nu, nv) => {                    // o + u*du + v*dv
      for (let i = 0; i < nu; i++) {
        for (let j = 0; j < nv; j++) {
          const p = (u, v) => [
            o[0] + du[0] * u + dv[0] * v,
            o[1] + du[1] * u + dv[1] * v,
            o[2] + du[2] * u + dv[2] * v,
          ];
          pushQuad(p(i / nu, j / nv), p((i + 1) / nu, j / nv), p((i + 1) / nu, (j + 1) / nv), p(i / nu, (j + 1) / nv));
        }
      }
    };
    gridFace([-L, Hh, -Wd], [2 * L, 0, 0], [0, 0, 2 * Wd], 8, 4);     // top
    gridFace([-L, -Hh, -Wd], [0, 0, 2 * Wd], [2 * L, 0, 0], 4, 8);    // bottom
    gridFace([-L, -Hh, Wd], [2 * L, 0, 0], [0, 2 * Hh, 0], 8, 2);     // front
    gridFace([-L, -Hh, -Wd], [0, 2 * Hh, 0], [2 * L, 0, 0], 2, 8);    // back
    gridFace([L, -Hh, -Wd], [0, 2 * Hh, 0], [0, 0, 2 * Wd], 2, 2);    // +x end
    gridFace([-L, -Hh, -Wd], [0, 0, 2 * Wd], [0, 2 * Hh, 0], 2, 2);   // -x end
    for (const sx of [-0.825, -0.275, 0.275, 0.825]) {                // studs (axis y)
      for (const sz of [-0.275, 0.275]) {
        let prev = null;
        for (let i = 0; i <= 8; i++) {
          const th = (i / 8) * TAU;
          const p = [sx + Math.cos(th) * 0.17, sz + Math.sin(th) * 0.17];
          if (prev) {
            pushQuad([prev[0], Hh, prev[1]], [p[0], Hh, p[1]], [p[0], Hh + 0.17, p[1]], [prev[0], Hh + 0.17, prev[1]]);
            pushTri([sx, Hh + 0.17, sz], [prev[0], Hh + 0.17, prev[1]], [p[0], Hh + 0.17, p[1]]);
          }
          prev = p;
        }
      }
    }
    endMesh(m);
  })();

  /* — 3 · EG monogram, tessellated from a 2D canvas sample — */
  (() => {
    const m = beginMesh();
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
      inside = (x, y) => {   // world coords → glyph alpha
        const px = Math.round((x / 3.1 + 0.5) * 320);
        const py = Math.round((0.5 - y / 1.55) * 160);
        if (px < 0 || px >= 320 || py < 0 || py >= 160) return false;
        return d[(py * 320 + px) * 4 + 3] > 120;
      };
    } catch (e) { inside = null; }
    if (inside) {
      const COLS = 40, ROWS = 20, X0 = -1.55, Y0 = -0.78, CW = 3.1 / COLS, CH = 1.56 / ROWS;
      const vert = [];                                            // jittered grid, stable per vertex
      for (let j = 0; j <= ROWS; j++) {
        for (let i = 0; i <= COLS; i++) {
          vert.push([
            X0 + i * CW + (rnd() - 0.5) * CW * 0.45,
            Y0 + j * CH + (rnd() - 0.5) * CH * 0.45,
            (rnd() - 0.5) * 0.05,
          ]);
        }
      }
      const V = (i, j) => vert[j * (COLS + 1) + i];
      for (let j = 0; j < ROWS; j++) {
        for (let i = 0; i < COLS; i++) {
          const cx = X0 + (i + 0.5) * CW, cy = Y0 + (j + 0.5) * CH;
          if (!inside(cx, cy)) continue;
          pushTri(V(i, j), V(i + 1, j), V(i + 1, j + 1));
          pushTri(V(i, j), V(i + 1, j + 1), V(i, j + 1));
        }
      }
    } else {
      cylinder(0, 0, -0.1, 0.1, 1.0, 24);                        // fallback ring
    }
    endMesh(m);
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
  void main() {
    /* liquid glass: light refracting through a slow water surface.
       Pattern scale, drift and color all follow scroll (uMorph).
       The -250 offset keeps p away from the 1/length singularity. */
    vec2 uv01 = vec2(vUv.x * uAspect, vUv.y) * 0.5 + 0.5;
    uv01.x -= uShiftX * 0.06;
    float scale = 0.85 + uMorph * 0.16;
    vec2 p = mod(uv01 * 6.28318 * scale, 6.28318) - 250.0;
    vec2 i = p;
    float c = 1.0;
    const float inten = 0.005;
    float t0 = uTime * 0.32 + 23.0 + uMorph * 4.0;
    for (int n = 0; n < 4; n++) {
      float t = t0 * (1.0 - 3.5 / float(n + 1));
      i = p + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
      c += 1.0 / length(vec2(p.x / (sin(i.x + t) / inten), p.y / (cos(i.y + t) / inten)));
    }
    c /= 4.0;
    c = 1.17 - pow(c, 1.4);
    float caustic = clamp(pow(abs(c), 8.0), 0.0, 1.0);   /* sharp glass lines */
    float body = clamp(pow(abs(c), 3.0), 0.0, 1.0) * 0.12;  /* watery interior */
    vec2 uvc = vec2(vUv.x * uAspect, vUv.y);
    vec2 muv = vec2(uMouseN.x * uAspect, uMouseN.y);
    float glow = exp(-dot(uvc - muv, uvc - muv) * 1.1);
    vec3 col = mix(uColA, uColB, clamp(caustic * 0.9, 0.0, 1.0));
    col = col * (caustic * (0.38 + glow * 0.5) + body);
    col *= uDim * uBoot;
    gl_FragColor = vec4(col, 1.0);
  }`;

  const MESH_TRANSFORM = `
  precision mediump float;
  uniform float uTime, uYaw, uPitch;
  uniform vec2 uMouse;
  uniform mat4 uProj;
  vec3 spinP(vec3 p) {
    float ang = sin(uTime * 0.24) * 0.16 + uYaw;
    float c = cos(ang), s = sin(ang);
    p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
    float tx = 0.22 + uPitch;
    float ct = cos(tx), st = sin(tx);
    return vec3(p.x, p.y * ct - p.z * st, p.y * st + p.z * ct);
  }`;

  const FILL_VS = MESH_TRANSFORM + `
  attribute vec3 aPos; attribute vec3 aNorm; attribute float aRand;
  varying float vShade, vGlow, vRand;
  void main() {
    vec3 p = spinP(aPos);
    vec3 n = normalize(spinP(aNorm));
    vec3 mv = p + vec3(0.0, 0.0, -3.05);
    float dist = length(mv.xy - uMouse);
    vGlow = exp(-dist * dist * 2.6);
    vec3 L = normalize(vec3(cos(uTime * 0.5), 0.65, sin(uTime * 0.5) + 0.7));
    vShade = 0.3 + 0.7 * max(dot(n, L), 0.0);
    vRand = aRand;
    gl_Position = uProj * vec4(mv, 1.0);
  }`;

  const FILL_FS = `
  precision mediump float;
  uniform vec3 uCol; uniform float uMix, uTime;
  varying float vShade, vGlow, vRand;
  void main() {
    float shimmer = 0.5 + 0.5 * sin(uTime * 1.7 + vRand * 40.0);
    float a = uMix * (0.045 + 0.085 * vShade * shimmer + 0.2 * vGlow);
    vec3 col = uCol * (0.5 + 0.5 * vShade) + vec3(0.9) * vGlow * 0.35;
    gl_FragColor = vec4(col, a);
  }`;

  const LINE_VS = MESH_TRANSFORM + `
  attribute vec3 aPos; attribute float aRand;
  varying float vGlow, vRand;
  void main() {
    vec3 p = spinP(aPos);
    vec3 mv = p + vec3(0.0, 0.0, -3.05);
    float dist = length(mv.xy - uMouse);
    vGlow = exp(-dist * dist * 2.6);
    vRand = aRand;
    gl_Position = uProj * vec4(mv, 1.0);
  }`;

  const LINE_FS = `
  precision mediump float;
  uniform vec3 uCol; uniform float uMix, uTime;
  varying float vGlow, vRand;
  void main() {
    float shimmer = 0.5 + 0.5 * sin(uTime * 2.1 + vRand * 40.0);
    float a = uMix * (0.16 + 0.2 * shimmer + 0.5 * vGlow);
    vec3 col = mix(uCol, vec3(1.0), vGlow * 0.55 + 0.12);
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
  const FILL = program(FILL_VS, FILL_FS,
    ['uTime', 'uYaw', 'uPitch', 'uMouse', 'uProj', 'uCol', 'uMix'], ['aPos', 'aNorm', 'aRand']);
  const LINE = program(LINE_VS, LINE_FS,
    ['uTime', 'uYaw', 'uPitch', 'uMouse', 'uProj', 'uCol', 'uMix'], ['aPos', 'aRand']);
  if (!FLUID || !FILL || !LINE) { document.documentElement.classList.add('no-gl'); return; }

  const makeBuf = (data) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return b;
  };
  const quadBuf = makeBuf([-1, -1, 3, -1, -1, 3]);
  const fillBuf = makeBuf(fillVerts);
  const lineBuf = makeBuf(lineVerts);

  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.clearColor(0, 0, 0, 0);

  /* projection + resize */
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

    /* override state machine: dissolve, swap target, reform */
    const want = state.override;
    if (want != null && want !== state.overCurrent && state.overMix > 0.04) {
      state.overMix = lerp(state.overMix, 0, 0.2);
    } else if (want != null) {
      state.overCurrent = want;
      state.overMix = lerp(state.overMix, 1, 0.08);
    } else {
      state.overMix = lerp(state.overMix, 0, 0.07);
    }
    const dimGoal = want != null ? 0.5 : state.dimTarget;   // fluid recedes under a held solid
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

    /* 2 — tessellated solid, when held */
    if (state.overMix > 0.01) {
      const mesh = meshes[Math.round(state.overCurrent) - 5] || meshes[0];
      const yaw = state.mouse[0] * 0.09;
      const pitch = -state.mouse[1] * 0.07;
      const mixv = state.overMix * state.boot;
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      gl.useProgram(FILL.prog);
      gl.uniform1f(FILL.u.uTime, time);
      gl.uniform1f(FILL.u.uYaw, yaw);
      gl.uniform1f(FILL.u.uPitch, pitch);
      gl.uniform2f(FILL.u.uMouse, state.mouse[0], state.mouse[1]);
      gl.uniformMatrix4fv(FILL.u.uProj, false, proj);
      gl.uniform3fv(FILL.u.uCol, state.colA);
      gl.uniform1f(FILL.u.uMix, mixv);
      gl.bindBuffer(gl.ARRAY_BUFFER, fillBuf);
      gl.enableVertexAttribArray(FILL.a.aPos);
      gl.vertexAttribPointer(FILL.a.aPos, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(FILL.a.aNorm);
      gl.vertexAttribPointer(FILL.a.aNorm, 3, gl.FLOAT, false, 28, 12);
      gl.enableVertexAttribArray(FILL.a.aRand);
      gl.vertexAttribPointer(FILL.a.aRand, 1, gl.FLOAT, false, 28, 24);
      gl.drawArrays(gl.TRIANGLES, mesh.f0, mesh.fn);
      gl.disableVertexAttribArray(FILL.a.aPos);
      gl.disableVertexAttribArray(FILL.a.aNorm);
      gl.disableVertexAttribArray(FILL.a.aRand);

      gl.useProgram(LINE.prog);
      gl.uniform1f(LINE.u.uTime, time);
      gl.uniform1f(LINE.u.uYaw, yaw);
      gl.uniform1f(LINE.u.uPitch, pitch);
      gl.uniform2f(LINE.u.uMouse, state.mouse[0], state.mouse[1]);
      gl.uniformMatrix4fv(LINE.u.uProj, false, proj);
      gl.uniform3fv(LINE.u.uCol, state.colA);
      gl.uniform1f(LINE.u.uMix, mixv);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.enableVertexAttribArray(LINE.a.aPos);
      gl.vertexAttribPointer(LINE.a.aPos, 3, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(LINE.a.aRand);
      gl.vertexAttribPointer(LINE.a.aRand, 1, gl.FLOAT, false, 16, 12);
      gl.drawArrays(gl.LINES, mesh.l0, mesh.ln);
      gl.disableVertexAttribArray(LINE.a.aPos);
      gl.disableVertexAttribArray(LINE.a.aRand);
    }
  };
  raf = requestAnimationFrame(frame);

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else raf = requestAnimationFrame(frame);
  });
})();
