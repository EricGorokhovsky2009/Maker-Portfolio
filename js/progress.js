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
  const meter = document.createElement('div');
  meter.className = 'hud-progress';
  meter.setAttribute('role','progressbar');
  meter.setAttribute('aria-label','Page progress');
  meter.innerHTML = '<span><i></i></span><em></em>';
  const fill = meter.querySelector('i'), label = meter.querySelector('em');
  document.body.append(meter);
  let frame = 0, last = -1;
  function paint() {
    frame = 0;
    const length = document.documentElement.scrollHeight - innerHeight;
    const fraction = length > 0 ? Math.min(1,Math.max(0,scrollY / length)) : 0;
    const percent = fraction === 1 ? 100 : Math.min(99,Math.round(fraction * 100));
    if (meter.hidden !== (length <= 0)) meter.hidden = length <= 0;
    fill.style.transform = 'scaleX(' + fraction + ')';
    if (last !== percent) {
      last = percent;
      label.textContent = percent + '%';
      meter.setAttribute('aria-valuenow',percent);
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  addEventListener('scroll',schedule,{passive:true});
  addEventListener('resize',schedule);
  addEventListener('pageshow',schedule);
  new ResizeObserver(schedule).observe(document.body);
  paint();
})();
