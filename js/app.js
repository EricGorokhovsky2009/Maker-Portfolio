(() => {
  'use strict';
  if (document.documentElement.classList.contains('embed')) return;
  const one = (s, root = document) => root.querySelector(s);
  const all = (s, root = document) => [...root.querySelectorAll(s)];
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const focusSelector = CSS.supports('selector(:focus-visible)') ? ':focus-visible' : ':focus';
  const stage = one('.sequence .stage');
  let enabled=false, started=false;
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
  const palette = ['#65aeff','#bda6ff','#e3efff','#64e9c5','#82caff','#77e4ff','#ffa4cf','#8bdfd0','#fafcff','#899fff'];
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
            if (!click) click=element(layer,'tap',color);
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
          if (!caret) caret=element(layer,'caret',color);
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

  // Read one point per moving pen. A detached path avoids forcing a
  // page layout while the other cursors are still changing text and photos.
  function penPath(path,root) {
    const m=path.getScreenCTM(), shape=path.cloneNode(false);
    const length=path.getTotalLength();
    let previous,tip;
    return t=>{
      if (t===previous) return tip;
      previous=t;
      path.style.strokeDasharray=t===1?'':length;
      path.style.strokeDashoffset=t===1?'':(1-t)*length;
      const pt=shape.getPointAtLength(t*length).matrixTransform(m);
      tip={x:pt.x-root.left,y:pt.y-root.top};
      return tip;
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
    const leading=parseFloat(getComputedStyle(el).lineHeight);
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
      // Font bounding boxes can overlap adjacent rows of large display type.
      // Clip at the line breaks so the next row never peeks through.
      const step=leading||box.height||h||1;
      const top=Math.max(0,Math.round((y+h*.5)/step-.5)*step);
      const bottom=top+step;
      el.style.clipPath = t === 1 ? '' : 'polygon(-5% -10%,105% -10%,105% '+top+'px,'+
        x+'px '+top+'px,'+x+'px '+bottom+'px,-5% '+bottom+'px)';
      el.style.opacity = t < 1/letters.length ? '0' : '';
      const point={x:box.left-root.left+x,y:box.top-root.top+y+h*.7};
      const next=letters[index+1];
      if (count<1) point.x=box.left-root.left+(glyph?.start||0);
      else if (next) {
        const dest={x:box.left-root.left+next.x,y:box.top-root.top+next.y+h*.7};
        point.pointer=fly(point,dest,count%1,Math.abs(y-next.y)>1 ? .065:0);
      }
      return {...point,h};
    };
  }

  function deckRenderer(stage, refresh) {
    const canvas=document.createElement('canvas');
    if (!canvas.transferControlToOffscreen || !window.Worker) return null;
    let worker, ready=false, busy=false, pending, targets, dead=false;
    function fallback() {
      dead=true;
      worker?.terminate();
      stage.classList.remove('model-ready');
      canvas.remove();
      targets=null;
      refresh();
    }
    // The renderer can take longer than a frame on older GPUs. Overwrite
    // any waiting pose so it always sees the latest scroll and pointer.
    function send() {
      if (!ready || busy || !pending || dead) return;
      busy=true;
      worker.postMessage(pending);
      pending=null;
    }
    async function load() {
      const surface=canvas.transferControlToOffscreen();
      worker=new Worker('js/deck.js?v=c3dcecf763',{type:'module'});
      worker.onerror=fallback;
      worker.onmessage=({data})=>{
        if (data.lost) return fallback();
        if (data.ready) ready=true;
        else {
          busy=false;
          if (!targets) refresh();
          targets=data.targets;
        }
        send();
      };
      const [bytes,screen]=await Promise.all([
        fetch('assets/models/deck.json?v=c47037eba8').then(r=>r.arrayBuffer()),
        fetch('assets/img/gradient-deck/library.webp?v=a800af2423').then(r=>r.blob())
      ]);
      if (!dead) worker.postMessage({canvas:surface,bytes,screen},[surface,bytes]);
    }
    canvas.className='model';
    canvas.setAttribute('aria-hidden','true');
    canvas.style.opacity=0;
    stage.append(canvas);
    load().catch(fallback);
    return {
      canvas,
      draw(w,h,...pose) {
        if (dead) return null;
        pending={size:[w,h,devicePixelRatio],pose};
        send();
        return targets;
      }
    };
  }

  // A crossing starts a timed edit. Scrolling faster can hurry it along,
  // but stopping the wheel never parks a cursor in the middle of a word.
  // Distance is measured in viewport heights past the starting line.
  function playThrough(duration,undo=duration*.55) {
    let value=0,goal=0,last;
    return (now,distance,schedule,force,exit=-1)=>{
      if(force!==undefined) {
        value=goal=force;
      } else {
        // Leave space between the two thresholds for touchpad bounce.
        if(distance<=-.06 || exit>=0) goal=0;
        else if(distance>=0 && exit<-.1) goal=1;
        const dt=last===undefined ? 0 : Math.max(0,Math.min(60,now-last));
        if(goal===1) {
          const lead=range(distance,.10,.75);
          value=Math.min(1,value+dt*Math.max(1/duration,(lead-value)/365));
        } else {
          const lead=1-range(-distance,.065,.34);
          const rate=exit>=0 ? 1/Math.min(undo,760) : Math.max(1/undo,(value-lead)/150);
          // Hurrying past a section must still show the undo before it clips.
          value=Math.max(0,Math.min(1-curve(exit,0,.86),value-dt*rate));
        }
      }
      last=value===goal ? undefined : now;
      if(last!==undefined) schedule();
      return value;
    };
  }

  // Use the trailing edge of the actual artwork. Long pictures stay intact
  // until their lower portion reaches the upper third of the viewport.
  const readerBar=one('.reader-nav');
  const headingEdge=readerBar ? 94 : one('.site-nav') ? 52 : 34;
  function departure(top,height,clearance=readerBar ? 114 : 76) {
    const edge=Math.min(innerHeight*.34,Math.min(innerHeight*.14,clearance)+height*.72);
    return 1-(top+height)/edge;
  }

  function opening(stage) {
    const title = one('.mast');
    const words = all(':scope > span', title);
    const links=all('.top nav a');
    const samples=all('.sample',stage);
    const caption = one('.byline p');
    const replay = one('.replay');
    replay.hidden=!enabled;
    replay.disabled=true;
    const team=crew(stage.parentElement,10);
    const highlight=element(one('.crew',stage.parentElement),'highlight');
    let edit, downStroke, replayStrokes, art;
    const introLength = 4090;
    const spread=playThrough(1080,920);
    const clearCaption=playThrough(740,810);
    let w,h,rects,writeCaption,previous=null,frame=0;
    let intro = !enabled || (location.hash && location.hash!=='#home') || scrollY>innerHeight*.35 ? introLength : 0;
    let visible=true,goal=0,lastIntro=-1;
    function measure() {
      w=stage.clientWidth; h=stage.clientHeight;
      const elements=[title,...words,...samples];
      const transforms=elements.map(el=>el.style.transform);
      elements.forEach(el=>el.style.transform='');
      const bounds = stage.getBoundingClientRect();
      rects = [...words, ...links].map(el => {
        const b = el.getBoundingClientRect();
        const stops = [];
        const r = document.createRange();
        for (let j=1; el.parentElement===title && j<=el.firstChild?.length; j++) {
          r.setStart(el.firstChild, 0);
          r.setEnd(el.firstChild, j);
          stops.push(Math.min(1, r.getBoundingClientRect().width / b.width));
        }
        return { x:b.left-bounds.left, y:b.top-bounds.top, w:b.width, h:b.height, stops };
      });
      writeCaption=writer(caption,stage);
      art=samples.map(el=>{
        const rect=relative(el,bounds);
        const theta=(parseFloat(getComputedStyle(el).rotate)||0)*Math.PI/180;
        const screen=one('.printed-screen',el);
        const display=screen && {
          el:screen, x:screen.offsetLeft-el.offsetWidth/2, y:screen.offsetTop-el.offsetHeight/2,
          w:screen.offsetWidth, h:screen.offsetHeight
        };
        return {cx:rect.x+rect.w/2,cy:rect.y+rect.h/2,width:el.offsetWidth,height:el.offsetHeight,theta,display,
          strokes:all('path',el).map(line=>({line,pen:penPath(line,bounds)}))};
      });
      // Translators can wrap or replace the last text node. Skip the word
      // selection in that case and keep typing the translated sentence.
      const word='school', text=caption.lastChild, offset=text?.data?.indexOf(word) ?? -1;
      edit=null;
      if (offset>=0) {
        const selection=document.createRange();
        selection.setStart(text,offset);
        selection.setEnd(text,offset+word.length);
        const box=relative(selection,bounds), length=caption.textContent.length;
        const index=caption.textContent.lastIndexOf(word);
        edit={box,start:index/length,end:Math.min(1,(index+word.length+.9)/length)};
        highlight.style.width=box.w+'px'; highlight.style.height=box.h+'px';
      }
      replayStrokes=all('path',replay).map(line=>penPath(line,bounds));
      downStroke=penPath(one('.down path'),bounds);
      elements.forEach((el,i)=>el.style.transform=transforms[i]);
      lastIntro = -1;
      scroll();
    }
    function scroll() {
      goal=range(scrollY,0,h);
      queue();
    }
    function queue() {
      if (!frame && visible && !document.hidden) frame = requestAnimationFrame(draw);
    }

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

      // Keep navigation readable while the handles snap into place.
      [2,6,7].forEach((i,j)=>{
        const box=rects[j+2], a=starts[i]+240;
        const finish=a+390;
        const edge=curve(t,a,finish);
        const b={...box,w:box.w*edge};
        team[i].select(b,windowed(t,a,finish+142,100));
        points[i]={x:b.x+b.w,y:b.y+b.h};
        pressure[i]=pulse(t,a,90);
        impact[i]=range(t,finish,finish+190);
      });
      // Draw the replay arrow in two strokes before joining the assembly.
      const arc=replayStrokes[0](curve(t,140,795));
      const head=replayStrokes[1](curve(t,842,1090));
      points[3]=fly(arc,head,curve(t,795,842));

      pressure[3]=Math.max(pulse(t,154,72),pulse(t,1090,83));
      impact[3]=range(t,1090,1300);

      // Select the typed word, then finish the sentence.
      const erase=curve(t,1580,1870);
      const amount=!edit ? range(t,310,2580) : t<1530 ? range(t,310,1530)*edit.end :
        t<1930 ? edit.end : mix(edit.start,1,range(t,1930,2580));
      const cap=writeCaption(amount);
      const selecting=edit && t>=1530 && t<1930;
      const selectionX=selecting ? mix(edit.box.x+edit.box.w,edit.box.x,erase) : 0;
      highlight.style.opacity=selecting ? .43 : 0;
      if (selecting) highlight.style.transform='translate('+selectionX+'px,'+edit.box.y+'px) scaleX('+erase+')';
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

    // Two pointers grip opposite corners of a photo. The same rotation
    // moves the print and its grip points, including on portrait layouts.
    const actions=[
      {pair:[0,8],start:1630,end:2550,dx:-.32,dy:.11,turn:-.42},
      {pair:[3,6],start:1480,end:2360,dx:.04,dy:.32,turn:.29},
      {pair:[5,9],start:1990,end:3080,dx:-.04,dy:.43,turn:.49},
      {pair:[2,7],start:1360,end:2280,dx:.38,dy:-.06,turn:.38},
      {pair:[1,4],start:2800,end:3340,dx:-.17,dy:.18,turn:-.38}
    ];
    // Reveal the launcher at its final resolution. The two tips stay on the
    // corners of that same crop as the drawing rotates and moves.
    function printScreen(display,progress,x,y,angle) {
      const a=curve(progress,0,1);
      display.el.style.clipPath=a===1?'':'inset('+(50*(1-a))+'%)';
      return sign=>{
        const u=display.x+sign*a*display.w/2,v=display.y+sign*a*display.h/2;
        return {x:x+u*Math.cos(angle)-v*Math.sin(angle),y:y+u*Math.sin(angle)+v*Math.cos(angle)};
      };
    }
    function placeWork(t,points) {
      function work(id,tip,start,end) {
        const hand=points[id];
        const pos=fly(hand.pos,tip,curve(t,start-322,start),id%2 ? -.18:.14);
        const exit=curve(t,end+45,end+340);
        pos.x+=exit*(id%2?1:-1)*(46+id*7);
        pos.y+=exit*(id%3===0?-58:54);
        const alpha=curve(t,starts[id],starts[id]+92)*(1-exit);
        const pressure=Math.max(hand.press||0,pulse(t,start,92),pulse(t,end,91));
        const ring=t<start?hand.ring:t<end?range(t,start,start+170):range(t,end,end+185);
        team[id].point(pos,alpha,pressure,ring);
      }
      samples.forEach((el,i)=>{
        const {pair,start,end,dx,dy,turn}=actions[i];
        const {cx,cy,width,height,theta,strokes,display}=art[i];
        const left=1-settle(range(t,start,end));
        const x=w*dx*left,y=h*dy*left,r=turn*left,s=1-.48*left;
        const angle=theta+r;
        const xo=cx+x*Math.cos(theta)-y*Math.sin(theta);
        const yo=cy+x*Math.sin(theta)+y*Math.cos(theta);
        el.style.opacity=curve(t,start-52,start+191);
        el.style.transform=left?'translate('+x+'px,'+y+'px) rotate('+r+'rad) scale('+s+')':'';
        const corner=display && printScreen(display,range(t,end+138,end+410),xo,yo,angle);
        pair.forEach((id,k)=>{
          const u=(width/2-5)*(k?1:-1)*s,v=(height/2-5)*(k?1:-1)*s;
          const grip={x:xo+u*Math.cos(angle)-v*Math.sin(angle),y:yo+u*Math.sin(angle)+v*Math.cos(angle)};
          if (corner) {
            const tip=fly(grip,corner(k?1:-1),curve(t,end,end+138));
            work(id,tip,start,end+410);
          } else if (strokes[k]) {
            const begin=end+110,finish=begin+780+k*140;
            const pen=strokes[k].pen(curve(t,begin,finish));
            work(id,fly(grip,pen,curve(t,end,begin)),start,finish);
          } else work(id,grip,start,end);
        });
      });
    }
    // When leaving the cover, hands pull the prints apart. Scroll back to
    // put them in exactly the same places without retriggering the intro.
    function fanOut(p) {
      samples.forEach((el,i)=>{
        const {cx,cy,width,height,theta,display}=art[i];
        const start=display ? .16 : .018+i*.012;
        const side=Math.max(-2,Math.min(2,(cx/w-.5)*8));
        const k=curve(p,start,.63)*(.38+.62*curve(goal,.12,.65));
        const dx=k*side*width*.22, dy=-k*height*(.42+i*.08);
        const r=k*side*.21;
        el.style.transform=k?'translate('+dx+'px,'+dy+'px) rotate('+r+'rad)':'';
        const opacity=windowed(p,display ? .035 : start+.039,.5,.055)*curve(p,0,.05);
        const x=cx+dx*Math.cos(theta)-dy*Math.sin(theta);
        const y=cy+dx*Math.sin(theta)+dy*Math.cos(theta);
        const angle=theta+r;
        const corner=display && printScreen(display,1-range(p,.035,.115),x,y,angle);
        actions[i].pair.forEach((id,j)=>{
          const sign=j?1:-1,reach=display ? 0 : 1-curve(p,0,start+.04);
          const u=sign*(width/2-5+54*reach),v=sign*(height/2-5+36*reach);
          const grip={x:x+u*Math.cos(angle)-v*Math.sin(angle),y:y+u*Math.sin(angle)+v*Math.cos(angle)};
          const tip=corner ? fly(corner(sign),grip,curve(p,.115,.17)) : grip;
          team[id].point(tip,opacity,pulse(p,start+.045,.04),range(p,start+.045,start+.14));
        });
      });
    }
    function draw(now) {
      frame=0;
      // Advance only by frames we actually display. Expensive first paints
      // and suspended tabs cannot silently eat the rest of the lettering.
      const dt=previous===null?0:Math.max(0,now-previous);
      previous=now;
      intro=Math.min(introLength,Math.max(intro+Math.min(dt,34),introLength*curve(goal,.24,.66)));
      const p=intro===introLength ? spread(now,goal-.145,queue,!enabled ? 0 : goal>=.88 ? 1 : undefined) : 0;
      if (intro!==lastIntro) {
        placeWork(intro,compose(intro));
        lastIntro=intro;
        document.documentElement.classList.remove('opening');
        stage.classList.toggle('building',intro<introLength);
      }
      const locked=intro<introLength||p>0;
      if (replay.disabled!==locked) replay.disabled=locked;

      const fade=enabled ? curve(goal,.08,.62) : 0;
      title.style.transform=fade?'translateY('+(-fade*40)+'%) scale('+(1+.18*fade)+')':'';
      title.style.opacity=1-fade;
      if (intro===introLength) {
        stage.classList.toggle('building',p>0&&p<1);
        fanOut(p*.63);
        const erase=clearCaption(now,goal-.61,queue,!enabled ? 0 : goal>=.96 ? 1 : undefined);
        const tip=writeCaption(1-range(erase,.07,.92));
        const a=windowed(erase,.065,.93,.065);
        team[4].point(tip.pointer||tip,a);
        team[4].type(tip,tip.h,a);
        team[5].point(downStroke(1-curve(erase,.18,.85)),windowed(erase,.18,.85,.13));
      }
      if (intro<introLength) queue();
    }
    replay.onclick=()=>{ intro=0; previous=null; queue() };
    addEventListener('cursormotion',()=>{
      replay.hidden=!enabled;
      intro=enabled && scrollY<innerHeight*.35 ? 0 : introLength;
      lastIntro=-1;
      previous=null;
      scroll();
    });

    addEventListener('scroll',scroll,{passive:true});
    document.addEventListener('visibilitychange',()=>{ previous=null; queue() });

    new IntersectionObserver(([entry]) => {
      visible=entry.isIntersecting;
      if (!visible) previous=null;
      document.body.classList.toggle('overview',entry.intersectionRatio>.5);
      queue();
    },{threshold:[0,.5,.75]}).observe(stage);
    new ResizeObserver(()=>{
      if (stage.clientWidth!==w || stage.clientHeight!==h) measure();
    }).observe(stage);
    measure();
    if (document.fonts.status!=='loaded') document.fonts.ready.then(measure);
  }

  function filmEdits(section,n) {
    const visual=one('.visual',section), heading=one('h1,h2',section);
    const prints=all('.print',visual), action=one('.open',section);
    const lines=all('.art path',visual).filter(el=>!el.closest('defs')&&!el.classList.contains('swirl'));
    const consoleBuild=section.classList.contains('console');
    const smoke=one('.smoke',visual);
    if(smoke) smoke.progress=Array(lines.length).fill(0);
    const stage=one('.frame',section);
    const team=crew(stage,5+(consoleBuild?10:prints.length||lines.length),n+1);
    const article=document.body.classList.contains('story');
    let name,body,width,height,box,link,strokes,photos;
    let model, mx=0, my=0,dirty=true;
    function invalidate() {
      dirty=true;
      schedule();
    }
    // Only fetch the large CAD files as the reader approaches this project.
    if (consoleBuild) {
      const nearby=new IntersectionObserver(([entry])=>{
        if (!entry.isIntersecting) return;
        nearby.disconnect();
        model=deckRenderer(visual,invalidate);
        if (model) {
          measure();
          model.draw(box.w,box.h,0,0,0,0,Array(10).fill(0));
        }
      },{rootMargin:'85% 0px'});
      nearby.observe(section);
      visual.addEventListener('pointermove',e=>{
        if (!enabled || e.pointerType==='touch') return;
        const b=visual.getBoundingClientRect();
        mx=(e.clientX-b.left)/b.width-.5;
        my=(e.clientY-b.top)/b.height-.5;
        invalidate();
      });
      visual.addEventListener('pointerleave',()=>{ mx=my=0; invalidate() });
    }
    const build=playThrough(article?1910:2220,1150);
    let current=-1,frame=0,inView=false,firstY,lastY;
    function measure() {
      dirty=true;
      visual.style.transform='';
      prints.forEach(el=>el.style.transform='');
      const root=stage.getBoundingClientRect(), bounds=visual.getBoundingClientRect();
      width=root.width; height=root.height;
      box=relative(visual,root);
      firstY=Math.min(box.y,relative(heading,root).y);
      link=action&&relative(action,root);
      const copy=relative(one('.film-copy',stage),root);
      lastY=Math.max(box.y+box.h,copy.y+copy.h);
      strokes=lines.map(el=>penPath(el,bounds));
      photos=prints.map((el,i)=>{
        const r=relative(el,bounds);
        const side=i===1?1:-1;
        const angle=parseFloat(getComputedStyle(el).rotate)*Math.PI/180||0;
        return {cx:r.x+r.w/2,cy:r.y+r.h/2,angle,side,
          dx:side*(el.offsetWidth/2-7),dy:(i===2?1:-1)*(el.offsetHeight/2-7)};
      });
      name=writer(heading,stage);
      body=writer(one('p',stage),stage);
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
        team[id].point(pos,windowed(t,a,b,Math.min(.1,a,1-b)),pulse(t,a,.055),range(t,a,a+.102));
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
      if (model) {
        const starts=[.29,.39,.21,.17,.27,.22,.46,.5,.14,.18];
        const built=starts.map((a,i)=>settle(range(t,a,a+.36+.04*(i%3))));
        const parts=model.draw(box.w,box.h,curve(t,.13,.9),mx,my,2180*t,built);
        if (parts) {
          model.canvas.style.opacity=1;
          visual.classList.add('model-ready');
          parts.forEach((pt,i)=>move(5+i,local(pt.x,pt.y),starts[i],starts[i]+.36+.04*(i%3),
            left+box.w*(i%2),top+box.h*(i%3)/2));
        }
      }
      prints.forEach((el,i)=>{
        const a=.1+.16*i,b=.55+.18*i,rem=1-settle(range(t,a,b));
        const {cx,cy,angle,side,dx,dy}=photos[i];
        const x=side*box.w*.32*rem,y=box.h*(width<740?-.34:.59)*rem,r=side*.65*rem;
        // The parent already carries the final print rotation. Rotate both the
        // drag vector and grip about the same center as the photographed page.
        const px=cx+x*Math.cos(angle)-y*Math.sin(angle)+dx*Math.cos(r+angle)-dy*Math.sin(r+angle);
        const py=cy+x*Math.sin(angle)+y*Math.cos(angle)+dx*Math.sin(r+angle)+dy*Math.cos(r+angle);
        el.style.transform=rem ? 'translate('+x+'px,'+y+'px) rotate('+r+'rad)':'';
        el.style.opacity=curve(t,a-.04,a+.1);
        move(5+i,local(px,py),a,b,left+box.w/2,top+box.h);
      });
      strokes.forEach((stroke,i)=>{
        const a=.13+i*.062;
        const b=.61+i*.072;
        const fraction=curve(t,a,b),tip=stroke(fraction);
        if (smoke) smoke.progress[i]=fraction;
        move(5+i,local(tip.x,tip.y),a,b,left+box.w,top+box.h*(i+1)/6);
      });
    }
    function advance(now) {
      frame=0;
      if (!inView) return;
      const previous=current;
      const top=section.getBoundingClientRect().top;
      const trigger=Math.max(.5,Math.min(.65,.78-firstY/innerHeight));
      const force=!enabled || action?.matches(focusSelector) ? 1 :
        top+lastY<=0 || top>=innerHeight ? 0 : undefined;
      const exit=departure(top+firstY,lastY-firstY);
      current=build(now,article ? 0 : trigger-top/innerHeight,schedule,force,exit);
      // Moving the page alone doesn't change the finished CAD pose.
      if (dirty || current!==previous) {
        draw(current);
        stage.classList.remove('waiting-for-pen');
      }
      dirty=false;
    }
    function schedule() { if (!frame&&inView) frame=requestAnimationFrame(advance) }
    new IntersectionObserver(([entry])=>{
      inView=entry.isIntersecting;
      if (inView) {
        measure();
        schedule();
      } else {
        cancelAnimationFrame(frame);
        frame=0;
        if(current!==-1) current=build(0,0,schedule,0);
      }
    },{rootMargin:'12% 0px'}).observe(section);
    addEventListener('scroll',schedule,{passive:true});
    new ResizeObserver(()=>{
      if (inView) { measure(); schedule() }
    }).observe(stage);
    section.addEventListener('focusin',()=>{
      if(!name) measure();
      current=build(0,0,schedule,1);
      draw(1);
    });
    section.addEventListener('focusout',schedule);
    addEventListener('cursormotion',()=>{
      if (enabled) build(0,0,schedule,0);
      schedule();
    });
    if (document.fonts.status!=='loaded')
      document.fonts.ready.then(()=>{ if(inView){measure();schedule()} });
  }

  // The same timed motion drives headings, photos, index arrows and charts.
  function animateOnScroll(target,prepare,trigger,duration,maxLead=1) {
    const play=playThrough(duration);
    // Prevent a flash of the finished content on a direct section link.
    target.classList.add('waiting-for-pen');
    const pinned=target.closest('header');
    const article=target.closest('section[id]');
    const edge=target.matches('h1,h2,h3,.heading-row p') ? headingEdge : undefined;
    const sticky=target.closest('.article-heading,.drawing,.test');
    let frame=0,visible=false,draw,last;
    function paint(now) {
      frame=0;
      if(!visible) return;
      const top=target.getBoundingClientRect().top-(target.shiftY||0);
      const focused=target.contains(document.activeElement) && document.activeElement.matches(focusSelector);
      const height=target.offsetHeight;
      const force=!enabled || focused ? 1 : (top+height<=0 || top>=innerHeight) ? 0 : undefined;
      const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-1;
      const distance=Math.min(maxLead,trigger-top/innerHeight);
      // A link can land right in the erase zone, especially with small
      // screens. Keep its heading until the section itself has scrolled by.
      const anchored=article && location.hash==='#'+article.id && article.getBoundingClientRect().top>=-1;
      const fixed=sticky && getComputedStyle(sticky).position==='sticky' && sticky.getBoundingClientRect().top>=0;
      const exit=pinned || scrollY<=0 || anchored || fixed ? -1 : departure(top,height,edge);
      const t=play(now,atEnd ? Math.max(0,distance) : distance,schedule,force,exit);
      if(last!==t) draw(t);
      target.classList.remove('waiting-for-pen');
      last=t;
    }
    function schedule() {
      if (!frame&&visible) frame=requestAnimationFrame(paint);
    }
    function measure(){
      if(!visible) return;
      draw=prepare();
      last=null;
      schedule();
    }
    // A photo waiting below its final position must stay in range while it moves.
    new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible) measure();
      else if(last!=null) {
        play(0,0,schedule,0);
        if (last!==0) draw(0);
        last=0;
      }
    },{rootMargin:'40% 0px'}).observe(target);
    new ResizeObserver(measure).observe(target);
    // A deliberate navigation can revisit a finished section from either side.
    // Ordinary upward scrolling still reverses its current edit.
    function restart() {
      if (!enabled) return schedule();
      play(0,0,schedule,0);
      if(draw) {
        draw(0);
        last=0;
      }
      schedule();
    }
    addEventListener('cursormotion',()=>enabled ? restart() : schedule());
    article?.addEventListener('compose',restart);
    // Changing an assembly step or file can replace the text without resizing it.
    if(target.matches('#title,#text,#need,.files h2,.code-window')) {
      new MutationObserver(()=>{
        measure();
        restart();
      }).observe(target,{childList:true,subtree:true,characterData:true});
    }
    target.addEventListener('focusin',schedule);
    target.addEventListener('focusout',schedule);
    addEventListener('scroll',schedule,{passive:true});
    document.fonts.ready.then(measure);
  }

  // Each row has its own crossing, including the rows below the fold on a phone.
  // One hand rules the row and then draws the arrow, the other two fill it in.
  function drawIndexRow(row,index) {
    const title=one('span',row),date=one('time',row),photo=one('img',row);
    const [pen,scribe,artist]=crew(row,date||photo ? 3 : 2,index*3);
    const delay=Math.min(index*92,420);
    row.classList.add('edited');
    animateOnScroll(row,()=>{
      const bounds=row.getBoundingClientRect();
      const write=typeLine(title,row,scribe);
      const stamp=date&&typeLine(date,row,artist);
      const thumb=photo&&relative(photo,bounds);
      const arrow=penPath(one('svg path',row),bounds);
      const line=photo ? row.clientHeight : 0;
      const ruled=!date || index>0;
      const end={x:bounds.width,y:line};
      return progress=>{
        const t=range(progress*(1440+delay),delay,1440+delay);
        const u=curve(t,.05,.41);
        if(ruled) row.style.setProperty('--rule',u);
        const tip=arrow(curve(t,.57,.88));
        const from=ruled ? {x:u*end.x,y:line} : {x:end.x+16,y:line-32};
        const point=fly(from,tip,curve(t,.41,.57),-.17);
        const leave=curve(t,.89,1);
        pen.point({x:point.x+leave*18,y:point.y-leave*20},
          curve(t,ruled?0:.4,ruled?.08:.55)*(1-leave),pulse(t,.57,.06),range(t,.57,.73));
        write(range(t,.14,.93));
        if(stamp) stamp(range(t,.02,.55));
        if(thumb) {
          const k=curve(t,.075,.54);
          photo.style.clipPath=k===1?'':'inset(0 '+(100-100*k)+'% '+(100-100*k)+'% 0)';
          const box={...thumb,w:thumb.w*k,h:thumb.h*k};
          const a=windowed(t,.075,.545,.075);
          artist.select(box,a);
          artist.point({x:box.x+box.w,y:box.y+box.h},a,pulse(t,.08,.05),range(t,.075,.22));
        }
      };
    },.86,1440+delay);
  }

  function drawRule(section) {
    const pen=crew(section,1,4)[0];
    section.classList.add('edited','ruled');
    animateOnScroll(section,()=>{
      const width=section.clientWidth;
      return t=>{
        const x=curve(t,.075,.9);
        section.style.setProperty('--rule',x);
        pen.point({x:x*width,y:0},windowed(t,.08,.91,.08),pulse(t,.08,.05),range(t,.08,.25));
      };
    },.9,830);
  }

  function writeBlocks(container,blocks,lead=0) {
    if(!blocks.length) return;
    const hands=crew(container,blocks.length,2);
    container.classList.add('edited');
    blocks.forEach((el,i)=>{
      const duration=Math.min(1620,790+el.textContent.length*3);
      const delay=lead+(i%4)*88;
      animateOnScroll(el,()=>{
        const write=typeLine(el,container,hands[i]);
        return t=>write(range(t*(duration+delay),delay,duration+delay));
      },.84,duration+delay);
    });
  }

  // Pull open an intact control or diagram without moving its hit area.
  function drawPanel(panel,container,index) {
    const hand=crew(container,1,index+3)[0];
    animateOnScroll(panel,()=>{
      const rect=relative(panel,container.getBoundingClientRect());
      return t=>{
        const w=curve(t,.075,.78), h=curve(t,.1,.86);
        const box={x:rect.x,y:rect.y,w:w*rect.w,h:h*rect.h};
        const opacity=windowed(t,.09,.87,.09);
        panel.style.clipPath=t===1?'':'inset(-2px '+(100-w*100)+'% '+(100-h*100)+'% -2px)';
        hand.select(box,opacity);
        hand.point({x:box.x+box.w,y:box.y+box.h},opacity,pulse(t,.09,.065),range(t,.09,.26));
      };
    },.84,850+index%4*95);
  }


  // Both handles follow the same transform as the actual picture.
  function gripPicture(el,container,hands,angle=0) {
    const old=el.style.transform;
    el.style.transform='';
    const box=relative(el,container.getBoundingClientRect());
    el.style.transform=old;
    const w=el.offsetWidth,h=el.offsetHeight;
    return t=>{
      const remaining=1-settle(range(t,.15,.86));
      const dx=-Math.min(90,w*.15)*remaining,dy=h*.25*remaining;
      const scale=1-.36*remaining,turn=.18*remaining;
      el.style.transform=remaining?'translate('+dx+'px,'+dy+'px) rotate('+turn+'rad) scale('+scale+')':'';
      el.style.opacity=t===1?'':curve(t,.09,.29);
      // The trigger follows the original layout, independent of the moving photo.
      if (angle===0) el.shiftY=dy+(h-scale*(h*Math.abs(Math.cos(turn))+w*Math.abs(Math.sin(turn))))/2;
      const x=box.x+box.w/2+dx*Math.cos(angle)-dy*Math.sin(angle);
      const y=box.y+box.h/2+dy*Math.cos(angle)+dx*Math.sin(angle);
      const a=angle+turn;
      hands.forEach((hand,i)=>{
        const sign=i?1:-1;
        const reach=42*(1-curve(t,0,.15))+curve(t,.86,1)*42;
        const u=sign*(scale*(w/2-3)+reach),v=sign*(scale*(h/2-3)+reach);
        const tip={x:x+u*Math.cos(a)-v*Math.sin(a),y:y+u*Math.sin(a)+v*Math.cos(a)};
        hand.point(tip,windowed(t,.1,.88,.1),pulse(t,.15,.075),range(t,.15,.31));
      });
    };
  }

  function placePortrait(container) {
    const photo=one('.portrait-print',container),tape=one('.tape',photo);
    const hands=crew(container,3,4);
    animateOnScroll(container,()=>{
      const place=gripPicture(photo,container,hands.slice(0,2),-5*Math.PI/180);
      return t=>{
        place(range(t,0,.78));
        const u=curve(t,.68,.93);
        tape.style.clipPath=u===1?'':'inset(0 '+((1-u)*100)+'% 0 0)';
        const tip={x:container.clientWidth*(.245+.415*u),y:container.clientHeight*(.02+.017*u)};
        hands[2].point(tip,windowed(t,.68,.93,.065),pulse(t,.69,.05),range(t,.69,.8));
      };
    },.83,1640);
  }

  function drawBudget(section) {
    const plot=one('.cost-plot',section), bars=all('.cost-fill',plot);
    writeBlocks(section,all('.prose p,.cost-plot p',section));
    all('.cost-row,table,.cost-foot',section).forEach((panel,i)=>drawPanel(panel,section,i));
    const hands=crew(plot,bars.length);
    const heading=one('h2',section), writerHand=crew(section,1,4)[0];
    animateOnScroll(heading,()=>typeLine(heading,section,writerHand),.87,1070);
    const totals=all('caption strong',section);
    const pens=crew(section,totals.length,3);
    totals.forEach((total,i)=>{
      animateOnScroll(total,()=>typeLine(total,section,pens[i]),.86,1160+170*i);
    });
    animateOnScroll(plot,()=>{
      const rect=plot.getBoundingClientRect();
      const boxes=bars.map(bar=>relative(bar.parentElement,rect));
      return t=>bars.forEach((bar,i)=>{
        const a=.1+.19*i, b=.68+.21*i;
        const u=curve(t,a,b),box=boxes[i];
        bar.style.transform='scaleX('+u+')';
        const tip={x:box.x+box.w*u,y:box.y+box.h/2};
        hands[i].point(tip,windowed(t,a,b,.09),pulse(t,a,.07),range(t,a,a+.15));
      });
    },.83,1720);
  }

  function typeLine(el,container,hand) {
    const text=writer(el,container);
    return t=>{
      const pen=text(range(t,.1,.9));
      const alpha=windowed(t,.08,.91,.08);
      hand.type(pen,pen.h*.84,alpha);
      const tip=pen.pointer||pen;
      const away=1-curve(t,0,.095)+curve(t,.9,1);
      hand.point({x:tip.x+away*31,y:tip.y+away*28},alpha,pulse(t,.095,.055),range(t,.1,.24));
    };
  }

  // The video is added lazily by the player. Crop it and its still with the
  // same moving rectangle, even if playback begins halfway through a drag.
  function drawGame(game,index) {
    const [grip,writer,copy]=crew(game,3,index*2);
    game.classList.add('edited');
    const title=one('span',game), description=one('small',game);
    const icon=one(':scope>svg',game);
    const lag=index*98;
    animateOnScroll(game,()=>{
      const bounds=game.getBoundingClientRect();
      const cover=relative(one('img',game),bounds);
      const play=relative(icon,bounds);
      const name=typeLine(title,game,writer);
      const detail=typeLine(description,game,copy);
      return progress=>{
        const t=range(progress*(1850+lag),lag,1850+lag);
        const open=curve(t,.062,.44);
        const h=curve(t,.09,.41);
        const box={x:cover.x,y:cover.y,w:cover.w*open,h:cover.h*h};
        const corner={x:box.x+box.w,y:box.y+box.h};
        game.style.setProperty('--crop',open===1?'none':'inset(0 '+(100-open*100)+'% '+(100-h*100)+'% 0)');
        grip.select(box,windowed(t,.065,.44,.062));
        const scale=settle(range(t,.58,.72));
        icon.style.scale=scale===1?'':String(scale);
        const point=fly(corner,{x:play.x+play.w*.5,y:play.y+play.h*.5},curve(t,.44,.58),.17);
        const away=curve(t,.67,.8);
        grip.point({x:point.x-away*13,y:point.y+away*23},windowed(t,.06,.67,.06),
          Math.max(pulse(t,.06,.04),pulse(t,.58,.055)),range(t,.58,.74));
        name(range(t,.145,.59));
        detail(range(t,.37,1));
      };
    },.88,1850+lag,.16);
  }

  function pageEntry(section) {
    const title=one('h1',section), stamp=one('time',section);
    const photo=one('.note-art .photo,.product',section);
    const [heading,date]=crew(section,stamp?2:1);
    if(stamp) animateOnScroll(stamp,()=>typeLine(stamp,section,date),.96,970);
    animateOnScroll(title,()=>typeLine(title,section,heading),.93,1190);
    writeBlocks(section,all('.intro p,.note-copy p',section),280);
    if(photo) {
      const hands=crew(section,2,5);
      animateOnScroll(photo,()=>gripPicture(photo,section,hands),.84,1630);
    }
    all('.actions a',section).forEach((a,i)=>drawPanel(a,section,i+2));
  }


  function articleDetails() {
    const entry=one('.note,.hero');
    if(entry) pageEntry(entry);
    all('.games .shelf>a').forEach(drawGame);
    const guide=one('.assembly-guide');
    if(guide) {
      writeBlocks(guide,all('h1,#text',guide));
      all('.back,.stage,.step-bar,#need',guide).forEach((panel,i)=>drawPanel(panel,guide,i));
    }
    const source=one('.source-view');
    if(source) {
      writeBlocks(source,all('h1,h2,.files-nav a',source));
      const files=one('article',source);
      files.classList.add('edited');
      drawPanel(one('[download]',files),files,1);
      // Keep code selectable and searchable. Open the viewer with a horizontal
      // pull, independent of how many lines are in the selected source file.
      const pre=one('pre',files);
      const pen=crew(files,1,4)[0];
      animateOnScroll(pre.parentElement,()=>{
        const root=files.getBoundingClientRect();
        const rect=relative(pre,root);
        const y=Math.max(rect.y+12,innerHeight*.13-root.top);
        return t=>{
          const w=curve(t,.04,.92);
          pre.style.clipPath=t===1?'':'inset(0 '+(100-w*100)+'% 0 0)';
          pen.point({x:rect.x+rect.w*w,y},windowed(t,.04,.92,.04),pulse(t,.06,.05),range(t,.06,.27));
        };
      },.91,925);
    }
    for (const chapter of all('.chapter:not(.cost),.directory,.shelf.wrap,.spread.wrap,.build.wrap,.games.wrap,.split.wrap,.jump.wrap,.bench>.wrap')) {
      const heading=one('h2',chapter);
      if(!heading) continue;
      chapter.classList.add('edited');
      const headingRoot=heading.closest('.article-heading')||chapter;
      const hand=crew(headingRoot,1,6)[0];
      animateOnScroll(heading,()=>typeLine(heading,headingRoot,hand),.87,920);
      writeBlocks(chapter,all('.prose p,.copy>p,.copy h3,.construction>p,.heading-row>p,.jump-copy p,:scope.jump>p',chapter));
      const panels=all('.cad-actions,.prose>.open,.airfoil,.article-heading figure>img,.packet ol,.article-heading>.source,.drawing,.workbench>.model,.parts summary,.files>a,.test,.runs video,.transport',chapter);
      panels.forEach((panel,i)=>drawPanel(panel,panel.closest('.article-heading')||chapter,i));
      for(const group of all('.article-heading,.runs,.parts',chapter)) {
        writeBlocks(group,all('figcaption,details>p,pre',group));
      }
      const picture=one(':scope>.photo,:scope>.gallery',chapter);
      if(picture) {
        const corners=crew(chapter,2,3);
        animateOnScroll(picture,()=>gripPicture(picture,chapter,corners),.82,1420);
      }
    }
  }


  function startMotion() {
    // Create the lower cursor layers shortly before they are visible.
    const watch=new IntersectionObserver(entries=>{
      for (const entry of entries) if (entry.isIntersecting) {
        watch.unobserve(entry.target);
        filmEdits(entry.target,films.indexOf(entry.target));
      }
    },{rootMargin:'85% 0px'});
    const films=all('.film');
    films.forEach(section=>{
      one('.frame',section).classList.add('waiting-for-pen');
      watch.observe(section);
    });
    articleDetails();
    const budget=one('.cost');
    for(const section of all('#projects,#notebook,#about')) {
      drawRule(section);
      all('.project-list>a,.entry',section).forEach(drawIndexRow);
      writeBlocks(section,all('.bio p',section));
    }
    const next=one('.next.wrap');
    if (next) drawIndexRow(next,0);
    for (const bar of all('body>header.top:not(.site-nav),body>footer.wrap')) {
      if (!bar.classList.contains('reader-nav')) bar.classList.add('edited');
      all(':scope>a,:scope>nav',bar).forEach((panel,i)=>drawPanel(panel,bar,i));
      if(bar.matches('footer')) drawRule(bar);
    }
    for(const chapter of all('.chapter,.build.wrap,.games.wrap,.spread.wrap'))
      drawRule(chapter);
    if(budget) drawBudget(budget);
    const portrait=one('.portrait');
    if(portrait) placePortrait(portrait);
    if (stage) requestAnimationFrame(()=>opening(stage));
    for(const link of all('a[href^="#"]')) {
      const target=document.getElementById(link.hash.slice(1));
      if(!target?.matches('section[id]')) continue;
      link.addEventListener('click',event=>{
        if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
        target.dispatchEvent(new Event('compose'));
      });
    }
  }

  // A system preference sets the default. An explicit opt-in follows the
  // visitor between articles in this tab, even on a Back/Forward restore.
  const preference='ericmakes:play-cursors';
  let toggle;
  function setMotion(play) {
    if (motion.matches && !toggle) {
      toggle=document.createElement('button');
      toggle.type='button';
      toggle.className='motion-toggle';
      toggle.addEventListener('click',()=>{
        try { sessionStorage.setItem(preference,enabled ? 'off' : 'on') } catch {}
        setMotion(!enabled);
      });
      // Keep Play reachable by keyboard before the list of projects.
      document.body.insertBefore(toggle, one('body > header, body > main'));
    }
    if (toggle) {
      toggle.hidden=!motion.matches;
      toggle.textContent=play ? 'Stop animations' : 'Play animations';
    }
    document.documentElement.classList.toggle('cursor-motion',play);
    if (enabled===play) return;
    enabled=play;
    if (!started) {
      started=true;
      startMotion();
    }
    dispatchEvent(new Event('cursormotion'));
  }
  function restoreMotion() {
    let optedIn=false;
    try { optedIn=sessionStorage.getItem(preference)==='on' } catch {}
    setMotion(!motion.matches || optedIn);
  }
  restoreMotion();
  document.body.classList.add('composed');
  addEventListener('pageshow',event=>{ if (event.persisted) restoreMotion() });
  function followSystem() {
    try { sessionStorage.removeItem(preference) } catch {}
    setMotion(!motion.matches);
  }
  if (motion.addEventListener) motion.addEventListener('change',followSystem);
  else motion.addListener(followSystem);

  if (stage) {
    const nav=one('.site-nav'), up=one('.up'), replay=one('.replay');
    const links=all('nav a',nav), sections=links.map(a=>one(a.hash));
    let previous,frame;
    function update() {
      frame=0;
      const top=scrollY<innerHeight*.13;
      let current=-1;
      sections.forEach((el,i)=>{ if (el.getBoundingClientRect().top<innerHeight*.36) current=i });
      const bottom=scrollY+innerHeight>=document.documentElement.scrollHeight-3;
      const next=bottom?2:current;
      if (next!==previous) {
        previous=next;
        links.forEach((el,i)=>{
          if(i===next) el.setAttribute('aria-current','location');
          else el.removeAttribute('aria-current');
        });
      }
      if(up.hidden!==top) up.hidden=top;
      // Keep its layout box available while measuring the arrow path.
      replay.classList.toggle('away',!top);
    }
    function queue(){ if(!frame) frame=requestAnimationFrame(update) }
    addEventListener('scroll',queue,{passive:true});
    addEventListener('resize',queue);
    update();
  }
})();
