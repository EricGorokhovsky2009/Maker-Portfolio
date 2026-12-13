(() => {
  'use strict';
  const one = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const range = (n, a, b) => Math.max(0, Math.min(1, (n - a) / (b - a)));
  const ease = n => n*n*(3-2*n);
  const curve = (n, a, b) => ease(range(n, a, b));
  const mix = (a, b, t) => a + (b-a) * t;
  // Each hand follows a bowed approach, pauses on contact and eases off on release.
  function fly(a,b,t,bend=.17) {
    const dx=b.x-a.x, dy=b.y-a.y;
    const arc=4*t*(1-t)*bend;
    return {x:a.x+dx*t-dy*arc, y:a.y+dy*t+dx*arc};
  }
  const pulse = (t,center,radius) => 1-curve(Math.abs(t-center),0,radius);
  const windowed = (t,start,end,feather) => curve(t,start-feather,start)*(1-curve(t,end,end+feather));
  const settle = t => t<.78 ? 1.025*ease(t/.78) : 1+.025*(1-ease((t-.78)/.22));
  const palette = ['#ff6e3e','#bf9eff','#fff7e4','#b3e698','#ffc471','#8acbff','#ff9ab4','#8bdfd0','#faf2cb','#ff8452'];
  function element(parent, name, color) {
    const el = document.createElement('div');
    el.className = name;
    el.setAttribute('aria-hidden','true');
    if (color) el.style.color = color;
    parent.append(el);
    return el;
  }

  function crew(root, count, seed=0) {
    const layer=element(root,'crew');
    return Array.from({length:count},(_,i)=>{
      const color=palette[(i+seed)%palette.length];
      const arrow=element(layer,'mouse',color);
      arrow.innerHTML='<svg viewBox="0 0 24 30"><path d="M1 1v24l6.6-6.1 4.7 10 4.4-2.1L12 17h10Z"/></svg>';
      let handles, caret, click;
      function place(el,x,y,opacity,transform='') {
        el.style.opacity=opacity;
        el.style.transform='translate3d('+x+'px,'+y+'px,0) '+transform;
      }
      return {
        point(pos,opacity,press=0,ring=0) {
          if (!opacity) {
            arrow.style.opacity=0;
            if (click) click.style.opacity=0;
            return;
          }
          const angle=-7-(i*5%13)+press*9;
          place(arrow,pos.x,pos.y,opacity,'rotate('+angle+'deg) scale('+(1-.23*press)+')');
          if (ring>0 && ring<1) {
            click ||= element(layer,'tap',color);
            place(click,pos.x,pos.y,opacity*(1-ring),'scale('+(.3+ring*.95)+')');
          } else if (click) click.style.opacity=0;
        },
        select({x,y,w,h},alpha) {
          if (!handles && !alpha) return;
          if (!handles) {
            handles=element(layer,'handles',color);
            handles.innerHTML='<i></i><i></i><i></i><i></i>';
          }
          place(handles,x,y,alpha);
          handles.style.width=w+'px'; handles.style.height=h+'px';
        },
        type(pos,h,alpha) {
          if (!caret && !alpha) return;
          caret ||= element(layer,'caret',color);
          place(caret,pos.x,pos.y-.72*h,alpha);
          caret.style.height=h+'px';
        }
      };
    });
  }

  function relative(el,root) {
    const b=el.getBoundingClientRect();
    return {x:b.left-root.left,y:b.top-root.top,w:b.width,h:b.height};
  }

  // Cache points along the real SVG, including nested translations and scaling.
  function penPath(path,root) {
    const m=path.getScreenCTM(), length=path.getTotalLength();
    const samples=Array.from({length:121},(_,k)=>{
      const pt=path.getPointAtLength(k*length/120).matrixTransform(m);
      return {x:pt.x-root.left,y:pt.y-root.top};
    });
    return t=>{
      path.style.strokeDasharray=t===1?'':length;
      path.style.strokeDashoffset=t===1?'':(1-t)*length;
      return samples[Math.round(t*120)];
    };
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
        if (b.width > 0) letters.push({ start:b.left-box.left, x: b.right-box.left, y: b.top-box.top, h: b.height });
      }
    }
    return t => {
      const count=t*letters.length, index=Math.max(0,Math.floor(count)-1);
      const glyph=letters[index];
      const {x,y,h} = glyph || { x: 0, y: 0, h: 0 };
      const top = Math.max(0, y+1);
      const bottom = y+h;
      el.style.clipPath = t === 1 ? '' : 'polygon(-5% -10%,105% -10%,105% '+top+'px,'+
        x+'px '+top+'px,'+x+'px '+bottom+'px,-5% '+bottom+'px)';
      el.style.visibility = t < 1/letters.length ? 'hidden' : '';
      const point={x:box.left-root.left+x,y:box.top-root.top+y+h*.7};
      const next=letters[index+1];
      if (count<1) point.x=box.left-root.left+glyph.start;
      else if (next) {
        const dest={x:box.left-root.left+next.x,y:box.top-root.top+next.y+h*.7};
        point.pointer=fly(point,dest,count%1,Math.abs(y-next.y)>1 ? .065:0);
      }
      return {...point,h};
    };
  }

  function opening(stage) {
    const shell = stage.parentElement;
    document.body.classList.add('moving');
    const title = one('.mast');
    const words = all('span', title);
    const logo = one('.brand');
    const links=all('.top nav a');
    const byline = one('.byline');
    const caption = one('.byline p');
    const copy = one('.deck-copy');
    const link = one('.deck-link');
    const replay = one('.replay');
    const team=crew(stage,10);
    const highlight=element(one('.crew',stage),'highlight');
    const action=one('.open',copy);
    let edit, downStroke, button, signature;
    const introLength = 4050;
    let model, w, h, phone, portrait, rects, types, previous = 0, frame = 0;
    let start = performance.now(), skip = !!location.hash || scrollY > 30;
    let visible = true, p = 0, goal = 0, mx = 0, my = 0, tx = 0, ty = 0;
    let lastIntro = -1, copyStart = null;
    function measure() {
      w = stage.clientWidth; h = stage.clientHeight; phone = w <= 760;
      portrait = (phone && !(innerHeight<=510 && innerWidth>innerHeight)) || w<=h;
      for (const el of [title, ...words, ...links, logo, byline, copy]) el.style.transform = '';
      const bounds = stage.getBoundingClientRect();
      rects = [...words, ...links, logo].map(el => {
        const b = el.getBoundingClientRect();
        const stops = [];
        if (el!==logo) {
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
      const word='school', text=caption.lastChild, offset=text.data.indexOf(word);
      const selection=document.createRange();
      selection.setStart(text,offset);
      selection.setEnd(text,offset+word.length);
      const box=relative(selection,bounds), length=caption.textContent.length;
      const index=caption.textContent.lastIndexOf(word);
      edit={box,start:index/length,end:Math.min(1,(index+word.length+.9)/length)};
      highlight.style.width=box.w+'px'; highlight.style.height=box.h+'px';
      signature=all('path',logo).map(line=>penPath(line,bounds));
      downStroke=penPath(one('.down path'),bounds);
      button=relative(action,bounds);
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

    // The geometry and pointers share a clock. Each grip, cover, stick and
    // pair of buttons moves only after its own pointer makes contact.
    const grabAt=[1790,2080,2430,1570,2790,1870,2320,2550,1910,2150];
    const letGo=[2840,3190,3450,2490,3450,2630,3310,3620,3020,3300];
    const starts=[0,120,165,10,210,470,300,410,385,490];
    const approach=[[-.1,.45],[1.1,.65],[.23,-.1],[-.05,.22],[.4,1.09],[1.06,.58],[.64,-.1],[1.08,.22],[.28,-.1],[.5,.88]];
    const beginResize=[710,905];
    function compose(t) {
      const points=[], pressure=[], impact=[];
      words.forEach((el,i)=>{
        const box=rects[i], a=starts[i], grab=beginResize[i];
        const write=range(t,a+100,grab-80);
        const scale=settle(range(t,grab,grab+640));
        const factor=mix(i ? .58:.51,1,scale);
        const dx=(1-scale)*w*(i ? -.065:.074), dy=(1-scale)*h*(i ? .072:.055);
        const alpha=curve(t,a+55,a+155);
        el.style.opacity=alpha;
        el.style.transform=scale===1 ? '' : 'translate('+dx+'px,'+dy+'px) scale('+factor+')';
        const count=box.stops.length, step=Math.ceil(write*count);
        const right=step===count ? 1 : (box.stops[step-1]||0);
        el.style.clipPath=right===1 ? '' : 'inset(-12% '+((1-right)*100)+'% -10% -5%)';
        const x=box.x+dx+(i ? box.w*(1-factor):0), y=box.y+dy;
        const b={x:x-3,y:y-2,w:box.w*factor+6,h:box.h*factor+4};
        const tip={x:x+box.w*factor*right,y:y+b.h*.66};
        const rightCorner={x:b.x+b.w,y:b.y+b.h};
        const leftCorner={x:b.x,y:b.y};
        team[i].type(tip,b.h*.78,write<1 ? alpha:0);
        team[i].select(b,windowed(t,grab-25,grab+530,110));
        points[i]=fly(tip,i ? leftCorner:rightCorner,curve(t,grab-145,grab+20),i ? .13:-.09);
        points[i+8]=i ? rightCorner:leftCorner;
        pressure[i]=pressure[i+8]=pulse(t,grab,105);
        impact[i]=impact[i+8]=range(t,grab,grab+210);
      });

      // Each link is set separately so the rightmost pointer is still editing
      // while the first has already moved on to the screen.
      [2,6,7].forEach((i,j)=>{
        const box=rects[j+2], link=links[j], a=starts[i];
        const f=settle(range(t,a+400,a+900));
        const dx=(1-f)*box.w*(j-1)*.16, dy=(1-f)*(j%2 ? -22:21);
        const write=range(t,a+100,a+420);
        const edge=box.stops[Math.ceil(write*box.stops.length)-1]||0;
        link.style.clipPath=write===1 ? '' : 'inset(0 '+((1-edge)*100)+'% 0 0)';
        link.style.transform=f===1 ? '' : 'translate('+dx+'px,'+dy+'px)';
        const b={x:box.x+dx-4,y:box.y+dy+7,w:box.w+8,h:box.h-14};
        const tip={x:b.x+4+edge*box.w,y:b.y+b.h*.67};
        team[i].type(tip,b.h*.76,write<1 ? curve(t,a+70,a+150):0);
        team[i].select(b,windowed(t,a+420,a+805,90));
        points[i]=fly(tip,{x:b.x+b.w,y:b.y+b.h},curve(t,a+330,a+442));
        pressure[i]=pulse(t,a+452,90);
        impact[i]=range(t,a+450,a+642);
      });
      // The nib follows the two loops, then doubles back to underline the e.
      const times=[150,442,875,1080,1150];
      const ends=signature.map((stroke,i)=>stroke(curve(t,times[i],times[i+1]-38)));
      const segment=times.slice(1,-1).filter(start=>start<t).length;
      points[3]=fly(ends[segment],ends[segment+1]||ends[segment],curve(t,times[segment+1]-38,times[segment+1]));
      logo.style.opacity=curve(t,135,173);
      pressure[3]=Math.max(pulse(t,154,72),pulse(t,1107,83));
      impact[3]=range(t,1107,1330);

      // Select the typed word, then finish the sentence.
      const erase=curve(t,1580,1870);
      const amount=t<1530 ? range(t,310,1530)*edit.end :
        t<1930 ? edit.end : mix(edit.start,1,range(t,1930,2580));
      const cap=types[0](amount);
      const selecting=t>=1530 && t<1930;
      const selectionX=mix(edit.box.x+edit.box.w,edit.box.x,erase);
      highlight.style.opacity=selecting ? .43 : 0;
      highlight.style.transform='translate('+selectionX+'px,'+edit.box.y+'px) scaleX('+erase+')';
      team[4].type(cap,cap.h,!selecting && t>310 && t<2580 ? 1:0);
      points[4]=selecting ? {x:selectionX,y:edit.box.y+edit.box.h*.66}:(cap.pointer||cap);
      pressure[4]=pulse(t,1560,86);
      impact[4]=range(t,1570,1750);

      const draw=range(t,680,1540);
      points[5]=downStroke(draw);
      pressure[5]=pulse(t,671,104);
      impact[5]=range(t,683,906);
      return points.map((pos,i)=>{
        const a=starts[i], from=approach[i];
        const duration=i>=8 ? 325 : i===5 ? 210 : 145;
        return {pos:fly({x:w*from[0],y:h*from[1]},pos,curve(t,a,a+duration),i%2 ? .16:-.19),
          press:pressure[i],ring:impact[i]};
      });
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
      const entering = curve(t,1100,3450);
      const assembled=grabAt.map((ms,i)=>settle(range(t,ms+42,letGo[i])));
      const show = curve(t,1010,1380);
      const slide = curve(p,.04,.8);
      const fade = curve(p,.03,.45);
      const parts = model?.draw(slide,entering,mx,my,now,assembled);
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
      const underline=range(writing,.76,.98);
      action.style.opacity=curve(writing,.74,.81);
      action.style.clipPath=underline===1?'':'inset(-5px '+(100-100*underline)+'% -5px -5px)';
      if (t===introLength) {
        team[0].type(heading,heading.h*.84,writing>.38 && writing<.66 ? 1:0);
        team[1].type(body,body.h,writing>.58 && writing<.92 ? 1:0);
      }
      team.forEach((cursor,i) => {
        const grab=grabAt[i], release=letGo[i];
        const target=parts?.[i] || {x:w*(i%2 ? .72:.28),y:h*.51};
        const hand=points?.[i];
        const handoff=curve(t,grab-(i===4?208:400),grab);
        const pos=fly(hand?.pos||target,target,handoff,i%2 ? -.21:.18);
        const retract=curve(t,release+70,release+395);
        pos.x+=retract*(i%2?1:-1)*(42+i*8);
        pos.y+=retract*(i%3===0?-50:60);
        const active=curve(t,starts[i],starts[i]+92)*(1-retract);
        const press=Math.max(hand?.press||0,pulse(t,grab,110),pulse(t,release,78));
        const ring=t<grab ? hand?.ring : t<release ? range(t,grab,grab+168):range(t,release,release+194);
        if (t<introLength || p<=.01) return cursor.point(pos,active,press,ring);

        let dest=target, alpha=windowed(p,.11+i*.009,.64+i*.016,.09);
        if (i===0 || i===1 || i===5) {
          const a=i===0?.38:i===1?.58:.76, end=i===0?.66:i===1?.92:.98;
          const word=i===0?heading:i===1?body:{x:button.x+button.w*underline,y:button.y+button.h};
          dest=fly(target,word.pointer||word,curve(writing,a-.135,a),i===1?-.16:.12);
          alpha=windowed(writing,Math.max(.13,a-.19),end,.064);
          if (writing===1) alpha=0;
        }
        cursor.point(dest,alpha,pulse(p,.16+i*.009,.07));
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

  function filmEdits(section,n) {
    const visual=one('.visual',section), heading=one('h1,h2',section);
    const prints=all('.print',visual), action=one('.open',section);
    const lines=all('.art path',visual).filter(el=>!el.closest('defs')&&!el.classList.contains('swirl'));
    const wind=section.classList.contains('wind-tunnel'), logo=section.classList.contains('website');
    const leads=wind||logo ? lines.map((_,i)=>i) : [1,3,5,9,13];
    const team=crew(section,5+(prints.length||leads.length),n+1);
    const article=document.body.classList.contains('story');
    let name,body,width,height,box,link,strokes,photos;
    let current=-1,frame=0,started,inView=false;
    function measure() {
      visual.style.transform='';
      prints.forEach(el=>el.style.transform='');
      const root=section.getBoundingClientRect(), bounds=visual.getBoundingClientRect();
      width=root.width; height=root.height;
      box=relative(visual,root);
      link=action&&relative(action,root);
      strokes=lines.map(el=>penPath(el,bounds));
      photos=prints.map((el,i)=>{
        const r=relative(el,bounds);
        const side=i===1?1:-1;
        const angle=parseFloat(getComputedStyle(el).rotate)*Math.PI/180||0;
        return {cx:r.x+r.w/2,cy:r.y+r.h/2,angle,side,
          dx:side*(el.offsetWidth/2-7),dy:(i===2?1:-1)*(el.offsetHeight/2-7)};
      });
      name=writer(heading,section);
      body=writer(one('p',section),section);
    }
    function draw(t) {
      const drag=settle(range(t,.08,.62));
      const scale=mix(.61,1,drag);
      const dx=(1-drag)*width*(n%2 ? .105:-.105),dy=(1-drag)*height*.105;
      const left=box.x+dx+box.w*(1-scale)/2,top=box.y+dy+box.h*(1-scale)/2;
      const local=(x,y)=>({x:left+x*scale,y:top+y*scale});
      function move(id,target,a,b,fromX,fromY) {
        const u=curve(t,a-.135,a);
        const pos=fly({x:fromX,y:fromY},target,u,id%2 ? -.19:.17);
        const release=curve(t,b,b+.1);
        pos.x+=release*(id%2?-34:39); pos.y+=release*(id%3?34:-28);
        team[id].point(pos,windowed(t,a,b,.1),pulse(t,a,.055),range(t,a,a+.102));
      }
      [name,body].forEach((write,i)=>{
        const start=i?.30:.115,end=i?.83:.51;
        const point=write(range(t,start,end));
        move(i,point.pointer||point,start,end,point.x+(i?140:-60),point.y+(i?100:-80));
        team[i].type(point,point.h*(i?1:.79),windowed(t,start,end-.025,.025));
      });
      if (link) {
        const progress=curve(t,.66,.9);
        action.style.opacity=curve(t,.64,.7);
        action.style.clipPath=progress===1?'':'inset(-4px '+(100-100*progress)+'% -4px -4px)';
        move(4,{x:link.x+link.w*progress,y:link.y+link.h},.66,.9,link.x+60,link.y+105);
      }
      const opacity=windowed(t,.11,.52,.085);
      team[2].select({x:left,y:top,w:box.w*scale,h:box.h*scale},opacity);
      move(2,local(0,0),.085,.58,left-86,top+90);
      move(3,local(box.w,box.h),.123,.64,left+box.w+84,top+box.h-110);
      visual.style.transform=drag===1?'':'translate('+dx+'px,'+dy+'px) scale('+scale+')';
      visual.style.opacity=curve(t,.05,.28);
      prints.forEach((el,i)=>{
        const a=.1+.16*i,b=.55+.18*i,rem=1-settle(range(t,a,b));
        const {cx,cy,angle,side,dx,dy}=photos[i];
        const x=side*box.w*.32*rem,y=box.h*.59*rem,r=side*.65*rem;
        // The parent already carries the final print rotation. Rotate both the
        // drag vector and grip about the same center as the photographed page.
        const px=cx+x*Math.cos(angle)-y*Math.sin(angle)+dx*Math.cos(r+angle)-dy*Math.sin(r+angle);
        const py=cy+x*Math.sin(angle)+y*Math.cos(angle)+dx*Math.sin(r+angle)+dy*Math.cos(r+angle);
        el.style.transform=rem ? 'translate('+x+'px,'+y+'px) rotate('+r+'rad)':'';
        el.style.opacity=curve(t,a-.04,a+.1);
        move(5+i,local(px,py),a,b,left+box.w/2,top+box.h);
      });
      strokes.forEach((stroke,i)=>{
        const lead=leads.indexOf(i);
        const a=logo?.14+i*.09:wind?.13+i*.079:.11+i*.023;
        const b=logo?.7+i*.058:wind?.62+i*.072:.62+i*.021;
        const fraction=curve(t,a,b),tip=stroke(fraction);
        lines[i].style.fillOpacity=fraction===1?'':fraction;
        if (lead!==-1) move(5+lead,local(tip.x,tip.y),a,b,left+box.w*(lead%2),top+box.h*(1-lead%2));
      });
    }
    function advance(now) {
      frame=0;
      const top=section.getBoundingClientRect().top;
      const progress=range(innerHeight-top,.22*Math.min(height,innerHeight),innerHeight);
      if (started==null && (progress>0||article)) started=now;
      const elapsed=started==null ? 0:(now-started)/2180;
      const scrub=article?0:Math.min(progress,elapsed*1.42);
      current=top<-.52*height ? 1:Math.min(1,Math.max(current,elapsed,scrub));
      draw(current);
      if (inView && current<1 && started!=null) frame=requestAnimationFrame(advance);
    }
    function schedule() { if (!frame&&inView) frame=requestAnimationFrame(advance) }
    new IntersectionObserver(([entry])=>{
      inView=entry.isIntersecting;
      if (!inView && entry.boundingClientRect.top>=innerHeight) {
        current=-1; started=null;
      }
      if (inView) { measure(); schedule() }
    },{threshold:[0,.08,.17,.24,.4,.7]}).observe(section);
    addEventListener('scroll',()=>{if(inView&&started==null)schedule()},{passive:true});
    new ResizeObserver(()=>{ if (inView) { measure(); schedule() } }).observe(section);
    section.addEventListener('focusin',()=>{ if(!name)measure(); current=1; draw(1) });
    document.fonts.ready.then(()=>{ if(inView){measure();schedule()} });
  }

  // Reuse the same text and selection tools in the website write-up.
  function typeDemo(button) {
    const words=all(':scope > span',button);
    const hands=crew(button,4);
    let frame=0;
    function play() {
      cancelAnimationFrame(frame);
      words.forEach(el=>el.style.transform='');
      const root=button.getBoundingClientRect();
      const boxes=words.map(el=>relative(el,root));
      const write=words.map(el=>writer(el,button));
      const start=performance.now();
      function run(now) {
        const time=now-start;
        boxes.forEach((box,i)=>{
          const t=time-185*i, f=settle(range(t,780,1610)), s=.48+.52*f;
          const shift=(1-f)*(i?1:-1)*box.h*.35;
          const m={x:box.x+box.w*(1-s)/2,y:box.y+shift+box.h*(1-s)/2,w:box.w*s,h:box.h*s};
          const p=write[i](range(t,95,640));
          const pt={x:m.x+(p.x-box.x)*s,y:m.y+(p.y-box.y)*s};
          const alpha=windowed(t,140,1570,180);
          const a={x:m.x+m.w,y:m.y+m.h};
          words[i].style.transform=f===1?'':'translateY('+shift+'px) scale('+s+')';
          hands[i].type(pt,m.h*.76,windowed(t,120,596,72));
          hands[i].point(fly(pt,a,curve(t,640,790)),alpha,pulse(t,780,90),range(t,775,940));
          hands[i].select(m,windowed(t,759,1460,119));
          hands[i+2].point(fly({x:m.x+30,y:0},m,curve(t,440,780)),alpha*curve(t,440,610),pulse(t,780,90));
        });
        if (time<2060) frame=requestAnimationFrame(run);
      }
      frame=requestAnimationFrame(run);
    }
    button.onclick=play;
    const watch=new IntersectionObserver(entries=>{
      if (entries[0].isIntersecting) { watch.disconnect(); play() }
    },{threshold:.55});
    watch.observe(button);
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
    const demo=one('.type-demo');
    if (demo) {demo.disabled=false; typeDemo(demo)}
  }


  const stage = one('.stage');
  if (stage && !motion.matches) opening(stage);
})();
