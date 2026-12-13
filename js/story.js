(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const angle = document.getElementById('angle');
  if (angle) {
    angle.oninput = () => {
      document.querySelector('.wing').style.transform = 'rotate(' + (-angle.value) + 'deg)';
      document.getElementById('reading').value = angle.value + '°';
      angle.setAttribute('aria-valuetext', angle.value + ' degrees');
    };
    angle.oninput();
  }

  for (const gallery of document.querySelectorAll('.gallery')) {
    const figures = [...gallery.querySelectorAll('figure')];
    const picks = document.createElement('div');
    picks.className = 'picks';
    for (const [i, figure] of figures.entries()) {
      const thumb = document.createElement('button');
      const img = figure.querySelector('img').cloneNode();
      thumb.setAttribute('aria-label','Show image ' + (i+1) + '. ' + img.alt);
      img.alt = '';
      thumb.append(img);
      picks.append(thumb);
      figure.hidden = i !== 0;
      thumb.setAttribute('aria-pressed',!figure.hidden);
      thumb.onclick = () => {
        for (const [j, slide] of figures.entries()) {
          slide.hidden = i !== j;
          picks.children[j].setAttribute('aria-pressed',i === j);
        }
        if (!reduced.matches) figure.animate([
          { clipPath: 'inset(0 100% 0 0)', transform:'scale(.96)' },
          { clipPath: 'inset(0)', transform:'none' }
        ], { duration:420, easing:'cubic-bezier(.2,.75,.2,1)' });
      };
    }
    gallery.append(picks);
  }

  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label', 'Enlarged image');
  dialog.innerHTML = '<img alt=""><button type="button" autofocus>Close</button>';
  document.body.append(dialog);
  dialog.onclick = () => dialog.close();
  for (const link of document.querySelectorAll('.photo')) {
    link.onclick = e => {
      if (e.metaKey || e.shiftKey || e.ctrlKey || !dialog.showModal) return;
      e.preventDefault();
      const photo = dialog.querySelector('img');
      photo.src = link.href;
      photo.alt = link.querySelector('img').alt;
      dialog.showModal();
    };
  }

  const play = document.querySelector('.demo-start');
  if (!play) return;
  const canvas = document.getElementById('gl');
  play.onclick = () => {
    const script = document.createElement('script');
    script.src = '/js/gl.js';
    play.disabled = true;
    canvas.hidden = false;
    function unavailable() {
      canvas.hidden = true;
      play.textContent = 'This animation needs WebGL';
    }
    script.onerror = unavailable;
    script.onload = () => {
      const engine = window.EGGL;
      if (!engine) return unavailable();
      play.hidden = true;
      document.querySelector('.demo-controls').hidden = false;
      engine.boot();
      const choices = document.querySelectorAll('[data-shape]');
      for (const button of choices) button.onclick = () => {
        engine.setOverride(button.dataset.shape || null);
        choices.forEach(b => b.setAttribute('aria-pressed',b===button));
      };
      canvas.addEventListener('pointermove',e => {
        const r = canvas.getBoundingClientRect();
        engine.setMouse((e.clientX-r.left)*2/r.width-1, 1-(e.clientY-r.top)*2/r.height);
      });
      const pause = document.getElementById('pause');
      let active = true, visible = true;
      pause.onclick = () => {
        active = !active;
        engine.pause(!active || !visible);
        pause.textContent = active ? 'Pause' : 'Resume';
      };
      new IntersectionObserver(([entry])=>{
        visible = entry.isIntersecting;
        engine.pause(!active || !visible);
      }).observe(canvas);
    };
    document.head.append(script);
  };
})();
