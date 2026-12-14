(() => {
  // A reload starts at the top. New links and Back/Forward still honour
  // their anchor or saved scroll position, including the project index.
  if (performance.getEntriesByType('navigation')[0]?.type === 'reload') {
    const restore = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    if (location.hash) history.replaceState(history.state,'',location.pathname + location.search);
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
      <div class="progress-tip" aria-hidden="true">
        <svg class="crest" viewBox="-80 -10 80 12"><path/></svg>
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
  let pull = 0, energy = 0, wake = 0;
  function paint(now) {
    frame = 0;
    const length = document.documentElement.scrollHeight - innerHeight;
    if (meter.hidden !== (length <= 0)) meter.hidden = length <= 0;
    if (meter.hidden) return;
    // At fractional zoom the last reachable scroll offset may be subpixel.
    const fraction = scrollY >= length-.5 ? 1 : Math.max(0,scrollY / length);
    const percent = fraction === 1 ? 100 : Math.min(99,Math.round(fraction * 100));
    const size = track.getBoundingClientRect().width;
    const x = fraction * size;
    if (last !== percent) {
      last = percent;
      label.textContent = percent + '%';
      meter.setAttribute('aria-valuenow',percent);
    }
    fill.style.transform = 'scaleX(' + fraction + ')';
    tip.style.transform = 'translate3d(' + x + 'px,0,0)';

    // The edge follows the page exactly. Only the two peaks behind it have
    // inertia. Give the second cursor more work on longer strokes.
    const dx = size === width ? x - previous : 0;
    const dt = Math.min(50,Math.max(0,now - (time ?? now)));
    width = size;
    previous = x;
    time = now;
    if (reduced.matches) {
      pull = energy = wake = 0;
      return;
    }
    // A second hand catches the wake a beat after the first tug.
    wake += (energy-wake)*(1-Math.exp(-dt/68));
    const decay = Math.exp(-dt/125);
    pull = Math.max(-1,Math.min(1,pull*decay + dx/40));
    energy = Math.min(1,energy*decay + Math.abs(dx)/40);
    if (energy < .004) energy = pull = 0;

    if (!energy) wake = 0;
    const extra = Math.max(0,Math.min(1,(wake-.055)*3));
    const height = 7*Math.sqrt(energy);
    const gap = 28+25*wake;
    const bulge = 4*extra;
    // Keep the liquid inside the filled length, even in the first few pixels.
    const scale = Math.min(1,x/80);
    crest.style.transform = 'scaleX('+(energy ? scale : 0)+')';
    wave.setAttribute('d',`M-80 1 Q-80 0 ${-gap-19} 0 C${-gap-8} 0 ${-gap-9} ${-bulge} ${-gap} ${-bulge}
      S${-gap+9} 0 -17 0 C-8 0 -9 ${-height} -4 ${-height} Q0 ${-height} 0 2 H-80Z`);
    lead.style.transform = `translate(${-4*scale}px,${-height}px) rotate(${-4+pull*18}deg) scaleY(-1)`;
    helper.style.transform = `translate(${-gap*scale}px,${-bulge-9*(1-extra)}px) rotate(${2+pull*15}deg) scale(-1,-1)`;
    helper.style.opacity = extra * Math.min(1,Math.max(0,(x-48)/32));
    if (energy) schedule();
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
  addEventListener('pageshow',schedule);
  reduced.addEventListener('change',schedule);
  new ResizeObserver(schedule).observe(document.body);
  paint(performance.now());
})();
