# EG/v3 — Eric Gorokhovsky, Maker Portfolio

My maker portfolio as a Science & Engineering Learning Community (SELC) student at
Glenbrook South High School — rebuilt from scratch, version 3.

**Live site:** https://ericmakes.dev/

Behind the page lives **one swarm of 26,000 particles, spring-simulated on the CPU
every frame** in a hand-written WebGL engine. While the page loads, the swarm forms a
PID control-loop diagram — P, I and D blocks in their own colors — then dissolves it in
character: P breaks away instantly, I pools before committing, D zips ahead, and the
streams converge into a gear. Scroll or hover and every particle gets a new target
and flies — into an Arduino board, an airfoil, the penny hockey board, a Lego brick, a
globe, a padlock, a chemistry flask — **each particle glowing hotter the faster it
moves**, cooling as the machine settles. Park the cursor on a shape and that area
crystallizes into a **solid tessellated surface**, melting back to particles as you
move. All eight shapes are sampled procedurally in code, point by point. No Three.js,
no GSAP, no frameworks — every line is mine.

## Sections

- **School Projects** — the SELC builds: the wind tunnel, penny hockey, the Lego
  football field, and this website itself
- **Personal** — Gradient Deck, a 3D-printed touchscreen handheld with five original games
- **Field Log** — journal entries from the program

## Engineering notes

| Module | File | What it does |
|--------|------|--------------|
| Particle-morph engine | `js/gl.js` | Raw WebGL — 26K-particle spring simulation, 7 procedural shapes, speed-driven glow |
| Interaction layer | `js/app.js` | Inertia scroll, scramble text, split-char reveals, custom cursor, case-study router |
| Design system | `css/style.css` | Dark instrument-panel theme, transform/opacity-only animation |

Rules the build holds itself to:

1. Zero dependencies, zero build step — view-source shows everything
2. All motion runs on the GPU (shaders, `transform`, `opacity`)
3. The canvas halts when the tab hides; loops pause off-screen
4. `prefers-reduced-motion` collapses the whole site into a calm static mode
5. 60fps or it doesn't ship

## Run locally

```sh
python3 -m http.server 4173
```

Then open http://localhost:4173
