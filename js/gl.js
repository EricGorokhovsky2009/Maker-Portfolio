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

   Intro choreography, all rendered live in-engine: while the counter
   runs, the swarm assembles a PID CONTROL-LOOP DIAGRAM — input line
   splitting into three PHYSICAL blocks labeled P / I / D that converge
   on a summing junction, each block in its own color. When the count
   completes, each block redraws itself as the GRAPH of its own math,
   penned left to right: P a step (output jumps with input, instantly),
   I a ramp whose underside fills in (the accumulated area), D a response
   curve (the trend, read ahead) — then every stream swirls into the
   gear, locking with a flash. Scroll retargets every particle
   and dips the swarm along a downward path between sections — it streams
   to its next station instead of morphing in place. Feature edges of
   every model carry concentrated, brighter particles so each machine
   reads at a glance. The cursor makes the swarm CONVERGE: under the
   pointer the springs stiffen and the form snaps crisp and bright.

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
    const bright = new Float32Array(N), grp = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const [p, n, b, g] = items[i];
      pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2];
      nor[i * 3] = n[0]; nor[i * 3 + 1] = n[1]; nor[i * 3 + 2] = n[2];
      bright[i] = b || 0; grp[i] = g || 0;
    }
    const norBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
    gl.bufferData(gl.ARRAY_BUFFER, nor, gl.STATIC_DRAW);
    return { pos, norBuf, bright, grp };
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
    // straight constant-chord airfoil — the test article in the tunnel —
    // with streamlines of flow bending over and under it
    const SPAN = 0.95, CH = 1.05;
    const pt = (s, xc, side) => [s * SPAN, side * NACA(xc) * CH, (xc - 0.45) * CH];
    const surf = (side) => ({
      A: 2.0,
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
    const stream = (sx, h, side, w) => ({ // a flow line arcing past the foil
      A: w,
      fn: () => {
        const z = -1.05 + rnd() * 2.1, j = () => (rnd() - 0.5) * 0.014;
        const bump = Math.exp(-(z * z) / 0.32) * 0.13;
        return [[sx + j(), side * (h + bump) + j(), z + j()], [0, side, 0], 0.45];
      },
    });
    const prims = [
      surf(1), surf(-1),
      spanEdge(0.001, 0.85), spanEdge(1, 0.7),
      rib(-1, 0.5), rib(-0.5, 0.4), rib(0, 0.4), rib(0.5, 0.4), rib(1, 0.5),
    ];
    for (const sx of [-0.55, 0, 0.55]) for (const h of [0.16, 0.30]) {
      prims.push(stream(sx, h, 1, 0.22), stream(sx, h, -1, 0.22));
    }
    return makeShape(prims);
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

  /* ── 7 · chemistry flask — the Maker Faire 2026 test station ───────── */
  function shapeFlask() {
    const prims = [
      { // conical body
        A: 2.4,
        fn: () => {
          const t = rnd(), a = rnd() * TAU;
          const y = -0.70 + t * 0.95, r = 0.62 - 0.46 * t;
          const nl = Math.hypot(0.95, 0.46);
          return [[Math.cos(a) * r, y, Math.sin(a) * r],
            [Math.cos(a) * 0.95 / nl, 0.46 / nl, Math.sin(a) * 0.95 / nl]];
        },
      },
      { // neck
        A: 0.5,
        fn: () => {
          const a = rnd() * TAU;
          return [[Math.cos(a) * 0.16, 0.25 + rnd() * 0.45, Math.sin(a) * 0.16],
            [Math.cos(a), 0, Math.sin(a)]];
        },
      },
      { // base
        A: 1.0,
        fn: () => {
          const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.60;
          return [[Math.cos(a) * r, -0.72, Math.sin(a) * r], [0, -1, 0]];
        },
      },
      { // liquid surface
        A: 0.8,
        fn: () => {
          const a = rnd() * TAU, r = Math.sqrt(rnd()) * 0.40;
          return [[Math.cos(a) * r, -0.25, Math.sin(a) * r], [0, 1, 0], 0.25];
        },
      },
      { // bubbles rising in the liquid
        A: 0.3,
        fn: () => {
          const y = -0.66 + rnd() * 0.38;
          const rmax = (0.62 - 0.46 * ((y + 0.70) / 0.95)) * 0.85;
          const a = rnd() * TAU, r = Math.sqrt(rnd()) * rmax;
          return [[Math.cos(a) * r, y, Math.sin(a) * r], [0, 1, 0], 0.5];
        },
      },
      rimPrim([0, -0.72, 0], 0.61, 0.5, 0.65),   // base rim
      rimPrim([0, -0.25, 0], 0.40, 0.45, 0.7),   // liquid line
      rimPrim([0, 0.25, 0], 0.16, 0.25, 0.6),    // shoulder
      rimPrim([0, 0.72, 0], 0.19, 0.4, 0.7),     // mouth lip
    ];
    return makeShape(prims);
  }

  const SHAPES = [
    shapeGear(), shapeArduino(), shapeWing(),
    shapeBoard(), shapeBrick(), shapeGlobe(), shapePadlock(), shapeFlask(),
  ];

  /* ── the PID block diagram — the swarm's opening formation ──────────
     input ─→ split rail ─→ P / I / D blocks ─→ summing junction ─→ out.
     Block + label particles carry a group tag (1=P, 2=I, 3=D): when the
     diagram dissolves into the gear, each branch leaves in character —
     P breaks away instantly, I pools before committing, D zips ahead. */
  const DIAGRAM = (() => {
    const glyph = (ch) => {
      const G = 44, cv = document.createElement('canvas');
      cv.width = G; cv.height = G;
      const c2 = cv.getContext('2d', { willReadFrequently: true });
      c2.fillStyle = '#000'; c2.fillRect(0, 0, G, G);
      c2.fillStyle = '#fff';
      c2.font = `900 ${Math.round(G * 0.82)}px "Arial Black", Arial, sans-serif`;
      c2.textAlign = 'center'; c2.textBaseline = 'middle';
      c2.fillText(ch, G / 2, G * 0.54);
      const img = c2.getImageData(0, 0, G, G).data;
      const pts = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
        if (img[(j * G + i) * 4] > 120) pts.push([(i + 0.5) / G - 0.5, 0.5 - (j + 0.5) / G]);
      }
      return pts;
    };
    const NORM = [0, 0, 1];
    const seg = (a, b, w, br, g, z0 = 0, zj = 0.05) => ({
      A: w,
      fn: () => {
        const t = rnd(), j = () => (rnd() - 0.5) * 0.012;
        return [[a[0] + (b[0] - a[0]) * t + j(), a[1] + (b[1] - a[1]) * t + j(),
          z0 + (rnd() - 0.5) * zj], NORM, br, g];
      },
    });
    // a PHYSICAL block — solid faces, thickness, a bright front outline
    const block = (cx, cy, g) => {
      const h = 0.27, d = 0.07;
      return [
        { A: 1.0, fn: () => [[cx + (rnd() * 2 - 1) * h, cy + (rnd() * 2 - 1) * h, d + (rnd() - 0.5) * 0.012], [0, 0, 1], 0.16, g] },
        { A: 0.5, fn: () => [[cx + (rnd() * 2 - 1) * h, cy + (rnd() * 2 - 1) * h, -d + (rnd() - 0.5) * 0.012], [0, 0, -1], 0.12, g] },
        { A: 0.35, fn: () => { const s = rnd() < 0.5 ? 1 : -1; return [[cx + (rnd() * 2 - 1) * h, cy + s * h, (rnd() * 2 - 1) * d], [0, s, 0], 0.3, g]; } },
        { A: 0.35, fn: () => { const s = rnd() < 0.5 ? 1 : -1; return [[cx + s * h, cy + (rnd() * 2 - 1) * h, (rnd() * 2 - 1) * d], [s, 0, 0], 0.3, g]; } },
        seg([cx - h, cy - h], [cx + h, cy - h], 0.25, 0.62, g, d, 0.012),
        seg([cx + h, cy - h], [cx + h, cy + h], 0.25, 0.62, g, d, 0.012),
        seg([cx + h, cy + h], [cx - h, cy + h], 0.25, 0.62, g, d, 0.012),
        seg([cx - h, cy + h], [cx - h, cy - h], 0.25, 0.62, g, d, 0.012),
      ];
    };
    const letter = (ch, cx, cy, s, w, g) => {
      const pts = glyph(ch);
      return {
        A: w,
        fn: () => {
          const p = pts[Math.floor(rnd() * pts.length)];
          const j = () => (rnd() - 0.5) * 0.016;
          return [[cx + p[0] * s + j(), cy + p[1] * s + j(), 0.082 + j()], NORM, 0.5, g];
        },
      };
    };
    const ring = (cx, cy, r, w, br) => ({
      A: w,
      fn: () => {
        const a = rnd() * TAU, j = () => (rnd() - 0.5) * 0.012;
        return [[cx + Math.cos(a) * r + j(), cy + Math.sin(a) * r + j(),
          (rnd() - 0.5) * 0.05], NORM, br, 0];
      },
    });
    // P, I, D SIDE BY SIDE so all three transformations play in view:
    // feed rail across the top, a drop into each block, collection rail
    // below, summing junction, output
    const BX = [-0.95, 0, 0.95];
    const prims = [
      seg([-1.7, 0.55], [0.95, 0.55], 0.95, 0.58, 0),         // feed rail
      seg([-0.95, -0.55], [0.95, -0.55], 0.6, 0.55, 0),       // collection rail
      seg([0, -0.55], [0, -0.61], 0.12, 0.5, 0),              // into the junction
    ];
    'PID'.split('').forEach((ch, bi) => {
      const x = BX[bi], g = bi + 1;
      prims.push(seg([x, 0.55], [x, 0.29], 0.22, 0.5, 0));    // drop in
      prims.push(...block(x, 0, g));                          // the physical block
      prims.push(letter(ch, x, 0, 0.38, 2.6, g));             // the label
      prims.push(seg([x, -0.29], [x, -0.55], 0.22, 0.5, 0));  // drop out
    });
    prims.push(ring(0, -0.79, 0.17, 0.9, 0.65));              // summing junction
    prims.push(seg([0.18, -0.79], [1.6, -0.79], 0.45, 0.6, 0)); // output
    return makeShape(prims);
  })();
  const grpBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, grpBuf);
  gl.bufferData(gl.ARRAY_BUFFER, DIAGRAM.grp, gl.STATIC_DRAW);

  // intermediate targets for the dissolve beat: every block redraws as
  // the GRAPH of its own behavior — P a step (output jumps with the
  // input, instantly), I a ramp whose underside FILLS (the accumulated
  // area), D a response curve (the trend, read ahead). Each has axes.
  const PEN0 = [0, -1.48, -0.53, 0.55];   // graph zone left edge per branch
  const PENW = [0, 1.18, 1.19, 1.30];     // pen sweep width (gates the draw)
  const DISSOLVE = DIAGRAM.pos.slice();
  for (let i = 0; i < N; i++) {
    const g = DIAGRAM.grp[i];
    if (!g) continue;
    const zone = [null, [-1.48, 1.05], [-0.53, 1.06], [0.55, 1.17]][g];
    const x0 = zone[0], w = zone[1];
    const i3 = i * 3, j = () => (rnd() - 0.5) * 0.016;
    const r = rnd();
    let x, y;
    if (r < 0.10) { x = x0 + rnd() * w; y = -0.30; }          // x axis
    else if (r < 0.18) { x = x0; y = -0.30 + rnd() * 1.0; }   // y axis
    else if (g === 1) {
      // P — the step: low shelf, instant vertical jump, high shelf
      if (rnd() < 0.16) { x = x0 + 0.42 * w; y = -0.23 + rnd() * 0.63; }
      else { const t = rnd(); x = x0 + t * w; y = t < 0.42 ? -0.23 : 0.40; }
    } else if (g === 2) {
      // I — the ramp, and the area beneath it accumulating
      const t = rnd();
      x = x0 + t * w;
      y = rnd() < 0.42
        ? -0.30 + t * 0.78                 // the ramp line
        : -0.30 + rnd() * t * 0.78;        // the area filling under it
    } else {
      // D — the response curve
      const t = rnd();
      x = x0 + t * w;
      y = -0.30 + 0.92 * (1 - Math.exp(-3.4 * t));
    }
    DISSOLVE[i3] = x + j(); DISSOLVE[i3 + 1] = y + j();
    DISSOLVE[i3 + 2] = j() * 2;
  }

  /* ══════════════ SOLID TESSELLATION — the hover reveal ════════════════
     Every shape also exists as a mesh of small triangles. Under the
     cursor that local area renders SOLID — lit facets with tessellation
     lines — and melts back to particles as the cursor moves on.        */
  const MESHES = (() => {
    const tri = (o, a, b, c) => {
      let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
      let ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      let nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      o.push(a[0], a[1], a[2], nx, ny, nz, 1, 0, 0,
        b[0], b[1], b[2], nx, ny, nz, 0, 1, 0,
        c[0], c[1], c[2], nx, ny, nz, 0, 0, 1);
    };
    const patch = (o, P, nu, nv) => {
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = P(i / nu, j / nv), b = P((i + 1) / nu, j / nv);
        const c = P((i + 1) / nu, (j + 1) / nv), d = P(i / nu, (j + 1) / nv);
        tri(o, a, b, c); tri(o, a, c, d);
      }
    };
    const quad = (o, A, B, C, D, nu, nv) => patch(o, (u, v) => [
      (A[0] * (1 - u) + B[0] * u) * (1 - v) + (D[0] * (1 - u) + C[0] * u) * v,
      (A[1] * (1 - u) + B[1] * u) * (1 - v) + (D[1] * (1 - u) + C[1] * u) * v,
      (A[2] * (1 - u) + B[2] * u) * (1 - v) + (D[2] * (1 - u) + C[2] * u) * v], nu, nv);
    const box = (o, x0, y0, z0, x1, y1, z1, nx, ny, nz) => {
      quad(o, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], nx, nz);
      quad(o, [x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], nx, nz);
      quad(o, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], nx, ny);
      quad(o, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], nx, ny);
      quad(o, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], nz, ny);
      quad(o, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], nz, ny);
    };
    const lathe = (o, cx, cy, cz, prof, seg) => {
      for (let s = 0; s < seg; s++) {
        const a0 = (s / seg) * TAU, a1 = ((s + 1) / seg) * TAU;
        const p = (a, r, y) => [cx + Math.cos(a) * r, cy + y, cz + Math.sin(a) * r];
        for (let k = 0; k < prof.length - 1; k++) {
          const [r0, y0] = prof[k], [r1, y1] = prof[k + 1];
          tri(o, p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y1));
          tri(o, p(a0, r0, y0), p(a1, r1, y1), p(a0, r1, y1));
        }
      }
    };
    const build = (fn) => {
      const o = [];
      fn(o);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(o), gl.STATIC_DRAW);
      return { buf, count: o.length / 9 };
    };
    const NACA = (x) => 0.6 * (0.2969 * Math.sqrt(Math.max(x, 0)) - 0.126 * x
      - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4);

    return [
      build((o) => { // 0 gear
        const R0 = 0.74, T = 0.17, HOLE = 0.26, HH = 0.13, TEETH = 10, SEG = 150;
        const Rt = (a) => R0 + T * Math.max(-1, Math.min(1, Math.sin(a * TEETH) * 2.6));
        for (let s = 0; s < SEG; s++) {
          const a0 = (s / SEG) * TAU, a1 = ((s + 1) / SEG) * TAU;
          const r0 = Rt(a0), r1 = Rt(a1);
          const p = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
          tri(o, p(a0, r0, -HH), p(a1, r1, -HH), p(a1, r1, HH));
          tri(o, p(a0, r0, -HH), p(a1, r1, HH), p(a0, r0, HH));
          for (const y of [HH, -HH]) {
            const q = (a, r) => [Math.cos(a) * r, y, Math.sin(a) * r];
            const m0 = (HOLE + r0) / 2, m1 = (HOLE + r1) / 2;
            tri(o, q(a0, HOLE), q(a1, HOLE), q(a1, m1)); tri(o, q(a0, HOLE), q(a1, m1), q(a0, m0));
            tri(o, q(a0, m0), q(a1, m1), q(a1, r1)); tri(o, q(a0, m0), q(a1, r1), q(a0, r0));
          }
          tri(o, p(a0, HOLE, -HH), p(a1, HOLE, -HH), p(a1, HOLE, HH));
          tri(o, p(a0, HOLE, -HH), p(a1, HOLE, HH), p(a0, HOLE, HH));
        }
      }),
      build((o) => { // 1 arduino
        box(o, -0.80, -0.035, -0.55, 0.80, 0.035, 0.55, 18, 1, 12);
        box(o, -0.05, 0.035, -0.15, 0.29, 0.135, 0.19, 5, 2, 5);
        box(o, -0.83, 0.035, -0.30, -0.57, 0.162, -0.06, 4, 2, 4);
        box(o, 0.47, 0.035, 0.25, 0.57, 0.135, 0.35, 2, 2, 2);
        box(o, 0.47, 0.035, 0.07, 0.57, 0.135, 0.17, 2, 2, 2);
      }),
      build((o) => { // 2 wing
        const SPAN = 0.95, CH = 1.05;
        for (const side of [1, -1]) {
          patch(o, (u, v) => [(v * 2 - 1) * SPAN, side * NACA(u) * CH, (u - 0.45) * CH], 30, 16);
        }
        for (const s of [-1, 1]) {
          patch(o, (u, v) => [s * SPAN, (v * 2 - 1) * NACA(u) * CH, (u - 0.45) * CH], 30, 3);
        }
      }),
      build((o) => { // 3 penny board
        box(o, -1.0, -0.06, -0.68, 1.0, 0.05, 0.68, 20, 1, 14);
        box(o, -1.0, 0.05, -0.68, 1.0, 0.20, -0.61, 16, 2, 1);
        box(o, -1.0, 0.05, 0.61, 1.0, 0.20, 0.68, 16, 2, 1);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          box(o, sx > 0 ? 0.93 : -1.0, 0.05, sz > 0 ? 0.26 : -0.64,
            sx > 0 ? 1.0 : -0.93, 0.20, sz > 0 ? 0.64 : -0.26, 1, 2, 4);
        }
        box(o, -0.014, 0.05, -0.61, 0.014, 0.062, 0.61, 1, 1, 10);
        lathe(o, 0.34, 0.06, 0.17, [[0.115, 0], [0.115, 0.04], [0, 0.04]], 22);
      }),
      build((o) => { // 4 lego brick
        box(o, -1.0, -0.14, -0.5, 1.0, 0.42, 0.5, 18, 5, 9);
        for (const x of [-0.75, -0.25, 0.25, 0.75]) for (const z of [-0.25, 0.25]) {
          lathe(o, x, 0.42, z, [[0.155, 0], [0.155, 0.14], [0, 0.14]], 16);
        }
      }),
      build((o) => { // 5 globe
        const R = 0.88, prof = [];
        for (let k = 0; k <= 16; k++) {
          const th = (k / 16) * Math.PI;
          prof.push([R * Math.sin(th), R * Math.cos(th)]);
        }
        lathe(o, 0, 0, 0, prof, 26);
      }),
      build((o) => { // 6 padlock
        box(o, -0.50, -0.72, -0.17, 0.50, 0.12, 0.17, 10, 8, 4);
        const R = 0.30, t = 0.07;
        patch(o, (u, v) => {
          const th = -0.5 + u * (Math.PI + 1.0), ph = v * TAU;
          return [Math.cos(th) * (R + t * Math.cos(ph)),
            0.12 + Math.sin(th) * (R + t * Math.cos(ph)), t * Math.sin(ph)];
        }, 28, 9);
      }),
      build((o) => { // 7 chemistry flask
        lathe(o, 0, 0, 0, [
          [0, -0.72], [0.60, -0.72], [0.62, -0.68], [0.16, 0.25],
          [0.16, 0.70], [0.20, 0.72], [0.16, 0.735],
        ], 30);
        lathe(o, 0, 0, 0, [[0, -0.25], [0.40, -0.25]], 24);
      }),
    ];
  })();
  // presentation pitch per shape — how far it tips toward the camera
  const PITCH = [0.52, 0.55, 0.40, 0.62, 0.50, 0.16, 0.10, 0.12];
  const SECTION_SHAPE = [0, 1, 2, 6, 0];          // per scroll section
  const OVERRIDE_SHAPE = { 5: 2, 6: 3, 7: 4, 8: 5, 9: 7 }; // per hovered project
  const INTRO_A = 2.4;                            // beat 1 length: the transformations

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
  attribute float aGrp;   // 0 none · 1 P · 2 I · 3 D
  uniform float uRotY, uRotX, uScale, uShiftX, uAspect, uSize;
  varying vec3 vNor;
  varying float vGlow, vFade, vGrp;
  void main() {
    vGrp = aGrp;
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
  uniform float uDim, uBoot, uFlash, uPid;
  varying vec3 vNor;
  varying float vGlow, vFade, vGrp;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float d2 = dot(q, q);
    if (d2 > 1.0) discard;
    float soft = exp(-d2 * 3.4);
    vec3 Nn = normalize(vNor);
    float lit = 0.22 + 0.78 * max(dot(Nn, normalize(vec3(0.45, 0.75, 0.55))), 0.0);
    vec3 col = mix(uColA * 0.5, mix(uColA, vec3(1.0), 0.42), lit) * vFade;
    if (uPid > 0.001 && vGrp > 0.5) {
      // the three control branches run their own colors while the
      // diagram holds and as its streams fly to the gear
      vec3 pc = vGrp < 1.5 ? vec3(1.0, 0.42, 0.30)
              : vGrp < 2.5 ? vec3(0.38, 0.95, 0.55)
              : vec3(0.55, 0.58, 1.0);
      col = mix(col, pc * (0.45 + lit * 0.75), uPid);
    }
    col += uColB * vGlow;
    col += (uColB * 0.6 + uColA * 0.4) * uFlash;    // the lock-in pulse
    gl_FragColor = vec4(col * soft * uDim * uBoot * 0.50, 1.0);
  }`;

  const derivExt = gl.getExtension('OES_standard_derivatives');

  const MESH_VS = `
  precision mediump float;
  attribute vec3 aPos, aNor, aBary;
  uniform float uRotY, uRotX, uScale, uShiftX, uAspect, uDipY, uMaskR;
  uniform vec2 uMouseN;
  varying vec3 vNor, vBary;
  varying float vMask;
  void main() {
    vec3 pos = aPos + vec3(0.0, uDipY, 0.0);
    float cy = cos(uRotY), sy = sin(uRotY), cx = cos(uRotX), sx = sin(uRotX);
    mat3 R = mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx)
           * mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
    vec3 pv = R * (pos * uScale) + vec3(uShiftX, -0.05, -2.55);
    vNor = R * aNor; vBary = aBary;
    const float F = 2.3, zn = 0.5, zf = 12.0;
    gl_Position = vec4(pv.x * F / uAspect, pv.y * F,
      (-pv.z * (zf + zn) - 2.0 * zf * zn) / (zf - zn), -pv.z);
    // mask in SCREEN space so the solid patch sits exactly on the cursor
    vec2 scr = vec2(gl_Position.x / gl_Position.w * uAspect, gl_Position.y / gl_Position.w);
    vec2 m = vec2(uMouseN.x * uAspect, uMouseN.y);
    vMask = 1.0 - smoothstep(uMaskR * 0.5, uMaskR, distance(scr, m));
  }`;

  const MESH_FS = `
  ${derivExt ? '#extension GL_OES_standard_derivatives : enable' : ''}
  precision mediump float;
  uniform vec3 uColA, uColB;
  uniform float uDim, uBoot;
  varying vec3 vNor, vBary;
  varying float vMask;
  void main() {
    if (vMask < 0.012) discard;
    vec3 N = normalize(vNor);
    float lit = 0.3 + 0.7 * abs(dot(N, normalize(vec3(0.45, 0.75, 0.55))));
    ${derivExt
      ? 'vec3 dB = fwidth(vBary); vec3 a3 = smoothstep(vec3(0.0), dB * 1.4, vBary);'
      : 'vec3 a3 = smoothstep(vec3(0.0), vec3(0.06), vBary);'}
    float wire = 1.0 - min(min(a3.x, a3.y), a3.z);
    // fully solid facets, tessellation lines on top
    vec3 col = uColA * lit * 0.42
      + mix(uColA, uColB, 0.5) * wire * (0.5 + 0.5 * lit);
    gl_FragColor = vec4(col * vMask * uDim * uBoot, 1.0);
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
      v2: (n, a, b) => { const l = loc(n); if (l) gl.uniform2f(l, a, b); },
      v3: (n, a, b, c) => { const l = loc(n); if (l) gl.uniform3f(l, a, b, c); },
      a: (n) => gl.getAttribLocation(p, n),
    };
  }

  let PBG, PPT, PMS;
  try { PBG = program(BG_VS, BG_FS); PPT = program(PT_VS, PT_FS); PMS = program(MESH_VS, MESH_FS); }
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
    mode: 'pre',                          // pre (PID diagram) → intro (dissolve) → run
    introT: 0, flash: 0, spin: 0,
    boot: 0.0, settle: 0,                 // settle: 0→1 after a retarget
    cur: 0, morph: 0, morphC: 0, override: null,
    dim: 1, dimC: 1, shiftX: 0, shiftXC: 0,
    pitchC: 0,
    mx: 0, my: 0, mxC: 0, myC: 0,
    colA: hex('#62d9ff'), colB: hex('#e8f4ff'),
    colAC: hex('#62d9ff'), colBC: hex('#e8f4ff'),
    dolly: 0.85,
  };

  window.EGGL = {
    pause(value) { S.paused = value; },
    _diagram: DIAGRAM, _dissolve: DISSOLVE,   // exposed for layout checks
    boot() {
      if (S.mode !== 'pre') return;
      S.mode = 'intro'; S.introT = 0;   // the diagram dissolves into the gear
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
    if (document.hidden || S.paused) { last = now; return; }
    const dt = Math.min((now - last) / 1000, 0.033);
    last = now;
    const time = now / 1000;
    const aspect = W / H || 1;

    /* ── choreography: PID diagram → branch streams → gear → run ── */
    let T, norBuf, swirl, dollyGoal, bootGoal, pitchGoal;
    if (S.mode === 'pre') {
      // the swarm assembles the control-loop diagram behind the counter
      T = DIAGRAM.pos; norBuf = DIAGRAM.norBuf;
      swirl = 0; dollyGoal = 0.85; bootGoal = 0.8; pitchGoal = 0;
    } else if (S.mode === 'intro') {
      S.introT += dt; bootGoal = 1;
      if (S.introT < INTRO_A) {
        // beat 1 — the three objects transform where they stand:
        // P rises and bursts, I drips, D redraws itself as a graph
        T = DISSOLVE; norBuf = DIAGRAM.norBuf;
        swirl = 0; dollyGoal = 0.85; pitchGoal = 0;
      } else {
        // beat 2 — every stream swirls into the gear
        T = SHAPES[0].pos; norBuf = SHAPES[0].norBuf; pitchGoal = PITCH[0];
        swirl = Math.max(0, 3.2 * (1 - (S.introT - INTRO_A) / 1.8));
        dollyGoal = 1.0;
      }
      if (!S.sentStreams && S.introT >= INTRO_A) {
        S.sentStreams = true;           // graphs done — captions can go
        try { dispatchEvent(new Event('eggl:streams')); } catch (e) { /* ok */ }
      }
      if (S.introT >= 4.6) {            // lock-in — flash, hand over to scroll
        S.mode = 'run'; S.flash = 1; S.cur = 0; S.settle = 0.5;
        try { dispatchEvent(new Event('eggl:locked')); } catch (e) { /* ok */ }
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

    // the diagram holds face-on with a gentle sway; spin starts at zero
    // the moment the streams leave, so there's no jump
    const holding = S.mode === 'pre' || (S.mode === 'intro' && S.introT < INTRO_A);
    if (!holding) S.spin += dt * 0.22;
    const rotY = (holding ? Math.sin(time * 0.5) * 0.05 : S.spin) + S.mxC * 0.35;
    const rotX = S.pitchC - S.myC * 0.22;
    const scale = 0.78 * S.dolly;
    const pid = S.mode === 'pre' ? 1
      : S.mode === 'intro' ? Math.max(0, 1 - Math.max(0, S.introT - INTRO_A) / 1.4) : 0;

    // cursor → object space (undo shift, scale, then rotations)
    let mvx = (S.mxC * aspect * 2.55) / 2.3 - S.shiftXC * 0.55;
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
    {
      // intro beat 1: scripted, per-branch physical transformations.
      // intro beat 2: P breaks away hard, D zips ahead, I follows.
      const intro = S.mode === 'intro';
      const tA = S.introT;
      const phaseA = intro && tA < INTRO_A;
      const KG = phaseA ? [1, 3.0, 2.2, 2.6]
        : intro ? [1, 1.7, 1.1, 2.4] : [1, 1, 1, 1];
      const DG = [1, 1, 1, intro ? 0.72 : 1];
      const GRP = DIAGRAM.grp;
      const damp = 5.2, R2 = 0.20;                // cursor radius² (~0.45)
      const BR = S.mode === 'pre' ? DIAGRAM.bright : SHAPES[S.cur].bright;
      for (let i = 0; i < N; i++) {
        const i3 = i * 3, i4 = i * 4;
        const px = P[i3], py = P[i3 + 1], pz = P[i3 + 2];
        const cx = px - mvx, cy = py - mvy, cz = pz - mvz;
        const cr2 = cx * cx + cy * cy + cz * cz;
        let prox = 0;
        if (cr2 < R2) prox = 1 - cr2 / R2;
        const g = GRP[i];
        // under the cursor the swarm CONVERGES into the form — stiffer
        // springs and heavier damping snap it crisp where you point
        let k = STIFF[i] * KG[g] * (1 + prox * 5.0);
        const dampL = damp * DG[g] * (1 + prox * 1.6);
        let tx = T[i3], ty = T[i3 + 1] + dipY, tz = T[i3 + 2];
        if (phaseA && g > 0) {
          // every graph DRAWS left → right like a pen plotter; points
          // ahead of the pen wait in their block until the trace arrives
          if (tx > PEN0[g] + (tA / INTRO_A) * PENW[g]) {
            tx = DIAGRAM.pos[i3]; ty = DIAGRAM.pos[i3 + 1]; tz = DIAGRAM.pos[i3 + 2];
          }
        }
        const dx = tx - px, dy = ty - py, dz = tz - pz;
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

    if (S.boot > 0.01) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);               // additive — the swarm glows
      gl.useProgram(PPT.p);
      PPT.f('uRotY', rotY); PPT.f('uRotX', rotX);
      PPT.f('uScale', scale); PPT.f('uShiftX', S.shiftXC * 0.55);
      PPT.f('uAspect', aspect); PPT.f('uSize', S.size);
      PPT.f('uDim', 0.35 + 0.65 * S.dimC); PPT.f('uBoot', S.boot);
      PPT.f('uFlash', S.flash); PPT.f('uPid', pid);
      PPT.v3('uColA', S.colAC[0], S.colAC[1], S.colAC[2]);
      PPT.v3('uColB', S.colBC[0], S.colBC[1], S.colBC[2]);
      const aP = PPT.a('aPos'), aN = PPT.a('aNor'), aG = PPT.a('aGrp');
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.enableVertexAttribArray(aP);
      gl.vertexAttribPointer(aP, 4, gl.FLOAT, false, 16, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, norBuf);
      gl.enableVertexAttribArray(aN);
      gl.vertexAttribPointer(aN, 3, gl.FLOAT, false, 0, 0);
      if (aG >= 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, grpBuf);
        gl.enableVertexAttribArray(aG);
        gl.vertexAttribPointer(aG, 1, gl.FLOAT, false, 0, 0);
      }
      gl.drawArrays(gl.POINTS, 0, N);
      gl.disableVertexAttribArray(aP);
      gl.disableVertexAttribArray(aN);
      if (aG >= 0) gl.disableVertexAttribArray(aG);

      // the solid tessellation under the cursor — only once the swarm
      // has settled into a shape; melts away as the cursor moves on
      if (S.mode === 'run' && S.settle > 0.55) {
        const mesh = MESHES[S.cur];
        gl.useProgram(PMS.p);
        PMS.f('uRotY', rotY); PMS.f('uRotX', rotX);
        PMS.f('uScale', scale); PMS.f('uShiftX', S.shiftXC * 0.55);
        PMS.f('uAspect', aspect); PMS.f('uDipY', dipY);
        PMS.f('uMaskR', 0.36);
        PMS.v2('uMouseN', S.mxC, S.myC);
        PMS.f('uDim', 0.35 + 0.65 * S.dimC); PMS.f('uBoot', S.boot);
        PMS.v3('uColA', S.colAC[0], S.colAC[1], S.colAC[2]);
        PMS.v3('uColB', S.colBC[0], S.colBC[1], S.colBC[2]);
        gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buf);
        const ml = [[PMS.a('aPos'), 3, 0], [PMS.a('aNor'), 3, 12], [PMS.a('aBary'), 3, 24]];
        for (const [l, sz, off] of ml) {
          if (l < 0) continue;
          gl.enableVertexAttribArray(l);
          gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 36, off);
        }
        gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
        for (const [l] of ml) if (l >= 0) gl.disableVertexAttribArray(l);
      }
    }
  }
  requestAnimationFrame(frame);
})();
