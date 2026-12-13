(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const angle = document.getElementById('angle');
  if (angle) {
    angle.oninput = () => {
      document.querySelector('.wing').style.transform = 'rotate(' + (-angle.value) + 'deg)';
      const radians=angle.value*Math.PI/180;
      const x=402+181*Math.cos(radians), y=181-181*Math.sin(radians);
      const lower=297+54*Math.max(0,Math.sin(radians)), upper=81-70*Math.max(0,-Math.sin(radians));
      document.querySelector('.airfoil .air path').setAttribute('d',
        'M660 47Q440 52 20 47M660 90C515 68 265 '+upper+' 20 91M660 302C322 289 210 '+lower+' 20 '+lower+'M660 339H20');
      document.querySelector('.angle-arc').setAttribute('d',
        'M583 181A181 181 0 0 '+(radians<0?1:0)+' '+x+' '+y);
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
    const mentions=[...gallery.closest('.chapter').querySelectorAll('[data-show]')];
    function indicate() {
      mentions.forEach(link=>link.classList.toggle('current',!figures[link.dataset.show].hidden));
    }
    picks.addEventListener('click',indicate);
    indicate();
    for (const link of mentions) {
      const show=()=>{
        const index=Number(link.dataset.show);
        if (figures[index].hidden) picks.children[index].click();
      };
      link.onpointerenter=e=>{ if(e.pointerType==='mouse') show() };
      link.onfocus=show;
      link.onclick=e=>{
        if(e.metaKey||e.ctrlKey||e.shiftKey) return;
        e.preventDefault();
        show();
        const b=gallery.getBoundingClientRect();
        if(b.top<0 || b.bottom>innerHeight) gallery.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'center'});
      };
    }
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

  const drawing=document.querySelector('.parts-drawing');
  if (drawing) {
    const parts=[...drawing.querySelectorAll('[data-part]')];
    const buttons=[];
    function choose(index) {
      parts.forEach((part,i)=>{
        part.classList.toggle('chosen',i===index);
        buttons[i].setAttribute('aria-pressed',i===index);
      });
    }
    for (const mention of document.querySelectorAll('[data-point]')) {
      const button=document.createElement('button');
      const index=parts.findIndex(part=>part.dataset.part===mention.dataset.point);
      button.textContent=mention.textContent; button.type='button';
      button.className='locator';
      button.onclick=()=>{
        choose(index);
        if(drawing.getBoundingClientRect().bottom>innerHeight)
          drawing.scrollIntoView({behavior:reduced.matches?'instant':'smooth',block:'center'});
      };
      button.onpointerenter=e=>{if(e.pointerType==='mouse')choose(index)};
      buttons[index]=button;
      mention.replaceWith(button);
      parts[index].style.cursor='pointer';
      parts[index].onclick=()=>choose(index);
    }
    choose(0);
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
