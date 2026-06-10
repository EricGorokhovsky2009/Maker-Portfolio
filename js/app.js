/* ════════════════════════════════════════════════════════════════════════
   EG/v3 — INTERACTION LAYER
   Vanilla JS, zero dependencies. Modules:
     boot sequence · split text · scramble text · virtual inertia scroll
     section tracking → HUD + particle morphs · custom cursor · hover
     previews · case-study overlay with hash routing · mobile menu
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  const html = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia('(pointer: fine)').matches && !('ontouchstart' in window);
  const vscroll = fine && !reduced;
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  if (fine && !reduced) html.classList.add('fine');
  if (vscroll) html.classList.add('vscroll');
  else html.classList.add('native-scroll');

  const wrap = document.getElementById('scroll-wrap');
  const content = document.getElementById('content');
  const sections = [...document.querySelectorAll('.s')];
  const ACCENTS = ['#62d9ff', '#7ae582', '#ffb454', '#b388ff', '#62d9ff'];
  const PSHAPE_ACCENT = { 5: '#62d9ff', 6: '#ffb454', 7: '#f0625d', 8: '#b388ff' };
  /* per-section field presence: full in hero/contact, receded behind copy */
  const DIMS = [1, 0.55, 0.85, 0.6, 1];
  const SHIFTS = [0, 1.05, 0.9, -1.05, 0];

  /* ── age, computed from 2009-09-24 so it never goes stale ───────────── */
  const AGE_WORDS = ['Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen',
    'Eighteen', 'Nineteen', 'Twenty', 'Twenty-one', 'Twenty-two'];
  const now = new Date();
  let age = now.getFullYear() - 2009 - ((now.getMonth() < 8 || (now.getMonth() === 8 && now.getDate() < 24)) ? 1 : 0);
  const ageWord = AGE_WORDS[age - 13] || String(age);
  const ageTitle = document.getElementById('age-title');
  if (ageTitle) ageTitle.textContent = `${ageWord} years old. Builder of working things.`;
  const ageDd = document.getElementById('age-dd');
  if (ageDd) ageDd.textContent = String(age);

  /* ── split text ─────────────────────────────────────────────────────── */
  const offsets = new Map();   // shared parent → running char offset
  document.querySelectorAll('[data-split]').forEach((el) => {
    const text = el.textContent;
    const base = offsets.get(el.parentElement) || 0;
    el.textContent = '';
    [...text].forEach((c, i) => {
      const s = document.createElement('span');
      s.className = 'ch';
      s.style.setProperty('--i', base + i);
      s.textContent = c === ' ' ? ' ' : c;
      el.appendChild(s);
    });
    offsets.set(el.parentElement, base + text.length);
  });
  document.querySelectorAll('[data-split-words]').forEach((el) => {
    const words = el.textContent.split(' ');
    el.textContent = '';
    words.forEach((word, i) => {
      const w = document.createElement('span');
      w.className = 'w';
      const inner = document.createElement('i');
      inner.style.setProperty('--i', i);
      inner.textContent = word;
      w.appendChild(inner);
      el.appendChild(w);
      if (i < words.length - 1) el.appendChild(document.createTextNode(' '));
    });
  });

  /* ── scramble text ──────────────────────────────────────────────────── */
  const GLYPHS = '01<>/—·';
  const scramble = (el, finalText, dur = 600) => {
    if (reduced) { el.textContent = finalText; return; }
    const from = performance.now();
    const len = finalText.length;
    if (el._scr) cancelAnimationFrame(el._scr);
    const tick = (now) => {
      const p = clamp((now - from) / dur, 0, 1);
      let out = '';
      for (let i = 0; i < len; i++) {
        out += i / len < p ? finalText[i]
          : GLYPHS[(Math.random() * GLYPHS.length) | 0];
      }
      el.textContent = out;
      if (p < 1) el._scr = requestAnimationFrame(tick);
    };
    el._scr = requestAnimationFrame(tick);
  };
  document.querySelectorAll('[data-scramble]').forEach((el) => {
    const orig = el.textContent;
    el.addEventListener('pointerenter', () => scramble(el, orig, 450));
  });

  /* ── preloader / boot — quiet counter, then the screen lifts away ───── */
  const pre = document.querySelector('.preloader');
  const preNum = document.querySelector('.pre-num');
  const preLine = document.querySelector('.pre-line span');
  const preStatus = document.querySelector('.pre-status');
  const PRE_MSGS = [
    'PLOTTING CONTROL LOOP…',
    'TUNING P · I · D GAINS…',
    'CHARGING 26,000 PARTICLES…',
    'CLOSING THE LOOP…',
  ];

  const finishBoot = () => {
    pre.classList.add('done');
    document.body.classList.remove('loading');
    if (window.EGGL) window.EGGL.boot();
    // intro choreography: the P/I/D blocks transform for ~0.95s, then the
    // streams swirl in and the gear locks at ~2.6s — the name lands as it
    // snaps into place
    const heroDelay = reduced ? 0 : 2200;
    setTimeout(() => {
      document.querySelectorAll('.s-hero [data-split]').forEach((el) => el.classList.add('in'));
      document.querySelectorAll('.s-hero [data-reveal]').forEach((el) => el.classList.add('in'));
    }, heroDelay);
    startCycles();
    openFromHash();
  };
  if (reduced) {
    pre.classList.add('lift');
    finishBoot();
  } else {
    const t0 = performance.now(), DUR = 2300;
    let msgIdx = -1;
    const tick = (nowT) => {
      const p = clamp((nowT - t0) / DUR, 0, 1);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      let txt = String(Math.floor(eased * 100));
      // an occasional glitched digit while the swarm charges
      if (p < 0.96 && Math.random() < 0.14) {
        txt = txt.slice(0, -1) + GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      preNum.textContent = txt;
      preLine.style.transform = `scaleX(${eased})`;
      const mi = Math.min(PRE_MSGS.length - 1, Math.floor(p * PRE_MSGS.length));
      if (mi !== msgIdx) { msgIdx = mi; preStatus.textContent = PRE_MSGS[mi]; }
      if (p < 1) { requestAnimationFrame(tick); return; }
      preNum.textContent = '100';
      pre.classList.add('lift');
      setTimeout(finishBoot, 380);
    };
    requestAnimationFrame(tick);
  }

  /* vault scrambles cycle forever */
  const startCycles = () => {
    document.querySelectorAll('[data-cycle]').forEach((el, i) => {
      const orig = el.textContent;
      setInterval(() => scramble(el, orig, 900), 3800 + i * 700);
    });
  };

  /* ── layout measurement ─────────────────────────────────────────────── */
  let docH = 0, winH = window.innerHeight;
  let anchors = [];          // scrollY at which each section is centered
  let bounds = [];           // [top, bottom] per section
  const measure = () => {
    winH = window.innerHeight;
    if (vscroll) wrap.style.height = `${content.scrollHeight}px`;
    docH = (vscroll ? content.scrollHeight : document.body.scrollHeight) - winH;
    bounds = sections.map((s) => [s.offsetTop, s.offsetTop + s.offsetHeight]);
    anchors = sections.map((s) =>
      clamp(s.offsetTop + s.offsetHeight / 2 - winH / 2, 0, Math.max(docH, 1)));
  };
  measure();
  if ('ResizeObserver' in window) new ResizeObserver(measure).observe(content);
  window.addEventListener('resize', measure);

  /* ── reveal-on-scroll (rAF-driven so it works with transformed content) */
  let revealables = [
    ...document.querySelectorAll('[data-reveal]:not(.in)'),
    ...document.querySelectorAll('[data-split]:not(.in)'),
    ...document.querySelectorAll('[data-split-words]'),
  ].filter((el) => !el.closest('.menu') && !el.closest('.case-layer'));
  const checkReveals = () => {
    if (!revealables.length) return;
    const limit = winH * 0.92;
    revealables = revealables.filter((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < limit && r.bottom > 0) { el.classList.add('in'); return false; }
      return true;
    });
  };
  if (reduced) revealables.forEach((el) => el.classList.add('in'));

  /* ── HUD + particle feed ────────────────────────────────────────────── */
  const hudIndex = document.getElementById('hud-index');
  const hudName = document.getElementById('hud-name');
  const hudBar = document.getElementById('hud-bar');
  const hudPct = document.getElementById('hud-pct');
  let hudSec = -1;
  const updateHud = (y) => {
    const p = docH > 0 ? clamp(y / docH, 0, 1) : 0;
    hudBar.style.transform = `scaleX(${p})`;
    hudPct.textContent = `${Math.round(p * 100)}%`;
    const mid = y + winH * 0.5;
    let idx = 0;
    for (let i = 0; i < bounds.length; i++) {
      if (mid >= bounds[i][0]) idx = i;
    }
    if (idx !== hudSec) {
      hudSec = idx;
      hudIndex.textContent = String(idx).padStart(2, '0');
      scramble(hudName, sections[idx].dataset.name, 500);
    }
    if (window.EGGL) {
      let m = 0;
      for (let i = 0; i < anchors.length - 1; i++) {
        if (y >= anchors[i]) {
          const span = Math.max(anchors[i + 1] - anchors[i], 1);
          m = i + clamp((y - anchors[i]) / span, 0, 1);
        }
      }
      window.EGGL.setMorph(m);
      const lo = clamp(Math.floor(m), 0, 4);
      const hi = clamp(Math.ceil(m), 0, 4);
      const f = m - lo;
      const wide = window.innerWidth > 900;
      window.EGGL.setComposition(
        DIMS[lo] + (DIMS[hi] - DIMS[lo]) * f,
        wide ? SHIFTS[lo] + (SHIFTS[hi] - SHIFTS[lo]) * f : 0
      );
      if (heldShape() == null) {
        window.EGGL.setColors(ACCENTS[clamp(Math.round(m), 0, 4)], ACCENTS[hi]);
      }
    }
  };

  /* ── cursor + hover preview ─────────────────────────────────────────── */
  const cursor = document.querySelector('.cursor');
  const dot = document.querySelector('.cursor-dot');
  const ringEl = document.querySelector('.cursor-ring');
  const preview = document.querySelector('.preview');
  const previewImg = preview.querySelector('img');
  let mx = innerWidth / 2, my = innerHeight / 2;
  let dx = mx, dy = my, rx = mx, ry = my, px = mx, py = my;

  window.addEventListener('pointermove', (e) => {
    mx = e.clientX; my = e.clientY;
    if (window.EGGL) {
      window.EGGL.setMouse((mx / innerWidth) * 2 - 1, -((my / innerHeight) * 2 - 1));
    }
  }, { passive: true });

  /* hover state → particle override (project rows reshape the field) */
  let hoverShape = null;   // from hovering a project row
  let caseShape = null;    // from an open case study
  const heldShape = () => (caseShape != null ? caseShape : hoverShape);
  const applyShape = () => {
    if (!window.EGGL) return;
    const s = heldShape();
    window.EGGL.setOverride(s);
    if (s != null) window.EGGL.setColors(PSHAPE_ACCENT[s] || '#62d9ff', '#e8f4ff');
  };

  if (fine) {
    document.addEventListener('pointerover', (e) => {
      const link = e.target.closest('a, button, .proj, .log');
      cursor.classList.toggle('is-link', !!link);
      const proj = e.target.closest('.proj[data-img]');
      if (proj && proj.dataset.img) {
        previewImg.src = proj.dataset.img;
        preview.classList.add('show');
      } else {
        preview.classList.remove('show');
      }
      const shapeEl = e.target.closest('.proj[data-pshape]');
      const ns = shapeEl ? +shapeEl.dataset.pshape : null;
      if (ns !== hoverShape) { hoverShape = ns; applyShape(); }
    });
    document.documentElement.addEventListener('pointerleave', () => {
      if (hoverShape != null) { hoverShape = null; applyShape(); }
    });
  }

  /* ── virtual inertia scroll + master rAF ────────────────────────────── */
  let cur = window.scrollY, target = cur;
  const loop = () => {
    requestAnimationFrame(loop);
    target = window.scrollY;
    if (vscroll) {
      cur = lerp(cur, target, 0.085);
      if (Math.abs(cur - target) < 0.05) cur = target;
      content.style.transform = `translate3d(0, ${-cur}px, 0)`;
    } else {
      cur = target;
    }
    updateHud(cur);
    checkReveals();
    if (fine) {
      dx = lerp(dx, mx, 0.6); dy = lerp(dy, my, 0.6);
      rx = lerp(rx, mx, 0.18); ry = lerp(ry, my, 0.18);
      dot.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      ringEl.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      px = lerp(px, mx + 28, 0.12); py = lerp(py, my + 24, 0.12);
      preview.style.transform = `translate3d(${px}px, ${py}px, 0) scale(${preview.classList.contains('show') ? 1 : 0.9})`;
    }
  };
  requestAnimationFrame(loop);

  /* ── anchor navigation ──────────────────────────────────────────────── */
  const menu = document.querySelector('.menu');
  const burger = document.querySelector('.burger');
  document.querySelectorAll('[data-nav]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      const el = document.getElementById(id);
      if (!el) return;
      e.preventDefault();
      closeMenu();
      if (vscroll) window.scrollTo(0, el.offsetTop);
      else window.scrollTo({ top: el.offsetTop, behavior: reduced ? 'auto' : 'smooth' });
    });
  });

  const closeMenu = () => {
    menu.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-hidden', 'true');
  };
  burger.addEventListener('click', () => {
    const open = !menu.classList.contains('open');
    menu.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-hidden', String(!open));
    if (open) menu.querySelectorAll('[data-split]').forEach((el) => el.classList.add('in'));
  });

  /* ── case-study overlay + hash routing ──────────────────────────────── */
  const layer = document.querySelector('.case-layer');
  const caseScroll = document.querySelector('.case-scroll');
  const caseClose = document.querySelector('.case-close');
  const ROUTES = {};
  document.querySelectorAll('[data-case]').forEach((a) => {
    ROUTES[a.getAttribute('href').slice(2)] = a.dataset.case;
  });
  let activeCase = null;

  const openCase = (caseId, push) => {
    const el = document.getElementById(caseId);
    if (!el || activeCase === el) return;
    if (activeCase) activeCase.classList.remove('active');
    activeCase = el;
    el.classList.add('active');
    layer.classList.add('open');
    layer.setAttribute('aria-hidden', 'false');
    caseScroll.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    if (push) {
      const route = Object.keys(ROUTES).find((r) => ROUTES[r] === caseId);
      if (route) history.pushState({ eg: caseId }, '', `#/${route}`);
    }
    caseShape = el.dataset.pshape ? +el.dataset.pshape : null;
    applyShape();
    caseClose.focus({ preventScroll: true });
  };
  const closeCase = (fromPop) => {
    if (!activeCase) return;
    layer.classList.remove('open');
    layer.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    const el = activeCase;
    activeCase = null;
    caseShape = null;
    hoverShape = null;
    applyShape();
    setTimeout(() => el.classList.remove('active'), 450);
    if (!fromPop && location.hash.startsWith('#/')) {
      history.pushState(null, '', location.pathname + location.search);
    }
  };
  document.querySelectorAll('[data-case]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      openCase(a.dataset.case, true);
    });
  });
  caseClose.addEventListener('click', () => closeCase(false));
  caseScroll.addEventListener('click', (e) => {
    if (e.target === caseScroll) closeCase(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeCase(false); closeMenu(); }
  });
  window.addEventListener('popstate', () => {
    const route = location.hash.startsWith('#/') ? location.hash.slice(2) : null;
    if (route && ROUTES[route]) openCase(ROUTES[route], false);
    else closeCase(true);
  });
  const openFromHash = () => {
    const route = location.hash.startsWith('#/') ? location.hash.slice(2) : null;
    if (route && ROUTES[route]) openCase(ROUTES[route], false);
  };

  /* ── pause skills marquee off-screen ────────────────────────────────── */
  const marquee = document.querySelector('.skills-marquee');
  if (marquee && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => {
      marquee.classList.toggle('paused', !e.isIntersecting);
    }).observe(marquee);
  }
})();
