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

   Intro choreography, all rendered live in-engine: a tessellated seed
   crystal spins behind the preloader counter; when the count completes
   its facets SPLIT apart and the freed pieces become the swarm, which
   swirls into the gear and locks with a flash. Scroll retargets every
   particle and dips the swarm along a downward path between sections —
   it streams to its next station instead of morphing in place. Feature
   edges of every model carry concentrated, brighter particles so each
   machine reads at a glance. The cursor makes the swarm CONVERGE: under
   the pointer the springs stiffen and the form snaps crisp and bright.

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
    const bright = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const [p, n, b] = items[i];
      pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      nor[i * 3] = n[0]; nor[i * 3 + 1] = n[1]; nor[i * 3 + 2] = n[2];
      bright[i] = b || 0;
    }
    const norBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nor, gl.STATIC_DRAW);
    return { pos, norBuf, bright };
  }

  // concentrated line of luminous particles — the feature edges that make
  // a model read at a glance
  const linePrim = (a, b, w, br = 0.6, jit = 0.013) => ({
    A: w,
    fn: () => {
      const t = rnd(), j = () => (rnd() - 0.5) * jit;
      const p = [a[0] + (b[0] - a[0]) * t + j(), a[1] + (b[1] - a[1]) * t + j(),
        a[2] + (b[2] - a[2]) * t + j()];
      const l = Math.hypot(p[0], p[1], p[2]) || 1;
      return [p, [p[0] / l, p[1] / l, p[2] / l], br];
    },
  });
  const rimPrim = (c, r, w, br = 0.6, jit = 0.013) => ({
    A: w,
    fn: () => {
      const a = rnd() * TAU, j = () => (rnd() - 0.5) * jit;
      return [[c[0] + Math.cos(a) * r + j(), c[1] + j(), c[2] + Math.sin(a) * r + j()],
        [Math.cos(a), 0, Math.sin(a)], br];
    },
  });
  const rectEdges = (y, x0, z0, x1, z1, w, br) => [
    linePrim([x0, y, z0], [x1, y, z0], w, br), linePrim([x1, y, z0], [x1, y, z1], w, br),
    linePrim([x1, y, z1], [x0, y, z1], w, br), linePrim([x0, y, z1], [x0, y, z0], w, br),
  ];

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
      ...[1, -1].flatMap((s) => [
        { // tooth profile outline on each face
          A: 1.1,
          fn: () => {
            const a = rnd() * TAU, r = Rt(a) + (rnd() - 0.5) * 0.012;
            return [[Math.cos(a) * r, s * HH, Math.sin(a) * r], [0, s, 0], 0.6];
          },
        },
        rimPrim([0, s * HH, 0], HOLE, 0.5, 0.6),
      ]),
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
          0.035 + rnd() * 0.11, zr + (rnd() - 0.5) * 0.04], [0, 1, 0], 0.4];
      },
    });
    prims.push(...rectEdges(0.04, -0.80, -0.55, 0.80, 0.55, 0.45, 0.6));   // pcb outline
    prims.push(...rectEdges(0.14, -0.05, -0.15, 0.29, 0.19, 0.22, 0.55)); // mcu outline
    return makeShape(prims);
  }

  /* ── 2 · wing — tapered, swept NACA 0012 ───────────────────────────── */
  function shapeWing() {
    const NACA = (x) => 0.6 * (0.2969 * Math.sqrt(Math.max(x, 0)) - 0.126 * x
      - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);
    const pt = (s, xc, side) => {
      const chord = 0.92 * (1 - 0.3 * Math.abs(s));
      const sweep = 0.24 * Math.abs(s);
      return [s * 1.16, side * NACA(xc) * chord, (xc - 0.42) * chord + sweep];
    };
    const surf = (side) => ({
      A: 2.2,
      fn: () => {
        const s = rnd() * 2 - 1, xc = rnd();
        const slope = (NACA(Math.min(xc + 0.01, 1)) - NACA(Math.max(xc - 0.01, 0))) / 0.02;
        const nl = Math.hypot(slope, 1);
        return [pt(s, xc, side), [0, side / nl, -side * slope / nl]];
      },
    });
    const spanEdge = (xc, w) => ({ // leading / trailing edge across the span
      A: w,
      fn: () => {
        const s = rnd() * 2 - 1, j = () => (rnd() - 0.5) * 0.012;
        const p = pt(s, xc, 1); p[0] += j(); p[1] += j(); p[2] += j();
        return [p, [0, 0, xc < 0.5 ? -1 : 1], 0.65];
      },
    });
    const rib = (s, w) => ({ // profile loop at a span station
      A: w,
      fn: () => {
        const xc = rnd(), side = rnd() < 0.5 ? 1 : -1, j = () => (rnd() - 0.5) * 0.010;
        const p = pt(s, xc, side); p[0] += j(); p[1] += j(); p[2] += j();
        return [p, [0, side, 0], 0.6];
      },
    });
    return makeShape([
      surf(1), surf(-1),
      spanEdge(0.001, 0.85), spanEdge(1, 0.7),
      rib(-1, 0.5), rib(-0.5, 0.4), rib(0, 0.4), rib(0.5, 0.4), rib(1, 0.5),
    ]);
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
      // feature edges — deck outline, wall tops, goal mouths, penny rim
      ...rectEdges(0.045, -1.0, -0.68, 1.0, 0.68, 0.55, 0.65),
      linePrim([-1.0, 0.20, -0.645], [1.0, 0.20, -0.645], 0.55, 0.65),
      linePrim([-1.0, 0.20, 0.645], [1.0, 0.20, 0.645], 0.55, 0.65),
      ...[-0.965, 0.965].flatMap((x) => [
        linePrim([x, 0.20, -0.64], [x, 0.20, -0.26], 0.28, 0.65),
        linePrim([x, 0.20, 0.26], [x, 0.20, 0.64], 0.28, 0.65),
      ]),
      linePrim([0, 0.055, -0.6], [0, 0.055, 0.6], 0.4, 0.55),
      rimPrim([0.34, 0.085, 0.17], 0.115, 0.4, 0.7),
    ];
    return makeShape(prims);
  }

  /* ── 4 · lego brick — 2×4 with 8 studs ─────────────────────────────── */
  function shapeBrick() {
    const prims = [...boxPrims([0, 0.14, 0], [1.0, 0.28, 0.5])];
    for (const x of [-0.75, -0.25, 0.25, 0.75]) for (const z of [-0.25, 0.25]) {
      prims.push(...cylPrims([x, 0.49, z], 0.155, 0.14, true, false));
      prims.push(rimPrim([x, 0.56, z], 0.155, 0.32, 0.7));   // stud rims
    }
    // brick edges — the silhouette that says LEGO
    prims.push(...rectEdges(0.42, -1.0, -0.5, 1.0, 0.5, 0.5, 0.65));
    prims.push(...rectEdges(-0.14, -1.0, -0.5, 1.0, 0.5, 0.35, 0.5));
    for (const x of [-1.0, 1.0]) for (const z of [-0.5, 0.5]) {
      prims.push(linePrim([x, -0.14, z], [x, 0.42, z], 0.18, 0.6));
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

  const SHAPES = [
    shapeGear(), shapeArduino(), shapeWing(),
    shapeBoard(), shapeBrick(), shapeGlobe(), shapePadlock(),
  ];

  /* ── the seed crystal — a tessellated icosphere that hangs behind the
     preloader, then SPLITS: its facets fly apart and the freed particles
     become the swarm ─────────────────────────────────────────────────── */
  const CRYSTAL = (() => {
    const t = (1 + Math.sqrt(5)) / 2;
    const nm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
    const verts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
      [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map(nm);
    const F = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
      [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
      [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
    const mid = (a, b) => nm([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]);
    const data = [];
    const BARY = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (const [i, j, k] of F) {
      const A = verts[i], B = verts[j], C = verts[k];
      const ab = mid(A, B), bc = mid(B, C), ca = mid(C, A);
      for (const tris of [[A, ab, ca], [B, bc, ab], [C, ca, bc], [ab, bc, ca]]) {
        const n = nm([
          tris[0][0] + tris[1][0] + tris[2][0],
          tris[0][1] + tris[1][1] + tris[2][1],
          tris[0][2] + tris[1][2] + tris[2][2]]);
        const fr = rnd();
        tris.forEach((v, vi) => data.push(v[0], v[1], v[2], n[0], n[1], n[2], ...BARY[vi], fr));
      }
    }
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    return { buf, count: data.length / 10 };
  })();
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
    // hot or edge-bright particles also run a little bigger
    gl_PointSize = clamp((uSize / -pv.z) * (1.0 + min(aPos.w, 1.3) * 0.45), 1.0, 16.0);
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
    gl_FragColor = vec4(col * soft * uDim * uBoot * 0.50, 1.0);
  }`;

  const derivExt = gl.getExtension('OES_standard_derivatives');

  const CR_VS = `
  precision mediump float;
  attribute vec3 aPos, aNor, aBary;
  attribute float aRand;
  uniform float uRotY, uRotX, uScale, uSplit, uAspect;
  varying vec3 vNor, vBary;
  varying float vRand;
  void main() {
    vec3 pos = aPos + aNor * uSplit * (1.4 + aRand * 1.1);   // facets fly apart
    float cy = cos(uRotY), sy = sin(uRotY), cx = cos(uRotX), sx = sin(uRotX);
    mat3 R = mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx)
           * mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
    vec3 pv = R * (pos * uScale) + vec3(0.0, -0.05, -2.55);
    vNor = R * aNor; vBary = aBary; vRand = aRand;
    const float F = 2.3, zn = 0.5, zf = 12.0;
    gl_Position = vec4(pv.x * F / uAspect, pv.y * F,
      (-pv.z * (zf + zn) - 2.0 * zf * zn) / (zf - zn), -pv.z);
  }`;

  const CR_FS = `
  ${derivExt ? '#extension GL_OES_standard_derivatives : enable' : ''}
  precision mediump float;
  uniform vec3 uColA, uColB;
  uniform float uSplit, uPre, uTime;
  varying vec3 vNor, vBary;
  varying float vRand;
  void main() {
    vec3 Nn = normalize(vNor);
    float lit = 0.30 + 0.70 * max(dot(Nn, normalize(vec3(0.45, 0.75, 0.55))), 0.0);
    ${derivExt
      ? 'vec3 dB = fwidth(vBary); vec3 a3 = smoothstep(vec3(0.0), dB * 1.5, vBary);'
      : 'vec3 a3 = smoothstep(vec3(0.0), vec3(0.05), vBary);'}
    float wire = 1.0 - min(min(a3.x, a3.y), a3.z);
    float glint = 0.55 + 0.45 * sin(uTime * 2.1 + vRand * 9.0);
    vec3 col = uColA * lit * 0.16
      + mix(uColA, uColB, 0.5) * wire * glint * 0.9;
    gl_FragColor = vec4(col * (1.0 - uSplit) * uPre, 1.0);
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

  let PBG, PPT, PCR;
  try { PBG = program(BG_VS, BG_FS); PPT = program(PT_VS, PT_FS); PCR = program(CR_VS, CR_FS); }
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
    mode: 'pre',                          // pre (crystal) → intro (split, form) → run
    introT: 0, flash: 0, preFade: 0,
    boot: 0.0, settle: 0,                 // settle: 0→1 after a retarget
    cur: 0, morph: 0, morphC: 0, override: null,
    dim: 1, dimC: 1, shiftX: 0, shiftXC: 0,
    pitchC: 0.45,
    mx: 0, my: 0, mxC: 0, myC: 0,
    colA: hex('#62d9ff'), colB: hex('#e8f4ff'),
    colAC: hex('#62d9ff'), colBC: hex('#e8f4ff'),
    dolly: 1.12,
  };

  window.EGGL = {
    boot() {
      if (S.mode !== 'pre') return;
      S.mode = 'intro'; S.introT = 0;
      // the swarm is born ON the crystal's surface, bursting outward —
      // the facets split and these are the pieces
      for (let i = 0; i < N; i++) {
        const a = rnd() * TAU, c = rnd() * 2 - 1, s = Math.sqrt(1 - c * c);
        const dx = Math.cos(a) * s, dy = c, dz = Math.sin(a) * s;
        const r = 0.40 + rnd() * 0.06;
        P[i * 3] = dx * r; P[i * 3 + 1] = dy * r; P[i * 3 + 2] = dz * r;
        const sp = 2.1 + rnd() * 1.7;
        V[i * 3] = dx * sp - dz * 1.3;
        V[i * 3 + 1] = dy * sp + (rnd() - 0.5) * 0.5;
        V[i * 3 + 2] = dz * sp + dx * 1.3;
      }
    },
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

    /* ── choreography: crystal → split into the swarm → gear → run ── */
    let T, norBuf, swirl, dollyGoal, bootGoal, pitchGoal;
    let burst = false;
    if (S.mode === 'pre') {
      // the seed crystal spins behind the counter; no particles yet
      S.preFade = Math.min(1, S.preFade + dt * 1.4);
      T = SHAPES[0].pos; norBuf = SHAPES[0].norBuf;
      swirl = 0; dollyGoal = 1.12; bootGoal = 0.6; pitchGoal = 0.45;
    } else if (S.mode === 'intro') {
      S.introT += dt; bootGoal = 1;
      T = SHAPES[0].pos; norBuf = SHAPES[0].norBuf; pitchGoal = PITCH[0];
      if (S.introT < 0.55) {            // beat 1 — the crystal splits, pieces fly
        burst = true; swirl = 0.4; dollyGoal = 1.22;
      } else {                          // beat 2 — the debris swirls into the gear
        swirl = Math.max(0, 3.6 * (1 - (S.introT - 0.55) / 1.35));
        dollyGoal = 1.0;
      }
      if (S.introT >= 1.95) {           // lock-in — flash, hand over to scroll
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
    S.morphC = lerp(S.morphC, S.morph, 0.08);
    // the path: between sections the swarm dips down and travels, instead
    // of morphing in place — scroll and it streams to its next station
    const dipY = S.mode === 'run'
      ? -0.62 * Math.sin(Math.PI * (S.morphC - Math.floor(S.morphC)))
      : 0;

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

    // ── spring simulation (skipped while the crystal holds the stage) ──
    if (S.mode !== 'pre') {
      const kMul = burst ? 0.04 : 1;              // during the split: ballistic
      const damp = burst ? 1.1 : 5.2, R2 = 0.20;  // cursor radius² (~0.45)
      const BR = SHAPES[S.cur].bright;
      for (let i = 0; i < N; i++) {
        const i3 = i * 3, i4 = i * 4;
        const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
        const dx = T[i3] - px, dy = T[i3 + 1] + dipY - py, dz = T[i3 + 2] - pz;
        const cx = px - mvx, cy = py - mvy, cz = pz - mvz;
        const cr2 = cx * cx + cy * cy + cz * cz;
        let prox = 0;
        if (cr2 < R2) prox = 1 - cr2 / R2;
        // under the cursor the swarm CONVERGES into the form — stiffer
        // springs and heavier damping snap it crisp where you point
        const k = STIFF[i] * kMul * (1 + prox * 5.0);
        const dampL = damp * (1 + prox * 1.6);
        const ax = dx * k - V[i3] * dampL - dz * swirl;
        const ay = dy * k - V[i3 + 1] * dampL;
        const az = dz * k - V[i3 + 2] * dampL + dx * swirl;
        const vx = V[i3] + ax * dt, vy = V[i3 + 1] + ay * dt, vz = V[i3 + 2] + az * dt;
        V[i3] = vx; V[i3 + 1] = vy; V[i3 + 2] = vz;
        OUT[i4] = P[i3] = px + vx * dt;
        OUT[i4 + 1] = P[i3 + 1] = py + vy * dt;
        OUT[i4 + 2] = P[i3 + 2] = pz + vz * dt;
        const sp2 = vx * vx + vy * vy + vz * vz;
        OUT[i4 + 3] = Math.min(1.4, sp2 * 0.45) + prox * 0.9 + BR[i] * 0.5;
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

    // the seed crystal — spinning whole, or mid-split
    if (S.mode === 'pre' || (S.mode === 'intro' && S.introT < 0.55)) {
      const split = S.mode === 'pre' ? 0 : S.introT / 0.55;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(PCR.p);
      PCR.f('uRotY', rotY); PCR.f('uRotX', rotX);
      PCR.f('uScale', scale * 0.42);
      PCR.f('uSplit', split * split * (3 - 2 * split));
      PCR.f('uPre', S.preFade); PCR.f('uTime', time);
      PCR.f('uAspect', aspect);
      PCR.v3('uColA', S.colAC[0], S.colAC[1], S.colAC[2]);
      PCR.v3('uColB', S.colBC[0], S.colBC[1], S.colBC[2]);
      gl.bindBuffer(gl.ARRAY_BUFFER, CRYSTAL.buf);
      const cl = [
        [PCR.a('aPos'), 3, 0], [PCR.a('aNor'), 3, 12],
        [PCR.a('aBary'), 3, 24], [PCR.a('aRand'), 1, 36],
      ];
      for (const [l, sz, off] of cl) {
        if (l < 0) continue;
        gl.enableVertexAttribArray(l);
        gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 40, off);
      }
      gl.drawArrays(gl.TRIANGLES, 0, CRYSTAL.count);
      for (const [l] of cl) if (l >= 0) gl.disableVertexAttribArray(l);
    }

    if (S.mode !== 'pre' && S.boot > 0.01) {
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
