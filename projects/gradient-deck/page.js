'use strict';

// Leave the links usable on their own, including when opened in a new tab.
const player = document.getElementById('player');
const display = player.querySelector('iframe');
let selection;
function runPlayer() {
  if (!player.open || !display.contentWindow.deckPlayer) return;
  display.contentWindow.deckPlayer.open(selection);
}
display.addEventListener('load', runPlayer);
document.querySelectorAll('[data-play]').forEach(link => {
  link.addEventListener('click', event => {
    if (!player.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selection = new URL(link.href).searchParams.get('game');
    stopComparison();
    stopPreviews();
    player.showModal();
    if (display.hasAttribute('src')) runPlayer();
    else {
      const url=new URL(link.href);
      url.searchParams.set('embed','1');
      display.src=url.href;
    }
  });
});
document.getElementById('close-player').onclick = () => player.close();
player.addEventListener('close', () => display.contentWindow.deckPlayer?.sleep());

const viewer = document.querySelector('.viewport iframe');
const spread = document.querySelector('#spread');
const parts = [...document.querySelectorAll('[data-part]')];
let part = 'all';
const model = () => viewer.contentWindow.deckModel;
function updateSpread(smooth = true) {
  spread.style.setProperty('--amount', spread.value + '%');
  spread.setAttribute('aria-valuetext', spread.value + '% apart');
  model()?.select(part, spread.valueAsNumber / 100, smooth);
}
spread.addEventListener('input', () => updateSpread(false));
document.querySelectorAll('[data-spread]').forEach(button => {
  button.onclick = () => {
    spread.value = button.dataset.spread;
    updateSpread();
  };
});
document.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => model()?.view(button.dataset.view);
});
parts.forEach(item => {
  item.addEventListener('toggle', () => {
    if (!item.open) {
      if (parts.every(panel => !panel.open)) {
        part = 'all';
        spread.value = 83;
        updateSpread();
      }
      return;
    }
    for (const other of parts) if (item !== other) other.open = false;
    part = item.dataset.part;
    spread.value = part === 'all' ? 83 : 64;
    updateSpread();
    // Keep the assembly in view when the part list stacks below it.
    const bounds = viewer.getBoundingClientRect();
    if (matchMedia('(max-width:870px)').matches && bounds.top < -40 && bounds.bottom > -500)
      viewer.closest('.model').scrollIntoView({block:'start'});
  });
});
viewer.addEventListener('load', () => {
  if (viewer.contentWindow.location.href === 'about:blank') return;
  if (model()) updateSpread(false);
  else {
    const fallback = document.querySelector('.fallback');
    viewer.hidden = true;
    document.querySelectorAll('.tools,.orbit,.scrub').forEach(el => el.hidden = true);
    fallback.hidden = false;
  }
});

// Reproduce the original observed directions, then apply the axis correction.
const test = document.querySelector('.test');
const pad = test.querySelector('.pad');
const stick = pad.querySelector('.well span');
const dots = [...test.querySelectorAll('.target')];
const modes = [...test.querySelectorAll('.mode button')];
const arrows = [...pad.querySelectorAll('button')];
let input = [-1, 0], remapped = 0;
function offset(el, x, y, distance) {
  el.style.setProperty('--x', x * distance + '%');
  el.style.setProperty('--y', y * distance + '%');
}
function direction(x, y) {
  return y === 0 ? (x < 0 ? 'left' : 'right') : (y < 0 ? 'up' : 'down');
}
function showStick() {
  const [x,y] = input;
  const [dx,dy] = remapped ? input : [-y,x];
  offset(stick,x,y,29);
  offset(dots[1-remapped],0,0,0);
  offset(dots[remapped],dx,dy,185);
  arrows.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.dir === input.join(','))));
  modes.forEach((button,index) => button.setAttribute('aria-pressed', String(index === remapped)));
  test.querySelector('output').value = 'Push ' + direction(x,y) + '. The ' + (remapped ? 'right' : 'left') +
    ' dot moves ' + direction(dx,dy) + '.';
}
arrows.forEach(button => {
  button.onclick = () => { input = button.dataset.dir.split(',').map(Number); showStick(); };
});
modes.forEach((button,index) => {
  button.onclick = () => { remapped = index; showStick(); };
});
test.addEventListener('keydown', event => {
  const index = ['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(event.key);
  if (index === -1) return;
  event.preventDefault();
  arrows[index].click();
});
function dragStick(event) {
  const box = pad.getBoundingClientRect();
  const x = event.clientX - box.left - box.width/2;
  const y = event.clientY - box.top - box.height/2;
  if (Math.hypot(x,y) < 7) return;
  input = Math.abs(x) > Math.abs(y) ? [Math.sign(x),0] : [0,Math.sign(y)];
  showStick();
}
pad.addEventListener('pointerdown', event => {
  if (event.target.closest('button')) return;
  pad.setPointerCapture(event.pointerId);
  dragStick(event);
});
pad.addEventListener('pointermove', event => {
  if (pad.hasPointerCapture(event.pointerId)) dragStick(event);
});
showStick();

// Both recordings use the same 30 Hz game clock. Keep the videos on the
// same frame when somebody scrubs back through the release.
const clips = [...document.querySelectorAll('.runs video')];
const scrub = document.querySelector('#frame');
const motion = document.querySelector('#motion');
const reducedMotion = matchMedia('(prefers-reduced-motion:reduce)');
let comparing = false, playback = 0, started = false, prepared;
// A local static server may serve the entire file without byte-range support.
// Keep the two short takes seekable there as well as on the live site.
function prepareRuns() {
  if (!prepared) prepared = Promise.all(clips.map(async clip => {
    const response = await fetch(clip.dataset.src);
    if (!response.ok) throw new Error(response.status);
    const source = await response.blob();
    clip.preload = 'auto';
    clip.src = URL.createObjectURL(source);
  })).then(() => true).catch(() => {
    motion.hidden = scrub.hidden = true;
    return false;
  });
  return prepared;
}
function indicateFrame(value) {
  scrub.value = value;
  scrub.style.setProperty('--amount',100*value/scrub.max+'%');
  scrub.setAttribute('aria-valuetext',(value/30).toFixed(2)+' seconds');
}
function stopComparison() {
  comparing = false;
  cancelAnimationFrame(playback);
  for (const clip of clips) clip.pause();
  motion.setAttribute('aria-label','Play both runs');
  motion.querySelector('use').setAttribute('href','#play');
}
function followFrames() {
  if (!comparing) return;
  const time = clips[0].currentTime;
  if (clips[0].ended) { stopComparison(); indicateFrame(+scrub.max); return; }
  if (Math.abs(time - clips[1].currentTime) > .06 && !clips[1].seeking) clips[1].currentTime = time;
  indicateFrame(Math.min(+scrub.max,Math.floor(time*30)));
  playback = requestAnimationFrame(followFrames);
}
function seek(frame) {
  for (const clip of clips) clip.currentTime = (frame+.1)/30;
  indicateFrame(frame);
}
async function playBoth() {
  if (comparing || !await prepareRuns() || player.open || document.hidden) return;
  if (!started || scrub.value === scrub.max) seek(0);
  started = comparing = true;
  motion.setAttribute('aria-label','Pause both runs');
  motion.querySelector('use').setAttribute('href','#pause-icon');
  Promise.all(clips.map(clip => {
    clip.playbackRate = .55;
    return clip.play();
  })).then(followFrames).catch(() => { if (comparing) stopComparison(); });
}
motion.onclick = () => comparing ? stopComparison() : playBoth();
scrub.oninput = async () => {
  started = true;
  stopComparison();
  if (await prepareRuns()) seek(scrub.valueAsNumber);
};
indicateFrame(scrub.valueAsNumber);
for (const clip of clips) clip.addEventListener('error', () => {
  stopComparison();
  motion.hidden = scrub.hidden = true;
});
document.addEventListener('visibilitychange', () => { if (document.hidden) stopComparison(); });


// Use recordings of real runs. Keep the poster available for readers
// who disable motion, and never run a preview behind the game itself.
const previews = new Map();
function stopPreviews() {
  for (const video of previews.values()) {
    video.pause();
    video.classList.remove('running');
  }
}
function preview(link) {
  if (reducedMotion.matches || player.open || document.hidden) return;
  let video = previews.get(link);
  if (!video) {
    video = document.createElement('video');
    video.setAttribute('aria-hidden','true');
    video.muted = true;
    video.playsInline = true;
    video.src = link.querySelector('img').dataset.clip;
    video.onplaying = () => video.classList.add('running');
    video.onended = () => video.classList.remove('running');
    link.append(video);
    previews.set(link,video);
  }
  if (video.paused) {
    video.currentTime=0;
    video.play().catch(()=>video.classList.remove('running'));
  }
}
const shelf=document.querySelector('.shelf');
for (const link of shelf.querySelectorAll('a')) {
  link.onpointerenter = e => { if(e.pointerType==='mouse') preview(link) };
  link.onfocus = () => { if(link.matches(':focus-visible')) preview(link) };
}
player.addEventListener('close',stopPreviews);
document.addEventListener('visibilitychange',()=>{if(document.hidden) stopPreviews()});
reducedMotion.addEventListener('change',stopPreviews);
if ('IntersectionObserver' in window && !navigator.connection?.saveData) {
  const seen = new WeakSet();
  const monitor = new IntersectionObserver(entries=>{
    for(const entry of entries) {
      const link=entry.target;
      if(!entry.isIntersecting) {
        const video=previews.get(link);
        if(video) { video.pause(); video.classList.remove('running') }
      } else if(entry.intersectionRatio>.6&&!seen.has(link)) {
        seen.add(link);
        preview(link);
      }
    }
  },{threshold:[0,.65]});
  for(const link of shelf.querySelectorAll('a')) monitor.observe(link);
}

const product = document.querySelector('.product');
const fine = matchMedia('(hover:hover) and (pointer:fine)');
product.addEventListener('pointermove', event => {
  if (reducedMotion.matches || !fine.matches) return;
  const box = product.getBoundingClientRect();
  product.style.setProperty('--turn',((event.clientX-box.left)/box.width-.5)*10+'deg');
  product.style.setProperty('--lean',(.5-(event.clientY-box.top)/box.height)*9+'deg');
  product.style.setProperty('--lift','-6px');
});
product.addEventListener('pointerleave', () => {
  for (const key of ['--turn','--lean','--lift']) product.style.removeProperty(key);
});

// Start movement where it explains something, once the reader can see it.
if ('IntersectionObserver' in window) {
  const observe = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.target === clips[0]) {
        if (entry.isIntersecting) prepareRuns();
        if (!entry.isIntersecting) stopComparison();
        else if (entry.intersectionRatio >= .65 && !started && !reducedMotion.matches && !player.open && !document.hidden)
          playBoth();
        continue;
      }
      if (entry.intersectionRatio < .25) continue;
      observe.unobserve(entry.target);
      if (reducedMotion.matches) continue;
      if (entry.target === viewer) {
        if (model()) model().reveal();
        else viewer.addEventListener('load', () => model()?.reveal(), {once:true});
      } else if (entry.target === test) {
        if (remapped || input[0] !== -1) continue;
        for (const target of [dots[0],stick]) {
          target.animate([{ transform:'translate(0,0)' },{ transform:'translate(0,0)',offset:.35 },
            { transform:getComputedStyle(target).transform }],{duration:820,easing:'ease-in-out'});
        }
      } else {
        entry.target.animate([{transform:'translateY(24px) scale(.93)'},{transform:'none'}],
          {duration:740,easing:'cubic-bezier(.2,.85,.2,1)'});
      }
    }
  },{threshold:[0,.25,.65]});
  for (const target of [clips[0],test,viewer,document.querySelector('.drawing')]) observe.observe(target);
}
