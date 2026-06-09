/* ==========================================================================
   Eric Gorokhovsky — Maker Portfolio
   Vanilla JS. Three jobs:
     1. Reveal elements on scroll (IntersectionObserver — no scroll listeners)
     2. Pause every looping animation when its section leaves the viewport,
        so off-screen scenes cost zero frames
     3. Small flourishes: scroll progress, scoreboard, LCD mass readout,
        terminal build log, counters
   ========================================================================== */
(() => {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 1. reveal on scroll ---------- */
  const revealObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in-view');
        revealObserver.unobserve(entry.target); // reveal once, then stop watching
      }
    }
  }, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });

  document.querySelectorAll('[data-reveal], .post, .lego-scene').forEach((el) => {
    revealObserver.observe(el);
  });

  /* ---------- 2. pause looping animations off-screen ---------- */
  // Sections with continuous animations get .anim-paused when not visible;
  // the CSS then freezes every animation inside them.
  const loopScenes = document.querySelectorAll(
    '.chem-scene, .wind-scene, .penny-scene, .hero-glow, .scroll-cue'
  );
  loopScenes.forEach((el) => el.classList.add('looping'));

  const pauseObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      entry.target.classList.toggle('anim-paused', !entry.isIntersecting);
    }
  }, { threshold: 0 });

  loopScenes.forEach((el) => {
    el.classList.add('anim-paused');
    pauseObserver.observe(el);
  });

  /* ---------- 3. scroll progress bar (rAF-throttled) ---------- */
  const progressBar = document.getElementById('progressBar');
  let progressTicking = false;
  const updateProgress = () => {
    const doc = document.documentElement;
    const max = doc.scrollHeight - doc.clientHeight;
    progressBar.style.transform = `scaleX(${max > 0 ? doc.scrollTop / max : 0})`;
    progressTicking = false;
  };
  window.addEventListener('scroll', () => {
    if (!progressTicking) {
      progressTicking = true;
      requestAnimationFrame(updateProgress);
    }
  }, { passive: true });
  updateProgress();

  /* ---------- 4. nav: scroll-spy + mobile menu ---------- */
  const spyLinks = [...document.querySelectorAll('[data-spy]')];
  const spyMap = new Map(
    spyLinks.map((a) => [document.querySelector(a.getAttribute('href')), a])
  );
  const spyObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        spyLinks.forEach((a) => a.classList.remove('active'));
        const link = spyMap.get(entry.target);
        if (link) link.classList.add('active');
      }
    }
  }, { rootMargin: '-40% 0px -55% 0px' });
  spyMap.forEach((_, section) => section && spyObserver.observe(section));

  const navToggle = document.getElementById('navToggle');
  const navLinks = document.getElementById('navLinks');
  navToggle.addEventListener('click', () => {
    const open = navLinks.classList.toggle('open');
    navToggle.setAttribute('aria-expanded', String(open));
  });
  navLinks.addEventListener('click', (e) => {
    if (e.target.tagName === 'A') {
      navLinks.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    }
  });

  /* ---------- 5. chem station LCD: mass climbs while the vial pours ---------- */
  const lcdMass = document.getElementById('lcdMass');
  if (lcdMass && !reducedMotion) {
    let mass = 0;
    const chemScene = document.querySelector('.chem-scene');
    setInterval(() => {
      if (chemScene.classList.contains('anim-paused')) return;
      mass = mass >= 25 ? 0 : mass + 0.35 + Math.random() * 0.4;
      lcdMass.textContent = mass.toFixed(2);
    }, 280);
  }

  /* ---------- 6. penny hockey scoreboard ---------- */
  const p1 = document.getElementById('scoreP1');
  const p2 = document.getElementById('scoreP2');
  if (p1 && p2 && !reducedMotion) {
    const pennyScene = document.querySelector('.penny-scene');
    let s1 = 0, s2 = 0;
    setInterval(() => {
      if (pennyScene.classList.contains('anim-paused')) return;
      if (Math.random() > 0.5) { s1 = (s1 + 1) % 10; p1.textContent = s1; }
      else { s2 = (s2 + 1) % 10; p2.textContent = s2; }
    }, 3500);
  }

  /* ---------- 7. "this website" terminal build log ---------- */
  const terminal = document.getElementById('terminal');
  if (terminal) {
    const lines = [
      { t: '$ git init maker-portfolio', c: 't-cmd' },
      { t: 'Initialized empty Git repository.', c: 't-dim' },
      { t: '$ cat content-inventory.txt', c: 't-cmd' },
      { t: '3 projects · 6 posts · 1 chem station · 1 about page', c: 't-dim' },
      { t: '$ touch index.html css/style.css js/main.js', c: 't-cmd' },
      { t: '$ npm install', c: 't-cmd' },
      { t: 'nothing to install — zero dependencies ✓', c: 't-ok' },
      { t: '$ make animations --per-project --gpu-only', c: 't-cmd' },
      { t: '10 custom animations compiled ✓', c: 't-ok' },
      { t: '$ test --fps', c: 't-cmd' },
      { t: '60fps locked ✓', c: 't-ok' },
      { t: '$ git push origin main && deploy --pages', c: 't-cmd' },
      { t: 'live ✓  you are looking at it right now.', c: 't-ok' }
    ];

    const renderLine = (line) => {
      const span = document.createElement('span');
      span.className = line.c;
      span.textContent = line.t + '\n';
      terminal.appendChild(span);
    };

    if (reducedMotion) {
      lines.forEach(renderLine);
    } else {
      let started = false;
      const termObserver = new IntersectionObserver((entries) => {
        if (!entries[0].isIntersecting || started) return;
        started = true;
        termObserver.disconnect();
        let i = 0;
        const next = () => {
          if (i >= lines.length) return;
          renderLine(lines[i]);
          // commands "type" slower than output prints
          const delay = lines[i].c === 't-cmd' ? 520 : 260;
          i += 1;
          setTimeout(next, delay);
        };
        next();
      }, { threshold: 0.35 });
      termObserver.observe(terminal);
    }
  }

  /* ---------- 8. stat counters ---------- */
  const counters = document.querySelectorAll('[data-count]');
  if (counters.length) {
    const countObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        countObserver.unobserve(entry.target);
        const el = entry.target;
        const target = parseInt(el.dataset.count, 10);
        if (reducedMotion || target === 0) { el.textContent = target; continue; }
        const t0 = performance.now();
        const dur = 1100;
        const tick = (now) => {
          const p = Math.min((now - t0) / dur, 1);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased);
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
    }, { threshold: 0.6 });
    counters.forEach((el) => countObserver.observe(el));
  }
})();
