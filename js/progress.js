(() => {
  if (document.documentElement.classList.contains('embed')) return;
  // A reload starts at the top. New links and Back/Forward still honour
  // their anchor or saved scroll position, including the project index.
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    const restore = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    if (location.hash && !document.querySelector('.source-view')) history.replaceState(history.state,'',location.pathname + location.search);
    scrollTo({top:0,behavior:'instant'});
    addEventListener('pageshow',() => {
      scrollTo({top:0,behavior:'instant'});
      requestAnimationFrame(() => { history.scrollRestoration = restore });
    },{once:true});
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const meter = document.createElement('div');
  meter.className = 'hud-progress';
  meter.setAttribute('role','progressbar');
  meter.setAttribute('aria-label','Page progress');
  const hand = '<svg viewBox="-2 -2 27 33" aria-hidden="true"><path d="M0 0v24l6.6-6.1 4.7 10 4.4-2.1L11 16h10Z"/></svg>';
  meter.innerHTML = `
    <div class="progress-track">
      <span><i></i></span>
      <div class="progress-tip" aria-hidden="true" hidden>
        <svg class="crest" viewBox="-88 -10 88 12"><path/></svg>
        ${hand}${hand}
      </div>
    </div>
    <em></em>`;
  const track = meter.querySelector('.progress-track');
  const fill = meter.querySelector('i'), label = meter.querySelector('em');
  const tip = meter.querySelector('.progress-tip');
  const [crest,helper,lead] = tip.children;
  const wave = crest.firstElementChild;
  document.body.append(meter);

  let frame = 0, last = -1, previous, width, time;
  let pull = 0, energy = 0, wake = 0, rise = 0, moved = -Infinity;
  let x = 0, dirty = true;
  const clamp = v => Math.min(1,Math.max(0,v));
  const ease = v => { const t=clamp(v); return t*t*(3-2*t) };

  // The tip stays in contact with the liquid. On release the shaft folds
  // toward the tip, loses its outline and merges with the blue of the bar.
  function pointer(el,dx,height,angle,amount,side) {
    const open = ease(amount);
    const stretch = open * (1 + .13*Math.sin(Math.PI*open));
    el.style.transform = `translate(${dx}px,${1-open-height}px) rotate(${angle*open}deg) scale(${side*Math.sqrt(open)},${-stretch})`;
    el.style.strokeOpacity = ease((open-.35)*2);
    el.style.opacity = ease(open*5);
    el.style.fill = `color-mix(in srgb, ${side===1?'#c1e1ff':'#c4a4ff'} ${open*100}%, currentColor)`;
  }

  function paint(now) {
    frame = 0;
    let dx = 0;
    if (dirty) {
      dirty = false;
      const length = document.documentElement.scrollHeight - innerHeight;
      meter.hidden = length <= 0;
      if (meter.hidden) { previous = undefined; return }
      // At fractional zoom the last reachable scroll offset may be subpixel.
      const fraction = scrollY >= length-.5 ? 1 : Math.max(0,scrollY / length);
      const percent = fraction === 1 ? 100 : Math.min(99,Math.round(fraction * 100));
      const size = track.getBoundingClientRect().width;
      const next = fraction * size;
      if (width===size && previous!==undefined && scrollY!==previous) dx = next-x;
      previous = scrollY;
      width = size;
      x = next;
      if (last !== percent) {
        last = percent;
        label.textContent = percent + '%';
        meter.setAttribute('aria-valuenow',percent);
      }
      fill.style.transform = 'scaleX(' + fraction + ')';
      tip.style.transform = 'translate3d(' + x + 'px,0,0)';
    }
    if (reduced.matches && !document.documentElement.classList.contains('cursor-motion')) {
      pull = energy = wake = rise = 0;
      moved = -Infinity;
      tip.hidden = true;
      return;
    }

    // The fill follows the page exactly. Only the hands and their wake have
    // inertia. A new scroll reverses a half-finished dip instead of popping in.
    const dt = Math.min(42,Math.max(0,now - (time ?? now)));
    time = now;
    if (dx) moved = now;
    const active = now-moved < 122;
    rise = clamp(rise + (active ? dt/116 : -dt/292));
    if (!active && !rise) {
      tip.hidden = true;
      energy = pull = wake = 0;
      return;
    }
    tip.hidden = false;
    wake += (energy-wake)*(1-Math.exp(-dt/80));
    const decay = Math.exp(-dt/142);
    pull = Math.max(-1,Math.min(1,pull*decay + dx/36));
    energy = Math.min(1,energy*decay + Math.abs(dx)/36);
    const open = ease(rise);
    const dip = active ? 0 : Math.sin(Math.PI*open);
    const second = ease((wake-.055)*3)*ease((x-48)/32)*ease((rise-.15)/.78);
    const height = (2.6+5.4*Math.sqrt(energy))*open + 1.6*dip;
    const gap = 29+21*wake+16*dip;
    const bulge = 4.7*second + 1.65*dip;
    // The small outgoing ripple stays inside the filled length near 0%.
    const scale = Math.min(1,x/88);
    crest.style.transform = 'scaleX('+scale+')';
    wave.setAttribute('d',`M-88 1 Q-88 0 ${-gap-20} 0 C${-gap-9} 0 ${-gap-8} ${-bulge} ${-gap} ${-bulge}
      S${-gap+9} 0 -17 0 C-8 0 -9 ${-height} -4 ${-height} Q0 ${-height} 0 2 H-88Z`);
    pointer(lead,-4*scale,height,-4+pull*19,rise,1);
    pointer(helper,-gap*scale,bulge,2+pull*15,second,-1);
    frame = requestAnimationFrame(paint);
  }
  function schedule() {
    dirty = true;
    if (!frame) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
  addEventListener('pageshow',schedule);
  addEventListener('cursormotion',schedule);
  new ResizeObserver(schedule).observe(document.body);
  paint(performance.now());
})();
