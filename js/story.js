(() => {
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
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
})();
