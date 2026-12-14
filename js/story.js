(() => {
  'use strict';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const make=(tag,cls,parent)=>{
    const el=document.createElement(tag);
    el.className=cls;
    parent.append(el);
    return el;
  };
  function button(parent,label,path,action) {
    const el=make('button','tool',parent);
    el.type='button';
    el.setAttribute('aria-label',label);
    el.title=label;
    el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>';
    el.onclick=action;
    return el;
  }
  const next='M4 12h16m-7-7 7 7-7 7',prev='M20 12H4m7-7-7 7 7 7';
  const close='M5 5l14 14M5 19 19 5';
  function navigate(root,change) {
    root.addEventListener('keydown',event=>{
      if (event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
      event.preventDefault();
      change(event.key==='ArrowLeft'?-1:1);
    });
    let start;
    root.addEventListener('touchstart',e=>{
      start=e.touches.length===1?e.touches[0]:null;
    },{passive:true});
    root.addEventListener('touchend',e=>{
      if (!start) return;
      const dx=e.changedTouches[0].clientX-start.clientX;
      const dy=e.changedTouches[0].clientY-start.clientY;
      if (Math.abs(dx)>42 && Math.abs(dx)>Math.abs(dy)*1.6) change(dx<0?1:-1);
      start=null;
    },{passive:true});
  }

  const lightbox=make('dialog','lightbox',document.body);
  lightbox.setAttribute('aria-label','Project photos');
  const bar=make('div','image-tools',lightbox);
  const count=make('span','count',bar);
  const image=make('img','enlarged',lightbox);
  const description=make('p','description',lightbox);
  description.setAttribute('aria-live','polite');
  let album=[],index=0,rotation=0;
  function rotate(degrees) {
    rotation+=degrees;
    image.style.transform='rotate('+rotation+'deg)';
    const landscape=rotation%180===0;
    image.style.width=landscape?'92vw':'73svh';
    image.style.height=landscape?'73svh':'92vw';
  }
  function step(delta) {
    index=(index+delta+album.length)%album.length;
    const item=album[index];
    const original=item.querySelector('img');
    item.preview?.();
    image.src=original.currentSrc||original.src;
    image.alt=original.alt;
    description.textContent=item.parentElement.querySelector('figcaption')?.textContent||original.alt;
    count.textContent=(index+1)+' / '+album.length;
    rotation=0;
    rotate(0);
    if (delta && !reduced.matches) image.animate([
      {translate:delta*54+'px',opacity:.42},{translate:'0px',opacity:1}
    ],{duration:300,easing:'cubic-bezier(.22,.74,.22,1)'});
  }
  button(bar,'Previous photo',prev,()=>step(-1));
  button(bar,'Next photo',next,()=>step(1));
  button(bar,'Rotate left','M3 10a9 9 0 1 1 2 9M3 4v6h6',()=>rotate(-90));
  button(bar,'Rotate right','M21 10a9 9 0 1 0-2 9M21 4v6h-6',()=>rotate(90));
  button(bar,'Close photos',close,()=>lightbox.close());
  navigate(lightbox,step);
  lightbox.onclick=e=>{if(e.target===lightbox||e.target===image)lightbox.close()};

  for (const gallery of document.querySelectorAll('.gallery')) {
    const figures=[...gallery.querySelectorAll('figure')];
    const controls=make('div','picks',gallery);
    let current=0;
    const buttons=[];
    function show(i,direction) {
      if(i===current) return;
      const slide=figures[i];
      figures[current].hidden=true;
      buttons[current].setAttribute('aria-pressed','false');
      slide.hidden=false;
      buttons[i].setAttribute('aria-pressed','true');
      if(!reduced.matches) slide.animate([
        {translate:(direction||Math.sign(i-current))*32+'px',opacity:.35},
        {translate:'0px',opacity:1}
      ],{duration:320,easing:'cubic-bezier(.22,.76,.21,1)'});
      current=i;
    }
    const move=d=>show((current+d+figures.length)%figures.length,d);
    button(controls,'Previous photo',prev,()=>move(-1));
    const strip=make('div','strip',controls);
    for(const [i,figure] of figures.entries()) {
      const link=figure.querySelector('.photo');
      const img=link.querySelector('img').cloneNode();
      const thumbnail=make('button','thumb',strip);
      thumbnail.type='button';
      thumbnail.setAttribute('aria-label','Show image '+(i+1)+'. '+img.alt);
      img.alt='';
      thumbnail.append(img);
      figure.hidden=i!==0;
      thumbnail.setAttribute('aria-pressed',i===0);
      thumbnail.onclick=()=>show(i);
      link.preview=()=>show(i);
      buttons.push(thumbnail);
    }
    button(controls,'Next photo',next,()=>move(1));
    gallery.setAttribute('role','group');
    gallery.setAttribute('aria-label',gallery.closest('.chapter').querySelector('h2').textContent+' photos');
    navigate(gallery,move);
  }

  const links=[...document.querySelectorAll('a.photo')];
  for(const link of links) {
    link.onclick=event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||!lightbox.showModal) return;
      event.preventDefault();
      const gallery=link.closest('.gallery');
      album=gallery?[...gallery.querySelectorAll('.photo')]:links;
      index=album.indexOf(link);
      bar.querySelectorAll('button:nth-of-type(-n+2)').forEach(el=>el.hidden=album.length===1);
      count.hidden=album.length===1;
      step(0);
      lightbox.showModal();
    };
  }

  // The public Autodesk viewer supports orbiting inline. Export formats and
  // delivery are handled by Autodesk's own download menu on the full share.
  const actions=document.querySelector('.cad-actions');
  if(!actions) return;
  const viewer=make('dialog','cad-viewer',document.body);
  const toolbar=make('div','cad-bar',viewer);
  const label=make('strong','',toolbar);
  label.textContent=document.querySelector('h1').textContent;
  const switchMode=make('button','cad-switch',toolbar);
  const hint=make('p','',viewer);
  hint.textContent='Dismiss the markup tip with Done, then choose Download and a format. Autodesk emails you the file link.';
  button(toolbar,'Close model',close,()=>viewer.close());
  let mode;
  const frames=new Map();
  function showModel(link) {
    mode=link;
    const exporting=link.classList.contains('export');
    hint.hidden=!exporting;
    viewer.setAttribute('aria-label',label.textContent+' '+link.textContent);
    switchMode.textContent=exporting?'View in 3D':'Download CAD';
    if(!frames.has(link)) {
      const frame=make('iframe','',viewer);
      frame.allowFullscreen=true;
      frame.title=label.textContent+' '+link.textContent;
      frame.src=link.href;
      frames.set(link,frame);
    }
    frames.forEach((frame,key)=>frame.hidden=key!==link);
    if(!viewer.open) viewer.showModal();
  }
  switchMode.onclick=()=>showModel(actions.querySelector(mode.classList.contains('export')?'.orbit':'.export'));
  for(const link of actions.querySelectorAll('a')) {
    link.onclick=event=>{
      if(event.metaKey||event.ctrlKey||event.shiftKey||!viewer.showModal) return;
      event.preventDefault();
      showModel(link);
    };
  }
  viewer.onclose=()=>{
    frames.forEach(frame=>frame.remove());
    frames.clear();
  };
})();
