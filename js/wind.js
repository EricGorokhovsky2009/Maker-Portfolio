(() => {
  'use strict';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
  const smooth=x=>x*x*(3-2*x);
  const steps=56;

  // A streak is several strands of air with a common travelling disturbance.
  // Keep each jet together at its outlet and let it diffuse in the wake.
  function flow(canvas,width,height,photograph) {
    const ctx=canvas.getContext('2d');
    if (!ctx) return ()=>{};
    const host=canvas.parentElement;
    let visible=false,frame=0,paths=[];
    const bands=photograph?9:5;
    const alpha=ctx.createLinearGradient(0,0,width,0);
    alpha.addColorStop(0,'#a3c7ff00');
    alpha.addColorStop(.12,'#c8e5ff95');
    alpha.addColorStop(.42,'#c4e3ffff');
    alpha.addColorStop(photograph?.56:.93,'#eefaffff');
    alpha.addColorStop(1,'#cbebff00');
    function draw(time) {
      frame=0;
      if(!visible||document.hidden) return;
      const still=reduced.matches && !(photograph && document.documentElement.classList.contains('cursor-motion'));
      const tick=still?0:time*.001;
      const c=ctx;
      c.clearRect(0,0,width,height);
      c.strokeStyle=alpha;
      c.lineCap='round';
      c.lineJoin='round';
      for(let i=0;i<paths.length;i++) {
        const points=paths[i], progress=still?1:(canvas.progress?.[i]??1);
        if(progress<=0) continue;
        const n=Math.floor(steps*progress);
        const phase=4.4*i-tick*(4.3+.27*(i%3));
        for(let j=0;j<bands;j++) {
          const spread=(j-(bands-1)*.5)/(bands*.5);
          c.globalAlpha=(photograph?.128:.18)*(1-.58*Math.abs(spread));
          c.lineWidth=photograph?2.7+Math.abs(spread)*3.7:1.45;
          c.beginPath();
          for(let k=0;k<=n;k++) {
            const {x,y,noise}=points[k];
            const a=k*.31+phase;
            const bend=Math.sin(a+spread*.66)+.42*Math.sin(a*1.87+spread*3.7+i)
              +.25*Math.sin(a*2.63+spread*6.8);
            const dy=noise*(spread*(1.62+.45*Math.sin(phase*.7+k*.5))+bend*.6);
            c.lineTo(x,y+dy);
          }
          c.stroke();
        }
        // Direction markers belong only on the adjustable diagram.
        if(!photograph && !still) for(let j=0;j<3;j++) {
          const a=(tick*(.39+.012*(i%4))+i*.38+j*.3333)%1;
          const at=Math.round(steps*a);
          if(at>n) continue;
          c.lineWidth=1.25;
          c.globalAlpha=.72*Math.sin(a*Math.PI);
          c.beginPath();
          for(let k=Math.max(0,at-4);k<=at;k++) {
            const {x,y,noise}=points[k];
            c.lineTo(x,y+.57*noise*Math.sin(k*.31+phase));
          }
          c.stroke();
        }
      }
      if(!still) frame=requestAnimationFrame(draw);
    }
    function request() {
      if(!frame&&visible&&!document.hidden) frame=requestAnimationFrame(draw);
    }
    function resize() {
      const density=Math.min(2,devicePixelRatio);
      canvas.width=Math.max(1,Math.round(canvas.clientWidth*density));
      canvas.height=Math.max(1,Math.round(canvas.width*height/width));
      ctx.setTransform(canvas.width/width,0,0,canvas.height/height,0,0);
      // A gradient uses the current user space at paint time.
      request();
    }
    new ResizeObserver(resize).observe(host);
    new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;
      if(visible) request();
      else {cancelAnimationFrame(frame);frame=0}
    }).observe(host);
    if (photograph) addEventListener('cursormotion',request);
    else if (reduced.addEventListener) reduced.addEventListener('change',request);
    else reduced.addListener(request);
    document.addEventListener('visibilitychange',request);
    return next=>{paths=next;request()};
  }

  // These curves are registered to the five tube ends in the original photo.
  // Reuse their exact coordinates for the drawing cursors and the smoke.
  for (const photo of document.querySelectorAll('.wind-tunnel .visual')) {
    const near=new IntersectionObserver(([entry])=>{
      if (!entry.isIntersecting) return;
      near.disconnect();
      const canvas=photo.querySelector('.smoke');
      const update=flow(canvas,1220,557,true);
      const paths=[...photo.querySelectorAll('.jets path')].map(path=>{
        const length=path.getTotalLength();
        return Array.from({length:steps+1},(_,index)=>{
          const t=index/steps,{x,y}=path.getPointAtLength(length*t);
          return {x,y,noise:.35+t*3.9+10*t**5};
        });
      });
      update(paths);
      photo.classList.add('streaming');
    },{rootMargin:'40% 0px'});
    near.observe(photo);
  }

  const input=document.getElementById('angle');
  if (!input) return;
  const profile=document.querySelector('.profile');
  const surface=profile.querySelector('.surface');
  const update=flow(profile.querySelector('.smoke'),680,360,false);
  const output=document.getElementById('reading');
  // A qualitative polar for this illustration. No measured speed, area or
  // polar is available, so only relative arrows are shown, never newtons.
  function forces(degrees) {
    const alpha=degrees+3; // cambered cross-section
    const separation=smooth(clamp((Math.abs(alpha)-14)/11));
    const lift=.086*clamp(alpha,-16,16)*(1-.51*separation);
    const drag=.032+.075*lift*lift+1.72*Math.sin(degrees*Math.PI/180)**2+.39*separation;
    const sign=Math.sign(lift), height=102*Math.abs(lift), width=148*Math.sqrt(drag);
    const y=181-sign*(13+height), x=389-width;
    const head=Math.min(9,height*.65);
    profile.querySelector('.lift-vector').setAttribute('d',sign?
      'M402 '+(181-sign*13)+'V'+y+'l-'+head+' '+sign*head+'M402 '+y+'l'+head+' '+sign*head:'');
    const tip=Math.min(9,width*.87);
    profile.querySelector('.drag-vector').setAttribute('d',
      'M389 181H'+x+'l'+tip+' -'+tip+'M'+x+' 181l'+tip+' '+tip);
    const label=profile.querySelector('.lift-label');
    label.textContent=sign?'Lift':'Zero lift';
    label.setAttribute('y',clamp(y+(sign<0?9:-2),30,343));
    profile.querySelector('.drag-label').setAttribute('x',Math.min(354,x+4));
    return separation;
  }
  function tilt() {
    const degrees=Number(input.value);
    const angle=degrees*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle);
    profile.querySelector('.wing').style.transform='rotate('+(-degrees)+'deg)';
    profile.querySelector('.angle-arc').setAttribute('d',
      'M583 181A181 181 0 0 '+(angle<0?1:0)+' '+(402+181*c)+' '+(181-181*s));
    const stalled=forces(degrees);
    const label=profile.querySelector('.angle-label');
    label.textContent=output.value=degrees+'°';
    label.setAttribute('y',degrees>=0 ? 211 : 161);
    profile.querySelector('.art').setAttribute('aria-label','Air moves from right to left. Angle of attack '+degrees+
      ' degrees. '+(degrees===-3?'Zero lift.':degrees<-3?'Lift points down.':'Lift points up.')+
      (stalled>.5?' Flow is separating.':'')+' Drag points left.');
    input.setAttribute('aria-valuetext',degrees+' degrees');

    // The profile and the neighbouring streamlines use the same camber
    // and thickness. Rotate the section around its mounting point.
    function foil(t,side) {
      const bell=Math.sqrt(Math.max(0,1-t))*t;
      return {x:114+442*t, y:181-60*t*(1-t)+side*113*bell};
    }
    const points=[];
    for(let i=0;i<=120;i++) {
      const pos=foil((1-Math.cos(Math.PI*i/60))*.5,i<=60?-1:1);
      points.push(pos.x+','+pos.y);
    }
    surface.setAttribute('d','M'+points.join('L')+'Z');
    const paths=[];
    for(const side of [-1,1]) for(let row=0;row<4;row++) {
      const distance=12+row*24;
      const line=[];
      const separation=side*degrees<0?stalled:0;
      for(let k=0;k<=steps;k++) {
        const x=680*(1-k/steps);
        const local=clamp(((x-402)/c+288)/442);
        const section=foil(local,side);
        const base=181-(section.x-402)*s+(section.y-181)*c;
        const nose=402+154*c,tail=402-288*c;
        const upstream=smooth(clamp((x-nose)/105));
        const wake=smooth(clamp((tail-x)/175));
        const offset=distance+separation*64*(1-local)**2+14*Math.exp(-Math.abs(x-nose)/37);
        const free=181+side*(43+row*32);
        let y=(base+side*offset)*(1-upstream)+free*upstream;
        y+=wake*(free-y)*.42;
        line.push({x,y,noise:.5+wake*(1.9+9*separation)+separation*(1-local)**2*3.5});
      }
      // Fair the inlet and wake into the wing section without a hard
      // corner where the chord ends. Leave the middle of the foil alone.
      for(let pass=0;pass<5;pass++) {
        const y=line.map(point=>point.y);
        for(let j=1;j<steps;j++) {
          const x=line[j].x;
          if (x<177||x>474) line[j].y=(y[j-1]+y[j]*2+y[j+1])*.25;
        }
      }
      paths.push(line);
    }
    update(paths);
  }
  let grip=null;
  profile.addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0) return;
    const box=profile.getBoundingClientRect();
    const x=(e.clientX-box.left)/box.width*680;
    const side=x<402?-1:1;
    const direction=e=>Math.atan2((181-(e.clientY-box.top)*360/box.height)*side,
      Math.max(54,((e.clientX-box.left)*680/box.width-402)*side));
    grip={direction,start:direction(e),initial:+input.value};
    profile.setPointerCapture(e.pointerId);
  });
  profile.addEventListener('pointermove',e=>{
    if(!grip||!profile.hasPointerCapture(e.pointerId)) return;
    const before=input.value;
    input.value=Math.round(grip.initial+(grip.direction(e)-grip.start)*180/Math.PI);
    if(input.value!==before) tilt();
  });
  profile.addEventListener('lostpointercapture',()=>{grip=null});
  input.addEventListener('input',tilt);
  tilt();
})();
