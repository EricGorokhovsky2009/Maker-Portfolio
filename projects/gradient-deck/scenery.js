// Far planes for the web edition. All coordinates use the 400 x 240
// playfield, with three screen pixels per unit. Reuse painted plates while
// the camera moves. Rain, water, birds and the snow run on the game clock.
class DeckScenery {
  constructor(context) {
    this.ctx=context;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
  }
  draw(scene,time,camera,level) {
    const key=scene+'.'+level+(scene===3?'.'+camera:'');
    if (key!==this.key) {
      this.key=key;
      this.layers=[];
      this.random=57+level*101;
      [null,this.quay,this.summit,this.shelter,this.harbour,this.observatory][scene].call(this,level,camera);
    }
    const ctx=this.ctx, t=this.motion.matches?0:time;
    ctx.save();
    ctx.setTransform(3,0,0,3,0,0);
    this.c=ctx;
    for (const {canvas,rate} of this.layers) {
      const x=scene===2?camera*rate:0;
      ctx.drawImage(canvas,-x,0,canvas.width/3,240);
    }
    if (scene===1||scene===4) this.water(t,scene===4);
    if (scene===2) this.gliders(t,camera);
    if (scene===3) {
      for (let i=0;i<(camera>0?115:47);i++) {
        const y=(i*37+t*(9+i%14))%158+42;
        const x=(i*61+Math.sin(t+i)*5+t*(camera===1?27:6))%384+8;
        this.fill(x,y,.5+i%3*.27,.76,'#d9eff6aa');
      }
    }
    if (scene===5) {
      for(let i=0;i<48;i++) {
        this.disc((i*127)%400,(241+i*37-t*(.8+i%4)*.14)%240,.35+(i%4)*.09,'#ffdc8d73');
      }
    }
    ctx.restore();
  }
  rand() {
    this.random=(Math.imul(this.random,1664525)+1013904223)>>>0;
    return this.random/4294967296;
  }
  layer(rate=0) {
    const canvas=document.createElement('canvas');
    canvas.width=Math.ceil((400+1900*rate)*3); canvas.height=720;
    this.c=canvas.getContext('2d');
    this.c.scale(3,3);
    this.layers.push({canvas,rate});
    return canvas.width/3;
  }
  fill(x,y,w,h,ink) {
    this.c.fillStyle=ink;this.c.fillRect(x,y,w,h);
  }
  gradient(y,h,colors) {
    const grad=this.c.createLinearGradient(0,y,0,y+h);
    colors.forEach((color,i)=>grad.addColorStop(i/(colors.length-1),color));
    this.fill(0,y,this.c.canvas.width/3,h,grad);
  }
  disc(x,y,r,ink) {
    this.c.fillStyle=ink;
    this.c.beginPath();this.c.arc(x,y,r,0,Math.PI*2);this.c.fill();
  }
  light(x,y,r,ink) {
    const c=this.c,g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,ink);g.addColorStop(1,'transparent');
    this.fill(x-r,y-r,r*2,r*2,g);
  }
  poly(ink,...pts) {
    const c=this.c;
    c.fillStyle=ink;c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.closePath();c.fill();
  }
  line(x,y,a,b,ink,w=.5) {
    const c=this.c;
    c.strokeStyle=ink;c.lineWidth=w;c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke();
  }
  cable(x,y,a,b,sag,ink,width=.45) {
    const c=this.c;
    c.strokeStyle=ink;c.lineWidth=width;c.beginPath();c.moveTo(x,y);
    c.quadraticCurveTo((x+a)/2,(y+b)/2+sag,a,b);c.stroke();
  }
  grain(count) {
    const w=this.c.canvas.width/3;
    for(let i=0;i<count;i++) this.fill(this.rand()*w,this.rand()*240,this.rand()*1.5,.4,
      i%2?'#120d2716':'#ffedd815');
  }
  // Faceted ridges break up into smaller rocks as they approach the camera.
  ridge(width,height,ink,light,variation) {
    let x=-8,y=height;
    while(x<width) {
      const peak=x+10+this.rand()*35,py=height-this.rand()*variation;
      const right=peak+9+this.rand()*37,ry=height+this.rand()*16;
      const face=peak-2+this.rand()*9;
      this.poly(ink,x,y,peak,py,right,ry,right,245,x,245);
      this.poly(light,peak,py,face,py+17,right,ry,peak+5,py+9);
      for(let i=0;i<5;i++) {
        const f=this.rand()*.6;
        const xx=peak+(right-peak)*f,yy=py+(ry-py)*f;
        this.poly(light,xx,yy,xx+2,yy+3,xx-4,yy+10+this.rand()*14);
      }
      x=right-.4;y=ry;
    }
  }
  summit(level) {
    const moods=[
      ['#393863','#b86c87','#ffae76','#ffdfa2'],['#16334d','#487b8e','#efb98a','#ffdf97'],
      ['#2d3150','#516daa','#e6a2a1','#fad4b1'],['#1a2b50','#586d89','#de7454','#ffaf76'],
      ['#191f33','#365477','#6ea9ad','#eddba2'],['#212047','#894b89','#f58778','#ffcd97']
    ];
    const mood=moods[level%moods.length];
    this.layer();
    this.gradient(0,150,mood);
    this.fill(0,150,400,90,mood[3]);
    this.light(276,102,101,'#ffecb1ce');
    this.disc(276,102,26,'#ffedba');
    for(let j=0;j<88;j++){
      const x=this.rand()*400, y=this.rand()*110, w=this.rand()*65+7;
      this.poly(y>70?'#fff4b349':'#ffb9933a',x,y,x+w*.35,y-1-this.rand()*3,x+w,y-3,x+w*.6,y,x-5,y+.9);
      this.fill(x+7,y+2,w*.57,.35,'#ffde9c69');
    }
    this.grain(18000);
    const distance=this.layer(.047);
    this.ridge(distance,139,'#be7481','#ed9e89',49);
    this.ridge(distance,165,'#845774','#bc7786',50);
    const middle=this.layer(.137);
    this.ridge(middle,185,'#55486b','#785570',59);
    for(let i=0;i<17;i++) {
      const x=this.rand()*middle,y=104+this.rand()*70;
      this.c.save();this.c.translate(x,y);this.c.scale(.38,.38);
      this.station('#694962','#b57575');this.c.restore();
    }
    this.gradient(150,90,['#e6998900','#e89487b5','#e0b69e']);
    const near=this.layer(.32);
    this.ridge(near,247,'#393653','#554668',67);
    let previous;
    for(let i=0,x=-17;x<near+50;i++,x+=137+this.rand()*59) {
      const y=96+Math.sin(i*2+level)*20+this.rand()*35;
      if(previous) {
        this.cable(...previous,x,y-13,47,'#4a344c',.9);
        this.cable(...previous,x,y-9,53,'#624057',.5);
        this.cable(previous[0],previous[1]-18,x,y-22,42,'#4b3953',.4);
      }
      previous=[x,y-13];
      const s=i%3===0?1.25:.86;
      this.c.save();this.c.translate(x,y);this.c.scale(s,s);
      this.station('#372f49','#935665');
      this.c.restore();
    }
    this.gradient(167,73,['#47365a00','#342e4bb3','#201e35']);
    this.grain(12000);
  }
  station(dark,lit) {
    this.poly(dark,-24,0,29,0,21,8,8,17,3,27,-8,17,-18,11);
    this.poly(lit,8,6,28,0,16,9,4,23);
    for(let j=0;j<9;j++) {
      const x=-22+j*5,h=4+this.rand()*16;
      this.fill(x,-h,6,h,dark);
      this.fill(x+4,-h,1.3,h,lit);
      this.fill(x,-h-1,6,.8,'#ffc180');
      for(let m=0;m<4;m++) if(this.rand()>.35)this.fill(x+1,-h+1+m*2,1,.8,'#ffd799');
      this.line(x,2,x,5+this.rand()*19,dark,.75);
    }
    this.fill(-7,-27,8,22,dark);
    this.fill(-10,-30,14,5,dark);
    this.fill(-9,-29,11,1.7,'#ffc787');
    this.line(-3,-42,-3,-26,dark,1);
    this.poly('#dc5228',-3,-42,10,-39,3,-38,-3,-36);
    this.line(16,-27,16,1,dark,1);
    this.line(4,-20,24,-24,dark,.86);
    this.cable(15,-25,0,-32,12,dark);
    this.line(24,-24,24,-15,dark);
    this.fill(22,-15,4,2,lit);
    this.fill(-26,0,58,2,dark);
    this.fill(-25,0,55,.6,'#de8760');
  }
  gliders(t,camera) {
    for (let i=0;i<10;i++) {
      const x=(i*41+800+t*(3+i%3)-camera*.12)%447-10;
      const y=35+i*5+Math.sin(i+t*.75)*6;
      const rise=Math.sin(t*4+i)*1.6;
      this.line(x-3,y+rise,x,y+1,'#462f4f',.65);
      this.line(x,y+1,x+2.8,y-1+rise,'#462f4f',.65);
    }
  }
  shelter(level,weather) {
    this.layer();
    this.gradient(0,240,['#0a1827','#192f42','#254768','#112538']);
    this.c.save();this.c.beginPath();this.c.rect(239,42,151,35);this.c.clip();
    this.gradient(42,32,['#244971','#8b9eb4','#f8cb91']);
    this.disc(365,63,7,'#f7dda8');
    this.ridge(400,77,'#496b82','#eef5fe',24);
    this.ridge(400,88,'#12283a','#638199',20);
    this.c.restore();
    this.fill(239,42,151,34,'#05203b6b');
    this.gradient(93,125,['#184d6300','#145773','#072e42']);
    for(let i=0;i<1400;i++){
      const x=this.rand()*232,y=144+this.rand()*64;
      this.fill(x,y,1+this.rand()*7,.37,i%5?'#62b1cd30':'#c2dce752');
    }
    this.grain(9500);
  }
  observatory(level) {
    this.layer();
    this.gradient(0,240,['#151322','#362237','#231a29','#15121e']);
    this.light(90,60,180,'#a7422a44');
    this.fill(12,42,302,182,'#0c151dec');
    this.light(162,128,140,'#30627850');
    for(let i=0;i<260;i++) {
      const a=i*Math.PI/130,cos=Math.cos(a),sin=Math.sin(a);
      for (const radius of [51,82,112]) {
        const l=i%5?2:7;
        this.line(163+cos*radius,133+sin*radius,163+cos*(radius-l),133+sin*(radius-l),'#d5b67d4b',.45);
      }
    }
    for (let radius of [30,52,53,76,83,89,111,113,124,129]) {
      this.c.strokeStyle='#cba86136';this.c.lineWidth=.55;this.c.beginPath();
      this.c.arc(163,133,radius,0,Math.PI*2);this.c.stroke();
    }
    for(let x=13;x<=313;x+=30)for(let y=43;y<=223;y+=30){
      this.line(x-2,y,x+2,y,'#dcb28677');this.line(x,y-2,x,y+2,'#dcb28677');
      this.disc(x+15,y+15,.7,'#ffc38763');
    }
    for(let i=0;i<8;i++) {
      const x=6+(i%4)*106,y=i>3?229:37;
      this.disc(x,y,2.6,'#160f10');this.disc(x-.36,y-.4,1.6,'#b87f52');
      this.line(x-1.5,y+.7,x+.6,y-1.5,'#341d16',.55);
    }
    this.grain(23000);
  }
  quay(level) {
    this.layer();
    this.gradient(0,240,['#07121a','#09333d','#105463','#063342','#0a161f']);
    for(let i=0;i<1700;i++) {
      const x=this.rand()*400,y=this.rand()*240;
      this.fill(x,y,1+this.rand()*9,.48,i%3?'#5397ab31':'#96d3d63a');
    }
    this.fill(0,0,400,41,'#00131bc9');
    this.fill(0,210,400,30,'#03101ed4');
    for(const x of [7,298,398])for(const y of [41,209]) {
      this.disc(x,y,5,'#152126');this.disc(x,y,3,'#fb994d');
      this.light(x,y,27,'#ffa936c7');this.disc(x,y,1.6,'#fff9e5');
    }
  }
  harbour(level) {
    this.layer();
    this.gradient(0,240,['#090d1c','#191627','#152943','#0e1c32','#1a1426']);
    for(let i=0;i<28;i++) {
      const x=this.rand()*400,y=i%2?31:215,h=(i%2?1:-1)*(21+this.rand()*122);
      const tint=['#fc8050','#e78745','#d17466','#ffa774','#55b7bf','#6184cd'][(i+level)%6];
      this.light(x,y,26,tint+'57');
      for(let k=0;k<110;k++){
        const f=this.rand(),w=1+this.rand()*(2+f*6);
        this.fill(x+this.rand()*11-w/2-5,y+f*h,w,.46,tint+(f<.4?'66':'2e'));
      }
    }
    for(let i=0;i<3200;i++){
      const x=this.rand()*400,y=this.rand()*187+31;
      this.fill(x,y,1+this.rand()*9,.45,i%3?'#080e213e':'#7078a42e');
    }
    for (let y of [31,211]) {
      for(let i=0;i<400;i+=19) {
        const h=2+this.rand()*6;
        this.fill(i,y,18,h,'#081223');
        this.fill(i+1,y,13,1,'#54546a');
        if (i%3)this.fill(i+1,y+1,3,1.3,'#f5aa5a');
      }
    }
    this.grain(8000);
  }
  water(t,night) {
    for(let k=0;k<135;k++){
      const x=(k*139+Math.sin(k)*4+t*1.4)%400,y=33+(k*47)%180;
      this.fill(x,y,2+Math.sin(t*3+k)*1.8,.48,k%5?'#97d2ec50':'#ffc06f82');
      const z=(t*2+k*.27)%1;
      const px=(k*73+17)%400,py=32+(k*37)%180;
      if(z>.68) {
        this.c.strokeStyle='#d2deed47';this.c.lineWidth=.37;this.c.beginPath();
        this.c.ellipse(px,py,(z-.68)*12,(z-.68)*4,0,0,Math.PI*2);this.c.stroke();
      } else this.line(px+5,py-z*50-5,px+3,py-z*50+2,night?'#e1deff36':'#a0cdd65e',.36);
    }
  }
}
