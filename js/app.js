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
      const step=leading||h||1;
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
    return (now,distance,schedule,force)=>{
      if(force!==undefined) {
        value=goal=force;
      } else {
        // Leave space between the two thresholds for touchpad bounce.
        if(distance>=0) goal=1;
        else if(distance<=-.06) goal=0;
        const dt=last===undefined ? 0 : Math.max(0,Math.min(60,now-last));
        if(goal===1) {
          const lead=range(distance,.10,.75);
          value=Math.min(1,value+dt*Math.max(1/duration,(lead-value)/365));
        } else {
          const lead=1-range(-distance,.065,.34);
          value=Math.max(0,value-dt*Math.max(1/undo,(value-lead)/150));
        }
      }
      last=value===goal ? undefined : now;
      if(last!==undefined) schedule();
      return value;
    };
  }

  function opening(stage) {
    const title = one('.mast');
    const words = all('span', title);
    const links=all('.top nav a');
    const samples=all('.sample',stage);
    const caption = one('.byline p');
    const replay = one('.replay');
    replay.hidden=false;
    replay.disabled=true;
    const team=crew(stage.parentElement,10);
    const highlight=element(one('.crew',stage.parentElement),'highlight');
    let edit, downStroke, replayStrokes, art;
    const introLength = 4090;
    const spread=playThrough(1080,920);
    let w,h,rects,writeCaption,previous=null,frame=0;
    let intro = (location.hash && location.hash!=='#home') || scrollY>innerHeight*.35 ? introLength : 0;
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
        for (let j=1; el.parentElement===title && j<=el.textContent.length; j++) {
          r.setStart(el.firstChild, 0);
          r.setEnd(el.firstChild, j);
          stops.push(Math.min(1, r.getBoundingClientRect().width / b.width));
        }
        return { x:b.left-bounds.left, y:b.top-bounds.top, w:b.width, h:b.height, stops };
      });
      writeCaption=writer(caption,stage);
      art=samples.map(el=>{
        const rect=relative(el,bounds);
        const theta=parseFloat(getComputedStyle(el).rotate)*Math.PI/180;
        const screen=one('.printed-screen',el);
        const display=screen && {
          el:screen, x:screen.offsetLeft-el.offsetWidth/2, y:screen.offsetTop-el.offsetHeight/2,
          w:screen.offsetWidth, h:screen.offsetHeight
        };
        return {cx:rect.x+rect.w/2,cy:rect.y+rect.h/2,width:el.offsetWidth,height:el.offsetHeight,theta,display,
          strokes:all('path',el).map(line=>({line,pen:penPath(line,bounds)}))};
      });
      const word='school', text=caption.lastChild, offset=text.data.indexOf(word);
      const selection=document.createRange();
      selection.setStart(text,offset);
      selection.setEnd(text,offset+word.length);
      const box=relative(selection,bounds), length=caption.textContent.length;
      const index=caption.textContent.lastIndexOf(word);
      edit={box,start:index/length,end:Math.min(1,(index+word.length+.9)/length)};
      highlight.style.width=box.w+'px'; highlight.style.height=box.h+'px';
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
      const amount=t<1530 ? range(t,310,1530)*edit.end :
        t<1930 ? edit.end : mix(edit.start,1,range(t,1930,2580));
      const cap=writeCaption(amount);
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
      const p=intro===introLength ? spread(now,goal-.145,queue,goal>=.88 ? 1 : undefined) : 0;
      if (intro!==lastIntro) {
        placeWork(intro,compose(intro));
        lastIntro=intro;
        document.documentElement.classList.remove('opening');
        stage.classList.toggle('building',intro<introLength);
      }
      const locked=intro<introLength||p>0;
      if (replay.disabled!==locked) replay.disabled=locked;

      const fade=curve(goal,.08,.62);
      title.style.transform=fade?'translateY('+(-fade*40)+'%) scale('+(1+.18*fade)+')':'';
      title.style.opacity=1-fade;
      if (intro===introLength) {
        stage.classList.toggle('building',p>0&&p<1);
        fanOut(p*.63);
      }
      if (intro<introLength) queue();
    }
    replay.onclick=()=>{ intro=0; previous=null; queue() };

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
        if (e.pointerType==='touch') return;
        const b=visual.getBoundingClientRect();
        mx=(e.clientX-b.left)/b.width-.5;
        my=(e.clientY-b.top)/b.height-.5;
        invalidate();
      });
      visual.addEventListener('pointerleave',()=>{ mx=my=0; invalidate() });
    }
    const build=playThrough(2220,1150);
    let current=-1,frame=0,started,inView=false,firstY;
    function measure() {
      dirty=true;
      visual.style.transform='';
      prints.forEach(el=>el.style.transform='');
      const root=stage.getBoundingClientRect(), bounds=visual.getBoundingClientRect();
      width=root.width; height=root.height;
      box=relative(visual,root);
      firstY=Math.min(box.y,relative(heading,root).y);
      link=action&&relative(action,root);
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
      if (article) {
        started ??= now;
        current=Math.max(current,range(now-started,0,1910));
        if (current<1) schedule();
      } else {
        // Start when the first piece enters the lower fifth of the screen.
        const top=section.getBoundingClientRect().top;
        const trigger=Math.max(.5,Math.min(.65,.78-firstY/innerHeight));
        const force=action?.matches(':focus-visible') || top+height<innerHeight*.35 ? 1 :
          top>=innerHeight ? 0 : undefined;
        current=build(now,trigger-top/innerHeight,schedule,force);
      }
      // Moving the page alone doesn't change the finished CAD pose.
      if (dirty || current!==previous) draw(current);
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
        if (article && started!=null) current=1;
      }
    },{rootMargin:'12% 0px'}).observe(section);
    if (!article) addEventListener('scroll',schedule,{passive:true});
    new ResizeObserver(()=>{
      if (inView) { measure(); schedule() }
    }).observe(stage);
    section.addEventListener('focusin',()=>{
      if(!name) measure();
      current=build(0,0,schedule,1);
      draw(1);
    });
    section.addEventListener('focusout',schedule);
    if (document.fonts.status!=='loaded')
      document.fonts.ready.then(()=>{ if(inView){measure();schedule()} });
  }

  // The same timed motion drives headings, photos, index arrows and charts.
  function animateOnScroll(target,prepare,trigger,duration) {
    const play=playThrough(duration);
    let frame=0,visible=false,draw,last;
    function paint(now) {
      frame=0;
      if(!visible) return;
      const top=target.getBoundingClientRect().top-(target.shiftY||0);
      const focused=target.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
      const force=focused||top+target.offsetHeight<0 ? 1 : top>=innerHeight ? 0 : undefined;
      const atEnd=scrollY+innerHeight>=document.documentElement.scrollHeight-1;
      const distance=trigger-top/innerHeight;
      const t=play(now,atEnd ? Math.max(0,distance) : distance,schedule,force);
      if(last!==t) draw(t);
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
    },{rootMargin:'40% 0px'}).observe(target);
    new ResizeObserver(measure).observe(target);
    target.addEventListener('focusin',schedule);
    target.addEventListener('focusout',schedule);
    addEventListener('scroll',schedule,{passive:true});
    addEventListener('resize',measure);
    document.fonts.ready.then(measure);
  }

  function traceDetails(section,selector) {
    const paths=all(selector,section);
    const team=crew(section,paths.length,1);
    animateOnScroll(section,()=>{
      const bounds=section.getBoundingClientRect();
      const tips=paths.map(path=>penPath(path,bounds));
      return t=>tips.forEach((pen,i)=>{
        const time=t*(860+92*(tips.length-1))-i*92;
        const tip=pen(curve(time,190,620));
        const bow=1-curve(time,0,180),end=curve(time,620,860);
        const pt={x:tip.x-74*bow+18*end,y:tip.y+22*bow-22*end};
        team[i].point(pt,curve(time,0,140)*(1-end),pulse(time,190,64),range(time,620,830));
      });
    },.85,1350);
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

  // A page which opens with content already in view gets a timed first
  // composition. It only happens on entry, never on an upward scroll.
  function pageEntry(section) {
    const title=one('h1',section);
    const text=all('.note-copy p,.intro p',section);
    const photo=one('.note-art .photo,.product',section);
    const stamp=one('time',section);
    const team=crew(section,1+text.length+(photo?2:0)+(stamp?1:0));
    // On a phone the picture may be a full screen below the title.
    const hands=team.slice(1+text.length,3+text.length);
    const belowFold=photo && photo.getBoundingClientRect().top>innerHeight*.86;
    if(belowFold) animateOnScroll(photo,()=>gripPicture(photo,section,hands),.82,1420);
    let t=0,last,frame=0,write,titlePen,datePen,place;
    function measure() {
      titlePen=typeLine(title,section,team[0]);
      write=text.map((el,i)=>typeLine(el,section,team[i+1]));
      if(photo&&!belowFold) place=gripPicture(photo,section,hands);
      if(stamp) datePen=typeLine(stamp,section,team.at(-1));
    }
    function render() {
      if(stamp) datePen(range(t,0,.31));
      titlePen(range(t,.015,.51));
      const stagger=Math.min(.105,.23/Math.max(1,write.length-1));
      write.forEach((pen,i)=>pen(range(t,.19+i*stagger,.77+i*stagger)));
      if(place) place(range(t,.09,.83));
    }
    function tick(now) {
      frame=0;
      t=Math.min(1,t+Math.min(42,now-(last??now))/2050);
      last=now;
      render();
      if(t<1) frame=requestAnimationFrame(tick);
    }
    function finish() {
      if(t===1) return;
      cancelAnimationFrame(frame);
      t=1;
      render();
    }
    measure();
    if (scrollY>innerHeight*.55||location.hash) finish();
    else {
      render();
      frame=requestAnimationFrame(tick);
      section.addEventListener('focusin',finish,{once:true});
      document.fonts.ready.then(()=>{if(t<1)measure()});
      const resize=new ResizeObserver(()=>{ if(t<1) measure(); else resize.disconnect() });
      resize.observe(section);
    }
  }

  function articleDetails() {
    const entry=one('.note,.hero');
    if(entry) pageEntry(entry);
    for (const chapter of all('.chapter:not(.cost),.shelf,.spread.wrap,.build.wrap,.games.wrap,.split.wrap,.jump.wrap')) {
      const heading=one('h2',chapter);
      if(!heading) continue;
      chapter.classList.add('edited');
      const hand=crew(chapter,1,6)[0];
      animateOnScroll(heading,()=>typeLine(heading,chapter,hand),.87,920);
      const picture=one(':scope>.photo,:scope>.gallery',chapter);
      if(picture) {
        const corners=crew(chapter,2,3);
        animateOnScroll(picture,()=>gripPicture(picture,chapter,corners),.82,1420);
      }
    }
  }


  if (!motion.matches) {
    // Create the lower cursor layers shortly before they are visible.
    const watch=new IntersectionObserver(entries=>{
      for (const entry of entries) if (entry.isIntersecting) {
        watch.unobserve(entry.target);
        filmEdits(entry.target,films.indexOf(entry.target));
      }
    },{rootMargin:'85% 0px'});
    const films=all('.film');
    films.forEach(section=>watch.observe(section));
    articleDetails();
    const list=one('.project-list'), notes=one('#notebook .entries'), budget=one('.cost');
    if(list) traceDetails(list,'a svg path');
    if(notes) traceDetails(notes,'a svg path');
    if(budget) drawBudget(budget);
    const portrait=one('.portrait');
    if(portrait) placePortrait(portrait);
  }


  const stage = one('.stage');
  if (stage && !motion.matches) requestAnimationFrame(()=>opening(stage));
  if (stage) {
    const nav=one('.site-nav'), up=one('.up'), replay=one('.replay');
    const links=all('nav a',nav), sections=links.map(a=>one(a.hash));
    let previous,frame;
    function update() {
      frame=0;
      const top=scrollY<innerHeight*.13;
      const current=sections.findLastIndex(el=>el.getBoundingClientRect().top<innerHeight*.36);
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
