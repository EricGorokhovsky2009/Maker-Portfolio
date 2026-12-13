(() => {
  'use strict';
  const one = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const range = (n, a, b) => Math.max(0, Math.min(1, (n - a) / (b - a)));
  const ease = n => n*n*(3-2*n);
  const curve = (n, a, b) => ease(range(n, a, b));
  const mix = (a, b, t) => a + (b-a) * t;
  const fly = (a, b, t) => ({
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t) - Math.sin(Math.PI*t) * 42
  });
  const palette = ['#ff6935','#b69eff','#f8f6ea','#bddf92','#ffca71','#88bcff'];
  function element(parent, name, color) {
    const el = document.createElement('div');
    el.className = name;
    el.setAttribute('aria-hidden','true');
    if (color) el.style.color = color;
    parent.append(el);
    return el;
  }

  function crew(root, count, seed = 0) {
    const layer = element(root, 'crew');
    return Array.from({length: count}, (_, i) => {
      const color = palette[(i+seed) % palette.length];
      const arrow = element(layer, 'mouse', color);
      arrow.innerHTML = '<svg viewBox="0 0 28 36"><path d="M1 1v29l7.5-7.5L14 35l5-2.3-5.4-12H25Z"/></svg>';
      const handles = element(layer, 'handles', color);
      handles.innerHTML = '<i></i><i></i><i></i><i></i>';
      const caret = element(layer, 'caret', color);
      function place(el, x, y, opacity, transform = '') {
        el.style.opacity = opacity;
        el.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) ' + transform;
      }
      return {
        point(pos, opacity, press = 0) {
          place(arrow, pos.x, pos.y, opacity, 'rotate(' + ((i % 3 - 1)*7 - 9) + 'deg) scale(' + (1 - press*.24) + ')');
        },
        select({x,y,w,h}, alpha) {
          place(handles, x,y, alpha);
          handles.style.width = w + 'px';
          handles.style.height = h + 'px';
        },
        type(pos, h, alpha) {
          place(caret, pos.x, pos.y - .72*h, alpha);
          caret.style.height = h + 'px';
        }
      };
    });
  }

  // Measure real glyphs including wrapped lines. Only the visible area changes
  // while typing, so text selection, accessibility and layout remain intact.
  function writer(el, container) {
    const root = container.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const r = document.createRange();
    const letters = [];
    while (walk.nextNode()) {
      const node = walk.currentNode;
      for (let n=0; n<node.length; n++) {
        r.setStart(node,n); r.setEnd(node,n+1);
        const b = r.getBoundingClientRect();
        if (b.width > 0) letters.push({ x: b.right-box.left, y: b.top-box.top, h: b.height });
      }
    }
    return t => {
      const glyph = letters[Math.max(0,Math.floor(t*letters.length)-1)];
      const {x,y,h} = glyph || { x: 0, y: 0, h: 0 };
      const top = Math.max(0, y+1);
      const bottom = y+h;
      el.style.clipPath = t === 1 ? '' : 'polygon(-5% -10%,105% -10%,105% '+top+'px,'+
        x+'px '+top+'px,'+x+'px '+bottom+'px,-5% '+bottom+'px)';
      el.style.visibility = t < 1/letters.length ? 'hidden' : '';
      return {x: box.left-root.left+x, y: box.top-root.top+y+h*.7, h};
    };
  }

  function opening(stage) {
    const shell = stage.parentElement;
    document.body.classList.add('moving');
    const title = one('.mast');
    const words = all('span', title);
    const logo = one('.brand');
    const nav = one('.top nav');
    const byline = one('.byline');
    const caption = one('.byline p');
    const copy = one('.deck-copy');
    const link = one('.deck-link');
    const replay = one('.replay');
    const team = crew(stage, 6);
    const introLength = 3350;
    let model, w, h, phone, portrait, rects, types, previous = 0, frame = 0;
    let start = performance.now(), skip = !!location.hash || scrollY > 30;
    let visible = true, p = 0, goal = 0, mx = 0, my = 0, tx = 0, ty = 0;
    let lastIntro = -1, copyStart = null;
    function measure() {
      w = stage.clientWidth; h = stage.clientHeight; phone = w <= 760;
      portrait = (phone && !(innerHeight<=510 && innerWidth>innerHeight)) || w<=h;
      for (const el of [title, ...words, nav, logo, byline, copy]) el.style.transform = '';
      const bounds = stage.getBoundingClientRect();
      rects = [...words, nav, logo].map(el => {
        const b = el.getBoundingClientRect();
        const stops = [];
        if (words.includes(el)) {
          const r = document.createRange();
          for (let j=1; j<=el.textContent.length; j++) {
            r.setStart(el.firstChild, 0);
            r.setEnd(el.firstChild, j);
            stops.push(Math.min(1, r.getBoundingClientRect().width / b.width));
          }
        }
        return { x:b.left-bounds.left, y:b.top-bounds.top, w:b.width, h:b.height, stops };
      });
      types = [caption, one('h2',copy), one('p',copy)].map(el => writer(el, stage));
      model?.resize();
      lastIntro = -1;
      scroll();
    }
    function scroll() {
      const box = shell.getBoundingClientRect();
      goal = range(-box.top, 0, box.height - h - .1*h);
      if (goal > .03) skip = true;
      queue();
    }
    function queue() {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
    }

    // Independent edits first, then each pointer grabs its own part of the CAD.
    function compose(t) {
      const destinations = [];
      for (let i=0; i<4; i++) {
        const el = [...words,nav,logo][i];
        const box = rects[i];
        const a = i === 0 ? 0 : i === 1 ? 170 : i === 2 ? 280 : 80;
        const write = range(t,a,a+520);
        const drag = curve(t, a+590, a+1140);
        const factor = i<2 ? mix(.58,1,drag) : 1;
        const deltaX = (1-drag)*[w*.08,-w*.08,-w*(phone ? .10 : .20),w*(phone ? .065 : .21)][i];
        const deltaY = (1-drag)*[h*.08,h*.1,0,0][i];
        const alpha = curve(t,a,a+140);
        el.style.opacity = alpha;
        el.style.transform = drag===1 ? '' : 'translate('+deltaX+'px,'+deltaY+'px) scale('+factor+')';
        const letters = i<2 ? el.textContent.length : 22;
        const step = Math.ceil(write*letters);
        const right = step===letters ? 1 : box.stops[step-1] ?? step/letters;
        el.style.clipPath = right<1 ? 'inset(-12% '+((1-right)*100)+'% -10% -5%)' : '';
        const x = box.x+deltaX+(i === 1 ? box.w*(1-factor) : 0);
        const y = box.y+deltaY;
        const b = {x:x-4,y:y-3,w:box.w*factor+8,h:box.h*factor+6};
        const tip = {x:x+box.w*factor*right,y:y+box.h*factor*.68};
        team[i].type(tip,b.h*.82,write<1 ? alpha : 0);
        team[i].select(b,curve(t,a+470,a+580)*(1-curve(t,a+1120,a+1330)));
        destinations[i] = fly(tip, {x:b.x+b.w,y:b.y+b.h},curve(t,a+510,a+650));
      }
      // Backspace a few letters before finishing the caption.
      let amount = range(t,420,1460)*.64;
      if (t>1580) amount = .64 - .136*range(t,1580,1780) + .496*range(t,1830,2570);
      const cap = types[0](amount);
      team[4].type(cap,cap.h, t>420 && t<2580 ? 1 : 0);
      destinations[4] = cap;
      const arrow = one('.down');
      const drop = curve(t,710,1500);
      arrow.style.transform = 'translateY('+((1-drop)*-h*.38)+'px) rotate('+((1-drop)*-90)+'deg)';
      arrow.style.opacity = drop;
      destinations[5] = {x:w*.935,y:h*(.53+drop*.37)};
      return destinations;
    }

    function draw(now) {
      frame = 0;
      const dt = Math.min(70,now-previous);
      previous = now;
      p = mix(p,goal,1-Math.exp(-dt/72));
      if (Math.abs(p-goal)<.00015) p=goal;
      mx = mix(mx,tx,1-Math.exp(-dt/190));
      my = mix(my,ty,1-Math.exp(-dt/190));
      const t = skip ? introLength : Math.max(0, Math.min(now-start,introLength));
      const entering = curve(t,830,2690);
      const show = curve(t,730,1250);
      const slide = curve(p,.04,.8);
      const fade = curve(p,.03,.45);
      const parts = model?.draw(slide,entering,mx,my,now);
      const image = model ? one('canvas',stage) : one('img',link);
      image.style.opacity = show;
      if (!model) image.style.transform = 'scale(' + mix(.47,1,entering) + ') rotate('+(-22*(1-entering))+'deg)';
      const left = portrait ? (phone ? 2 : 5) : phone ? mix(23,46,slide) : mix(18.5,37,slide);
      link.style.left = left + '%';
      link.style.top = mix(portrait ? 31:25,portrait ? 8:16,slide)+'%';
      const points = t < introLength || t !== lastIntro ? compose(t) : null;
      lastIntro = t;
      title.style.transform = fade===0 ? '' : 'translateY('+(-fade*46)+'%) scale('+(1+fade*.32)+')';
      title.style.opacity = 1-fade;
      byline.style.opacity = 1-fade;
      byline.inert = fade>.75;
      replay.hidden = t<introLength || p>.02;
      // If the reader stops scrolling during a sentence, finish typing it.
      if (p < .34) copyStart = null;
      if (copyStart == null && p >= .46) copyStart = now;
      const writing = copyStart == null ? p : Math.max(p, Math.min(1,.46+(now-copyStart)/2350));
      const heading = types[1](range(writing,.38,.66));
      const body = types[2](range(writing,.58,.92));
      copy.style.opacity = curve(p,.34,.5);
      copy.inert = writing<.72;
      one('.open',copy).style.opacity = curve(writing,.78,.94);
      one('.open',copy).style.transform = 'translateY('+(1-curve(writing,.75,1))*24+'px)';
      if (t===introLength) {
        team[0].type(heading,heading.h*.84,writing>.38 && writing<.66 ? 1:0);
        team[1].type(body,body.h,writing>.58 && writing<.92 ? 1:0);
      }
      team.forEach((cursor,i) => {
        const begin = [0,170,280,90,410,690][i];
        const target = parts?.[i] || {x:w*(i%2 ? .72:.28),y:h*.51};
        const final = { x:target.x+(i%2 ? 9:-9), y:target.y+4 };
        const grab = i===4 ? 2560:1230+i*93;
        const startPoint = points?.[i] || final;
        let pos = fly(startPoint,final,curve(t,grab,grab+420));
        const appears = curve(t,begin,begin+150);
        let alpha = appears * (1-curve(t,2700+i*67,2990+i*67));
        const press = Math.sin(Math.PI*range(t,grab+370,grab+590));
        if (p>0) {
          alpha = Math.max(alpha,curve(p,.01,.09)*(1-curve(writing,.78+i*.024,.92+i*.016)));
          if (i===0) pos = fly(final,heading,curve(p,.27,.38));
          if (i===1) pos = fly(final,body,curve(writing,.45,.58));
        }
        cursor.point(pos,alpha,press);
      });
      if (!visible || document.hidden) return;
      if (t<introLength || p!==goal || (copyStart!=null && writing<1) || Math.abs(tx-mx)+Math.abs(ty-my)>.002) queue();
    }
    replay.onclick = () => { skip=false; start=performance.now(); queue() };
    stage.addEventListener('pointermove', e => {
      if (e.pointerType==='touch') return;
      tx=e.clientX/w-.5; ty=e.clientY/h-.5; queue();
    });
    stage.addEventListener('pointerleave',()=>{tx=ty=0; queue()});
    addEventListener('scroll',scroll,{passive:true});
    document.addEventListener('visibilitychange',queue);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; queue() }).observe(stage);
    new ResizeObserver(measure).observe(stage);
    document.fonts.ready.then(measure);
    measure();
    import('./deck.js').then(m=>m.createDeck(stage)).then(scene => {
      model=scene;
      stage.classList.add('model-ready');
      queue();
    }).catch(() => { /* Keep the rendered product on devices without WebGL. */ });
  }

  // Sample the monogram, then let a field of independent mouse pointers form it.
  function cursorMark(canvas) {
    const c = canvas.getContext('2d');
    const logo = new Path2D('M4 1H34V10H15V18H30V27H15V36H34V45H4ZM66 16H55V10H46V36H55V28H51V20H66V45H35V1H66Z');
    const points = [];
    for (let y=2; y<46; y+=2.55) for (let x=5; x<71; x+=2.4) {
      if (c.isPointInPath(logo,x,y)) points.push([x,y]);
    }
    const cursor = new Path2D('M0 0V30L8 23L14 35L19 33L13 21H25Z');
    const render = progress => {
      c.clearRect(0,0,canvas.width,canvas.height);
      for (const [i,[x,y]] of points.entries()) {
        const t = 1-curve(progress,Math.abs(Math.cos(i*9))*.45,.65+Math.abs(Math.cos(i*2))*.35);
        c.save();
        c.translate(155+17*x-3.9*y+Math.sin(i*3)*800*t, 40+17*y+Math.cos(i*4)*520*t);
        c.rotate(-.38+t*i*.02);
        c.fillStyle = i%19 ? '#eeeae2' : '#ff5824';
        c.fill(cursor);
        c.restore();
      }
    };
    render(1);
    one('.backup',canvas.parentElement).hidden=true;
    return render;
  }

  function filmEdits(section, n) {
    const visual = one('.visual',section);
    const heading = one('h1,h2',section);
    const team = crew(section,4,n+1);
    const prints = all('.print',visual);
    const lines = all('.art path',visual).filter(el=>!el.closest('defs') && !el.classList.contains('swirl'));
    const lengths = lines.map(l=>l.getTotalLength());
    const article = document.body.classList.contains('story');
    // Cache the two strokes the pointers draw in the visual's own coordinates.
    const paths = lines.length ? (section.classList.contains('wind-tunnel') ? [0,3] : [1,9]) : [];
    let traces = [];
    const mark = one('canvas',visual);
    const paint = mark && cursorMark(mark);
    let name, body, w, h, x, y, vw, vh, current = -1, last = 0, frame = 0;
    let started, inView = false;
    function measure() {
      visual.style.transform = '';
      const bounds = section.getBoundingClientRect();
      const box = visual.getBoundingClientRect();
      w=bounds.width; h=bounds.height;
      x=box.left-bounds.left; y=box.top-bounds.top; vw=box.width; vh=box.height;
      traces = paths.map(i => {
        const line = lines[i], matrix = line.getScreenCTM();
        return Array.from({length:121}, (_,k) => {
          const p = line.getPointAtLength(lengths[i]*k/120).matrixTransform(matrix);
          return { x:p.x-box.left, y:p.y-box.top };
        });
      });
      name = writer(heading,section);
      body = writer(one('p',section),section);
      current = -1;
    }
    function draw(t) {
      const a = name(range(t,.08,.51));
      const b = body(range(t,.31,.86));
      const opacity = curve(t,0,.09)*(1-curve(t,.81,1));
      team[0].point(a,opacity); team[0].type(a,a.h*.78,t<.51?opacity:0);
      team[1].point(b,opacity*curve(t,.16,.32)); team[1].type(b,b.h,t<.86?opacity:0);
      const drag = curve(t,.03,.78);
      const scale = mix(.38,1,drag);
      const dx = (1-drag)*w*(n%2 ? .2:-.2);
      const dy = (1-drag)*h*.16;
      const left = x+dx+vw*(1-scale)/2, top = y+dy+vh*(1-scale)/2;
      team[2].select({x:left,y:top,w:vw*scale,h:vh*scale},opacity*(1-curve(t,.5,.8)));
      const corners = [{x:left+vw*scale,y:top+vh*scale}, {x:left,y:top}];
      corners.forEach((corner,k) => {
        if (!traces.length) return team[2+k].point(corner,opacity);
        const stroke = curve(t,.23+k*.09,.88+k*.09);
        const point = traces[k][Math.round(stroke*120)];
        const tip = { x:left+point.x*scale, y:top+point.y*scale };
        team[2+k].point(fly(corner, tip,curve(t,.08+k*.09,.23+k*.09)), opacity);
      });
      visual.style.transform = drag===1 ? '' : 'translate('+dx+'px,'+dy+'px) scale('+scale+')';
      visual.style.opacity = curve(t,0,.32);
      prints.forEach((el,i)=>{
        const f = curve(t,.06+.14*i,.6+i*.17);
        el.style.transform = f===1 ? '' : 'translate('+(1-f)*(i%2?48:-48)+'%, '+((1-f)*65)+'%) rotate('+((1-f)*(i%2?-34:40))+'deg)';
        el.style.opacity = f;
      });
      lines.forEach((line,i)=>{
        const k = paths.indexOf(i);
        const u = k<0 ? curve(t, .11+.29*i/lines.length, .65+.33*i/lines.length) : curve(t,.23+k*.09,.88+k*.09);
        line.style.strokeDasharray = u===1 ? '' : lengths[i];
        line.style.strokeDashoffset = (1-u)*lengths[i];
        line.style.fillOpacity = u;
      });
      paint?.(t);
      const action = one('.open',section);
      if (action) action.style.opacity = curve(t,.63,.92);
    }
    // Scrub with fast scrolling. Once a section is in view, let the edit finish
    // even when the visitor takes their hand off the trackpad.
    function advance(now) {
      frame=0;
      const delta=Math.min(80,now-last);
      last=now;
      const top=section.getBoundingClientRect().top;
      const extent = Math.min(h,innerHeight);
      const progress = range(innerHeight-top,.14*extent,.91*extent);
      if (started == null && (progress>0 || article)) started=now;
      const elapsed = started == null ? 0 : (now-started)/1450;
      const goal = top<0 || current===1 ? 1 : Math.max(article ? 0 : progress, Math.min(1,elapsed));
      if (current<0) current = top<0 ? 1:0;
      current = mix(current,goal,1-Math.exp(-delta/86));
      if (goal>=1 && current>.998) current=1;
      draw(current);
      if (inView && current<1 && started!=null) frame=requestAnimationFrame(advance);
    }
    function schedule() { if (!frame && inView) frame=requestAnimationFrame(advance) }
    new IntersectionObserver(([entry])=>{
      inView=entry.isIntersecting;
      if (!inView && entry.boundingClientRect.top>=innerHeight) {
        current=-1; started=null;
      }
      if (inView) {
        if (current===-1) { measure(); draw(entry.boundingClientRect.top<0 ? 1 : 0) }
        schedule();
      }
    },{threshold:[0,.08,.17,.24,.4,.7]}).observe(section);
    // A very short viewport may never reach an observer threshold.
    addEventListener('scroll',()=>{ if (inView && started==null) schedule() },{passive:true});
    new ResizeObserver(()=>{ if (inView) { measure(); schedule() } }).observe(section);
    section.addEventListener('focusin',()=>{ if (!name) measure(); started=-5000; current=1; draw(1) });
    document.fonts.ready.then(()=>{ if (inView) { measure(); schedule() } });
  }

  function revealNotes() {
    const watch = new IntersectionObserver(list => {
      list.forEach(({target,isIntersecting}) => {
        if (!isIntersecting) return;
        watch.unobserve(target);
        target.animate([
          { opacity:0, transform:'translateY(44px) rotate(1.6deg)', clipPath:'inset(0 100% 0 0)' },
          { opacity:1, transform:'none', clipPath:'inset(0)' }
        ],{duration:760,easing:'cubic-bezier(.16,.7,.16,1)'});
      });
    });
    all('.entry,.shelf h2,.bio p,.chapter,.note-art,.note-copy').forEach(el=>watch.observe(el));
  }

  if (!motion.matches) {
    all('.film').forEach(filmEdits);
    revealNotes();
  }


  const stage = one('.stage');
  if (stage && !motion.matches) opening(stage);
})();
