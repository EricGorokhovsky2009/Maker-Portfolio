// Short, tactile sounds for game events. Nothing is loaded or played on
// the article. The audio graph is created on the first input in the player.
class DeckAudio {
  constructor(screen) {
    const toggle = document.getElementById('sound');
    this.enabled = true;
    try { this.enabled = localStorage.getItem('deck.sound') !== 'off'; } catch {}
    toggle.setAttribute('aria-pressed',String(this.enabled));
    if (!window.AudioContext) {
      toggle.hidden = true;
      return;
    }
    const start = () => {
      if (!this.enabled) return;
      if (!this.ctx) {
        try {
          const ctx = new AudioContext();
          this.bus = ctx.createGain();
          this.bus.gain.value = .26;
          this.bus.connect(ctx.destination);
          this.noise = ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
          const samples = this.noise.getChannelData(0);
          for (let i=0; i<samples.length; i++) samples[i] = Math.random()*2-1;
          this.ctx = ctx;
        } catch { return; }
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(()=>{});
    };
    for (const type of ['pointerdown','keydown']) window.addEventListener(type,start,{capture:true});
    toggle.onclick = () => {
      this.enabled = !this.enabled;
      toggle.setAttribute('aria-pressed',String(this.enabled));
      try { localStorage.setItem('deck.sound',this.enabled?'on':'off'); } catch {}
      if (!this.enabled) this.hush();
      else { start(); this.play('turn',0); }
      screen.focus({preventScroll:true});
    };
    document.addEventListener('visibilitychange',()=>{if (document.hidden) this.hush()});
  }
  hush() {
    if (this.bus) {
      this.bus.gain.setTargetAtTime(0,this.ctx.currentTime,.009);
      this.quiet = true;
    }
  }
  // With noise the frequency sweeps the filter. With a pitched sound it
  // sweeps the oscillator. A brief attack keeps the transients click-free.
  note(shape,hz,end,duration,level,delay=0,attack=.004) {
    const c = this.ctx, when = c.currentTime+delay, env = c.createGain();
    const noise = shape==='noise';
    const src = noise ? c.createBufferSource() : c.createOscillator();
    const tone = noise ? c.createBiquadFilter() : src;
    if (noise) {
      src.buffer = this.noise;
      tone.type = 'bandpass';
      tone.Q.value = 1.1;
      src.connect(tone);
    } else src.type=shape;
    tone.frequency.setValueAtTime(hz,when);
    tone.frequency.exponentialRampToValueAtTime(end,when+duration*.82);
    env.gain.setValueAtTime(0,when);
    env.gain.linearRampToValueAtTime(level,when+attack);
    env.gain.exponentialRampToValueAtTime(.0001,when+duration);
    tone.connect(env).connect(this.bus);
    src.start(when,noise ? Math.random()*.3 : 0);
    src.stop(when+duration+.01);
  }
  play(action,n) {
    if (!this.enabled || !this.ctx || document.hidden) return;
    if (this.quiet) {
      this.bus.gain.setTargetAtTime(.26,this.ctx.currentTime,.006);
      this.quiet = false;
    }
    const wood = (pitch,t=0) => {
      this.note('triangle',pitch,pitch*.72,.105,.35,t);
      this.note('noise',1900,680,.075,.22,t);
    };
    const bell = (pitch,t=0) => {
      this.note('sine',pitch,pitch,.49,.24,t);
      this.note('sine',pitch*2.013,pitch*2,.26,.076,t);
      this.note('sine',pitch*4.11,pitch*4.1,.12,.049,t);
    };
    const air = (lo,hi,length,amp) => this.note('noise',lo,hi,length,amp,0,.023);
    switch(action) {
      case 'footsteps':
        for (let i=0;i<Math.min(4,n);i++) wood(i%2?212:175,i*.072);
        break;
      case 'lamp': bell(587,.09); bell(880,.19); break;
      case 'hit': wood(n?129:270); air(1800,98,.185,.63); break;
      case 'undo': this.note('triangle',430,189,.16,.19); break;
      case 'jump': air(750,2600,.23,.24); wood(182); break;
      case 'land': air(1170,390,.17,.33); wood(138); break;
      case 'hook': wood(550); this.note('triangle',1200,330,.18,.125,.02); break;
      case 'gust': air(2060,240,.38,.59); break;
      case 'ring': bell(659*2**(Math.min(n-1,4)/6)); bell(988,.08); break;
      case 'relay': bell(494); bell(622,.09); bell(740,.18); break;
      case 'build': wood(192); wood(242,.095); bell(329+n*16,.145); break;
      case 'dawn': air(420,1700,.62,.41); bell(392); bell(587,.16); if(n)bell(784,.3); break;
      case 'rush': air(275,1640,.36,.74); this.note('triangle',105,n?360:195,.26,.25); break;
      case 'pulse': this.note('sine',310,51,.53,.4); air(970,120,.42,.31); break;
      case 'core': bell(440); bell(554,.065); break;
      case 'dock': bell(554); bell(659,.08); bell(880,.17); break;
      case 'turn': wood(487); bell(784,.026); if(n)bell(1175,.08); break;
      case 'aligned': [587,740,880,1175].forEach((f,i)=>bell(f,.14+i*.1)); break;
    }
  }
}
