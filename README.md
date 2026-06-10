# EG/v3 — Eric Gorokhovsky, Maker Portfolio

My maker portfolio as a Science & Engineering Learning Community (SELC) student at
Glenbrook South High School — rebuilt from scratch, version 3.

**Live site:** https://ericgorokhovsky2009.github.io/

The background is a **hand-written WebGL engine** with two layers: a liquid-glass
field (water-caustic refraction in a fragment shader) that flows behind the page and
changes pattern and color per section as you scroll, and four **tessellated 3D models
built triangle by triangle in code** — hover a project and a wireframe airfoil,
penny-hockey board, Lego brick, or EG monogram assembles with facets catching a
moving light. No Three.js, no GSAP, no frameworks — every line is mine.

## Sections

- **School Projects** — the SELC builds: the wind tunnel, penny hockey, the Lego
  football field, and this website itself
- **Personal** — under construction; personal builds land here next
- **Field Log** — journal entries from the program

## Engineering notes

| Module | File | What it does |
|--------|------|--------------|
| Liquid-glass + tessellation engine | `js/gl.js` | Raw WebGL — caustic refraction shader + 4 hand-built wireframe meshes |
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
