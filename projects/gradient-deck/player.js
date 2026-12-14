(() => {
  'use strict';
  const embedded = window.parent !== window && new URLSearchParams(location.search).has('embed');
  document.querySelector('.exit').hidden = embedded;
  const pause = document.querySelector('#pause');
  const expand = document.querySelector('#expand');
  const sticks = [...document.querySelectorAll('.analog')];
  const buttonsOnCase = [...document.querySelectorAll('[data-bit]')];
  const virtualAxes = [0,0,0,0];
  let virtualButtons = 0;
  let asleep = embedded, loopId = 0;
  let pending = new URLSearchParams(location.search).get('game');
  const screen = document.querySelector("#deck");
  const context = screen.getContext("2d", {alpha: false});
  const plates = new DeckScenery(context);
  const audio = new DeckAudio(screen);
  const layer = document.createElement("canvas");
  layer.width=screen.width; layer.height=screen.height;
  const ink = layer.getContext("2d");
  const frame = context.createImageData(screen.width, screen.height);
  const rgba = new Uint32Array(frame.data.buffer);
  const palette = new Uint32Array(65536);
  for (let i = 0; i < palette.length; i++) {
    const r = (i >>> 11) & 31, g = (i >>> 5) & 63, b = i & 31;
    palette[i] = 0xff000000 | ((b << 3 | b >> 2) << 16) | ((g << 2 | g >> 4) << 8) | (r << 3 | r >> 2);
  }
  const status = document.querySelector("#status");
  const help = document.querySelector("#help");
  const bindings = document.querySelector("#bindings");
  const legend = document.querySelector("#keys");
  const gameBindings = document.querySelector("#game-bindings");
  const tutorialButton = document.querySelector("#show-tutorial");
  const keys = new Set();
  const mapped = new Set([
    "KeyW","KeyA","KeyS","KeyD","ArrowUp","ArrowLeft","ArrowDown","ArrowRight",
    "KeyZ","KeyX","KeyC","KeyV","KeyQ","KeyI","KeyJ","KeyK","KeyL","KeyP","Escape","Enter","Space"
  ]);
  let runtime, lastRead = 0, lastPaint = -100, pointer = null, touch = [-1,-1], controlSource = "touch", menuHeld = false;
  let priorView = -1, priorTitle = -2, priorSelected = -1, priorLesson = -1;

  const bound = (value, low, high) => Math.max(low, Math.min(high, value));
  const key = (...codes) => codes.some(code => keys.has(code));
  const axis = (negative, positive) => Number(positive) - Number(negative);
  const pressed = (controller, button) => Boolean(controller?.buttons[button]?.pressed);
  const padAxis = (controller, number) => {
    const value = controller?.axes[number] || 0;
    return Math.abs(value) > .16 ? value : 0;
  };
  function setTouch(event) {
    const rect = screen.getBoundingClientRect();
    touch = [bound(Math.floor((event.clientX - rect.left) * 400 / rect.width), 0, 399),
             bound(Math.floor((event.clientY - rect.top) * 240 / rect.height), 0, 239)];
  }
  function releaseTouch(event) {
    if (pointer === event.pointerId) {
      pointer = null;
      touch = [-1,-1];
    }
  }
  screen.addEventListener("pointerdown", event => {
    if (pointer !== null || !runtime || asleep) return;
    screen.focus({preventScroll: true});
    pointer = event.pointerId;
    screen.setPointerCapture(pointer);
    controlSource = "touch";
    setTouch(event);
    step(performance.now(),true);
  });
  screen.addEventListener("pointermove", event => { if (pointer === event.pointerId) setTouch(event); });
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) screen.addEventListener(type,releaseTouch);
  function clearInput() {
    keys.clear();
    pointer = null;
    touch = [-1,-1];
    virtualButtons = 0;
    virtualAxes.fill(0);
  }
  window.addEventListener('blur', clearInput);
  window.addEventListener("keydown", event => {
    if (asleep || !mapped.has(event.code) || !runtime || event.metaKey || event.ctrlKey || event.altKey) return;
    if (bindings.open || (event.target !== screen && event.target !== document.body && event.code!=='Escape')) return;
    event.preventDefault();
    if ((event.code === "KeyP" || event.code === "Escape") && !event.repeat) {
      if (event.code === 'Escape' && ![2,3,6].includes(priorView)) {
        if (priorView !== 0) runtime._deck_preview_home();
        else if (embedded) parent.document.querySelector('#player').close();
      } else runtime._deck_preview_pause();
      step(performance.now(),true);
      return;
    }
    keys.add(event.code);
    controlSource = "buttons";
    if (!event.repeat) step(performance.now(),true);
  });
  window.addEventListener("keyup", event => {
    if (!keys.delete(event.code) || !runtime) return;
    step(performance.now());
  });
  const homeKeys = [["Arrows","Browse"],["Enter","Open"],["C","Library"],["V","Settings"],["X","Records"]];
  function gameName(id) {
    return runtime.UTF8ToString(runtime._deck_preview_game_name(id));
  }
  help.addEventListener("click", () => {
    if (!runtime) return;
    const playing = priorView === 2 || priorView === 3;
    const learning = priorView === 6;
    const title = document.querySelector("#bindings-title");
    title.textContent = playing || learning ? gameName(priorTitle) : "Controls";
    gameBindings.hidden = !playing;
    gameBindings.textContent = playing ? runtime.UTF8ToString(runtime._deck_preview_game_controls(priorTitle)) : "";
    tutorialButton.hidden = ![0,1,2,3].includes(priorView);
    const rows = learning ? [["Enter","Next"],["X","Back"],["C","Replay"],["Esc","Finish"]] :
      playing ? [["P","Pause"]] : homeKeys;
    legend.replaceChildren(...rows.flatMap(([key, action]) => {
      const term = document.createElement("dt"), detail = document.createElement("dd");
      term.textContent = key; detail.textContent = action;
      return [term, detail];
    }));
    clearInput();
    bindings.showModal();
  });
  tutorialButton.addEventListener("click", () => {
    bindings.close();
    // The dialog's close event runs later. Return keyboard control before
    // the first lesson is painted so an immediate Enter advances the page.
    screen.focus({preventScroll:true});
    runtime._deck_preview_tutorial();
    step(performance.now(),true);
  });
  bindings.addEventListener("close", () => screen.focus({preventScroll:true}));
  // Reveal the original 400 × 240 menu through a temporary mask. It never
  // owns input or draws into the framebuffer the handheld code reads.
  const menuMotion = matchMedia('(prefers-reduced-motion: reduce)');
  // Only the cursor intro follows the site's per-tab override. The games
  // continue to use the device preference for effects during play.
  let playCursors = false;
  try { playCursors = sessionStorage.getItem('ericmakes:play-cursors') === 'on' } catch {}
  const visited = new Set();
  let curtain, animation;
  function finishMenu() {
    if (!curtain) return;
    cancelAnimationFrame(animation);
    curtain?.remove();
    curtain = null;
  }
  function composeMenu(view) {
    finishMenu();
    if ((menuMotion.matches && !playCursors) || view>1 || visited.has(view)) return;
    visited.add(view);
    const mask = document.createElement('canvas');
    curtain = mask;
    mask.width = screen.width;
    mask.height = screen.height;
    mask.setAttribute('aria-hidden','true');
    mask.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    screen.after(mask);
    const c = mask.getContext('2d');
    c.scale(mask.width/400,mask.height/240);
    const colors = ['#70afff','#c4a4ff','#95dfff','#7de6c6','#ffa4cf'];
    const arrow = new Path2D('M0 0v12l3-3 2.5 5 2-1L5.5 8H11Z');
    const start = performance.now();
    const ease = t => t*t*(3-2*t);
    const range = t => Math.max(0,Math.min(1,t));
    function draw(now) {
      const t=now-start;
      if ((menuMotion.matches && !playCursors) || t>=1230) return finishMenu();
      const hands=[];
      const line = (x,y,w,h,delay,duration,index,rows=1) => {
        const k=range((t-delay)/duration);
        const opened=ease(k);
        const amount=rows===1?w*opened:w*Math.floor(opened*rows)/rows;
        c.clearRect(x,y,Math.ceil(amount),h);
        if (k>0 && k<1) hands.push([x+opened*w,y+.64*h,index,Math.min(1,k*8,(1-k)*7)]);
      };
      c.fillStyle='#111d2b';
      c.fillRect(0,0,400,240);
      // Use the same tile boundaries as the launcher in shell.cpp.
      const split=view===0 ? 264 : 324;
      line(0,0,split,35,0,540,2,view===0?31:18);
      line(split,0,400-split,35,120,345,3);
      if (view===0) {
        line(0,35,400,117,10,635,0);
        for(let i=0;i<5;i++) {
          const x=i===0?0:i*76+8,w=i===0?84:i===4?88:76;
          line(x,152,w,50,90+i*66,350,i);
          line(x,202,w,38,410+i*66,470,i,15);
        }
      } else {
        for(let i=0;i<5;i++) {
          const x=12+i%3*128+(i>2?64:0),y=i<3?42:132;
          line(x,y,121,59,50+i*63,350,i);
          line(x,y+59,121,23,369+i*63,470,i,16);
        }
      }
      for(const [x,y,index,opacity] of hands) {
        c.save();
        c.translate(x,y);
        c.rotate(-.23);
        c.globalAlpha=opacity;
        c.fillStyle=colors[index]; c.strokeStyle='#0b0e14';
        c.fill(arrow); c.stroke(arrow);
        c.restore();
      }
      mask.style.opacity=range((1230-t)/150);
      animation=requestAnimationFrame(draw);
    }
    draw(start);
  }
  // Browsing or pressing Play always wins over the first menu animation.
  for(const action of ['keydown','pointerdown']) addEventListener(action,finishMenu,true);


  function updateScreenLabel(view, title, selected) {
    const lesson = view === 6 ? runtime._deck_preview_lesson_page() : -1;
    if (view === priorView && title === priorTitle && selected === priorSelected && lesson === priorLesson) return;
    if (view!==priorView) composeMenu(view);
    else if (selected!==priorSelected) finishMenu();
    priorView = view; priorTitle = title; priorSelected = selected; priorLesson = lesson;
    pause.hidden = ![2,3].includes(view);
    pause.querySelector('span').textContent = view === 3 ? 'Resume' : 'Pause';
    document.querySelector('#home').hidden = view === 0;
    const screenNames = ["Home","Library","Playing","Paused","Controls","Records","How to play"];
    if (view === 6) {
      const name = runtime.UTF8ToString(runtime._deck_preview_lesson_title());
      screen.setAttribute("aria-label", gameName(title)+" tutorial, step "+(lesson+1)+", "+name);
    } else if (view === 2 || view === 3) screen.setAttribute("aria-label", screenNames[view]+" "+gameName(title));
    else if (view === 0 || view === 1) screen.setAttribute("aria-label", "Gradient Deck "+screenNames[view]+", "+gameName(selected)+" selected");
    else screen.setAttribute("aria-label","Gradient Deck "+screenNames[view]);
  }
  function connectedGamepad() {
    try { return Array.from(navigator.getGamepads?.() || []).find(pad => pad?.connected); }
    catch (_) { return undefined; }
  }
  // The menu uses frames captured from these same five games. Composite
  // the controls over each image so the C++ buttons retain their hit areas.
  let coversChanged=false, hasCover=false;
  const covers=[
    '/assets/img/gradient-deck/plays/lantern-tide.webp?v=f3aa98949f',
    '/assets/img/gradient-deck/plays/skyloom.webp?v=316c035d73',
    '/assets/img/gradient-deck/plays/rimehaven.webp?v=4c919c4258',
    '/assets/img/gradient-deck/plays/ghostfreight.webp?v=b29dcfdf07',
    '/assets/img/gradient-deck/plays/glass-meridian.webp?v=f3033d399d'
  ].map(src=>{
    const image=new Image();
    image.onload=()=>{ coversChanged=true };
    image.decoding='async';
    image.src=src;
    return image;
  });
  function preview(id,x,y,w,h,banner) {
    const img=covers[id];
    if (!img?.naturalWidth) return false;
    hasCover=true;
    const scale=screen.width/400;
    x*=scale; y*=scale; w*=scale; h*=scale;
    // Crop the large banner to the actual board, keeping the in-game
    // action buttons out of the way of Play and How to play.
    const board=banner ? [.76,1,.62,1,.78][id] : 1;
    const width=img.naturalWidth*board;
    const factor=Math.max(w/width,h/img.naturalHeight);
    const sw=w/factor,sh=h/factor;
    context.drawImage(img,(width-sw)/2,(img.naturalHeight-sh)/2,sw,sh,x,y,w,h);
    if (banner) {
      const shade=context.createLinearGradient(x,y,x+w,y);
      shade.addColorStop(0,'#04090ff7');
      shade.addColorStop(.4,'#060b14d9');
      shade.addColorStop(.8,'#060b1400');
      context.fillStyle=shade;
      context.fillRect(x,y,w,h);
    }
    return true;
  }
  function step(now, forcePaint = false) {
    if (!runtime || asleep) return;
    const activePad = bindings.open ? undefined : connectedGamepad();
    runtime._deck_preview_keyboard(Number(!activePad && controlSource === "buttons"));
    const menu = pressed(activePad,9);
    if (menu && !menuHeld) runtime._deck_preview_pause();
    menuHeld = menu;
    const lx = axis(key("ArrowLeft","KeyA") || pressed(activePad,14),key("ArrowRight","KeyD") || pressed(activePad,15)) || virtualAxes[0] || padAxis(activePad,0);
    const ly = axis(key("ArrowUp","KeyW") || pressed(activePad,12),key("ArrowDown","KeyS") || pressed(activePad,13)) || virtualAxes[1] || padAxis(activePad,1);
    const rx = axis(key("KeyJ"),key("KeyL")) || virtualAxes[2] || padAxis(activePad,2);
    const ry = axis(key("KeyI"),key("KeyK")) || virtualAxes[3] || padAxis(activePad,3);
    const buttons = virtualButtons | (key("KeyZ","Enter","Space") || pressed(activePad,0) ? 1 : 0) |
      (key("KeyX") || pressed(activePad,1) ? 2 : 0) |
      (key("KeyC") || pressed(activePad,2) ? 4 : 0) |
      (key("KeyV") || pressed(activePad,3) ? 8 : 0) |
      (priorView===2 && (priorTitle===0||priorTitle===4) && (key("KeyQ") || pressed(activePad,4)) ? 16 : 0);
    paintInput(lx,ly,rx,ry,buttons);
    const dt = bound((now - lastRead) / 1000, 0, .1);
    lastRead = Math.max(now,lastRead);
    if (!bindings.open) runtime._deck_preview_tick(lx,ly,rx,ry,buttons,touch[0],touch[1],
      Number(Boolean(activePad) || controlSource !== "touch"),dt,now>>>0);
    if (!forcePaint && !coversChanged && (now - lastPaint < (priorView===2?15:31) || !runtime._deck_preview_dirty())) return;
    lastPaint = now;
    runtime.panorama=null;
    coversChanged=hasCover=false;
    runtime._deck_preview_draw(now>>>0);
    const start = runtime._deck_preview_pixels() >>> 1;
    const pixels = runtime.HEAPU16.subarray(start,start + rgba.length);
    palette[0x0821]=runtime.panorama||hasCover?0:0xff080408;
    for (let i = 0; i < rgba.length; i++) rgba[i] = palette[pixels[i]];
    if (runtime.panorama||hasCover) {
      if (runtime.panorama) plates.draw(...runtime.panorama);
      ink.putImageData(frame,0,0);
      context.drawImage(layer,0,0);
    } else context.putImageData(frame,0,0);
    updateScreenLabel(runtime._deck_preview_view(),runtime._deck_preview_title(),runtime._deck_preview_selected());
  }
  const previousAxes = [0,0,0,0];
  let previousButtons = 0;
  function paintInput(lx,ly,rx,ry,bits) {
    const axes = [lx,ly,rx,ry];
    for (let i=0; i<4; i+=2) {
      if (axes[i]===previousAxes[i] && axes[i+1]===previousAxes[i+1]) continue;
      previousAxes[i]=axes[i]; previousAxes[i+1]=axes[i+1];
      const ratio=30/Math.max(1,Math.hypot(axes[i],axes[i+1]));
      sticks[i/2].firstElementChild.style.transform='translate('+ratio*axes[i]+'%,'+ratio*axes[i+1]+'%)';
    }
    if (bits === previousButtons) return;
    previousButtons = bits;
    for (const button of buttonsOnCase) button.classList.toggle('pressed',Boolean(bits & +button.dataset.bit));
  }
  function interact() {
    screen.focus({preventScroll:true});
    controlSource='case';
    step(performance.now(),true);
  }
  // Each control owns its own pointer so the sticks and switches can be held together.
  sticks.forEach((stick,index) => {
    function set(event) {
      const r=stick.getBoundingClientRect();
      const x=(event.clientX-r.left-r.width/2)/(r.width*.33);
      const y=(event.clientY-r.top-r.height/2)/(r.height*.33);
      const scale=Math.max(1,Math.hypot(x,y));
      virtualAxes[index*2]=x/scale;
      virtualAxes[index*2+1]=y/scale;
    }
    stick.onpointerdown=event=>{
      if (stick.active !== undefined) return;
      event.preventDefault();
      stick.active=event.pointerId;
      stick.setPointerCapture(event.pointerId);
      set(event); interact();
    };
    stick.onpointermove=event=>{ if(stick.active===event.pointerId) set(event); };
    stick.onlostpointercapture=event=>{
      if (stick.active!==event.pointerId) return;
      delete stick.active;
      virtualAxes[index*2]=virtualAxes[index*2+1]=0;
      step(performance.now(),true);
    };
  });
  for (const button of buttonsOnCase) {
    const bit = +button.dataset.bit;
    button.onpointerdown=event=>{
      if (button.active !== undefined) return;
      event.preventDefault();
      button.active=event.pointerId;
      button.setPointerCapture(event.pointerId);
      virtualButtons |= bit;
      interact();
    };
    button.onlostpointercapture=event=>{
      if(button.active!==event.pointerId) return;
      delete button.active;
      virtualButtons &= ~bit;
      step(performance.now(),true);
    };
    button.onclick=event=>{
      if (event.detail) return;
      virtualButtons |= bit;
      interact();
      virtualButtons &= ~bit;
      step(performance.now(),true);
    };
  }
  document.querySelector('#home').onclick = () => {
    if (!runtime) return;
    clearInput();
    runtime._deck_preview_home();
    step(performance.now(),true);
    screen.focus({preventScroll:true});
  };
  pause.onclick = () => {
    runtime._deck_preview_pause();
    step(performance.now(),true);
    screen.focus({preventScroll:true});
  };
  expand.onclick = () => {
    const on = document.body.classList.toggle('expanded');
    expand.setAttribute('aria-pressed',String(on));
    expand.querySelector('span').textContent = on ? 'Show Deck' : 'Screen only';
    screen.focus({preventScroll:true});
  };
  function loop(now) {
    if (asleep) return;
    step(now);
    loopId=requestAnimationFrame(loop);
  }
  function open(game) {
    pending = game;
    asleep = false;
    if (!runtime) return;
    cancelAnimationFrame(loopId);
    clearInput();
    lastRead=performance.now();
    if (game === null) runtime._deck_preview_home();
    else if (/^[0-4]$/.test(game) && !(priorTitle===Number(game) && [2,3,6].includes(priorView)))
      runtime._deck_preview_open(Number(game));
    step(lastRead,true);
    screen.focus({preventScroll:true});
    loopId=requestAnimationFrame(loop);
  }
  function sleep() {
    finishMenu();
    asleep = true;
    audio.hush();
    if (bindings.open) bindings.close();
    cancelAnimationFrame(loopId);
    clearInput();
  }
  window.deckPlayer = {open,sleep};
  loadGradientDeck({
    locateFile: (file,base) => file==='runtime.wasm' ? 'runtime.wasm?v=c3399a9f20' : base+file
  }).then(result => {
    runtime = result;
    runtime.preview = preview;
    runtime.sound = (action,value) => audio.play(action,value);
    runtime._deck_preview_init(performance.now()>>>0);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const updateMotion = () => runtime._deck_preview_reduce_motion(Number(motion.matches));
    updateMotion();
    motion.addEventListener('change', updateMotion);
    status.hidden = true;
    if (!asleep) open(pending);
  }).catch(error => {
    status.hidden = false;
    status.textContent = 'Couldn’t start the game. Reload this page to try again.';
    console.error(error);
  });
})();
