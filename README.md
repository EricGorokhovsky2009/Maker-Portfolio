# Eric Gorokhovsky — Maker Portfolio

My digital portfolio as a Science and Engineering Learning Community (SELC) student at
Glenbrook South High School. One page, every project, no frameworks.

**Live site:** see the GitHub Pages link on this repo
**Original blog:** https://ericgorokhovsky.wordpress.com/

## What's on it

- **Maker Faire 2026 — Multi-Purpose Chemistry Test Station** (in progress): magnetic stirrer,
  servo vial pourer, load cell scale, and LCD in one 3D-printed station
- **Wind Tunnel** (Maker Faire 2025): portable aerodynamics demo with live lift/drag readouts
- **Penny Hockey**: laser-engraved plexiglass board game with Arduino scorekeeping
- **Lego Football Field**: 3D-printed, designed in Fusion 360
- **Posts**: my SELC write-ups, from SMART goals to the laser-engraved lantern
- **This Website**: the site itself, documented as a project

## How it's built

Like a parts list:

| Part | File | Job |
|------|------|-----|
| Structure | `index.html` | All content, one page |
| Look & animations | `css/style.css` | Custom animation per project, GPU-only properties |
| Behavior | `js/main.js` | Scroll reveals, scroll-spy, counters, terminal log |

Performance rules I held myself to:

1. Animate only `transform` and `opacity` (compositor-friendly, no layout work)
2. Every looping animation **pauses when it scrolls off-screen** (IntersectionObserver)
3. No scroll listeners except one rAF-throttled progress bar
4. Zero dependencies, zero build step
5. `prefers-reduced-motion` turns everything off

## Run it locally

Any static server works:

```sh
python3 -m http.server 4173
```

Then open http://localhost:4173
