// A new URL for each changed dependency lets returning visitors load the
// matching script, styles and icon even with an old copy in their browser.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = fileURLToPath(new URL('../',import.meta.url));
function version(url, base) {
  const path = url.startsWith('/') ? resolve(root,url.slice(1)) : resolve(base,url);
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
  return url+'?v='+hash.slice(0,10);
}

function update(file, pattern, base=dirname(file)) {
  const contents=readFileSync(file,'utf8');
  const next=contents.replace(pattern,(_,prefix,url)=>prefix+version(url,base));
  if (next!==contents) writeFileSync(file,next);
}

// Work from dependencies to their callers. Worker imports are relative to
// the worker, while new Worker() and fetch() here are relative to index.html.
update(resolve(root,'js/deck.js'),/(import ')(\.\.\/projects\/gradient-deck\/geometry\.js)(?:\?v=\w+)?/g);
update(resolve(root,'js/app.js'),/(')(js\/deck\.js|assets\/models\/deck\.json|assets\/img\/gradient-deck\/library\.webp)(?:\?v=\w+)?/g,root);
const games=resolve(root,'projects/gradient-deck');
for (const file of [resolve(root,'css/motion.css'),resolve(games,'deck.css')]) {
  update(file,/(url\()((?:\.\.)?\/assets\/isometric\.svg)(?:\?v=\w+)?(?=\))/g);
}
update(resolve(games,'player.js'),/(\?\s*')(runtime\.wasm)(?:\?v=\w+)?(?=')/g);
update(resolve(games,'player.js'),/(')(\/assets\/img\/gradient-deck\/plays\/[\w-]+\.webp)(?:\?v=\w+)?(?=')/g);
function pages(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const file=resolve(dir,entry.name);
    if (entry.isDirectory()) pages(file);
    else if (entry.name.endsWith('.html')) page(file);
  }
}
function page(file) {
  update(file,/(<(?:script|link|img) [^>]*?(?:src|href)=")(?!https?:)([^"?#]+\.(?:js|css|svg|webp|jpg))(?:\?v=\w+)?(?=")/g);
}
// Hash the finished player, including its script and WebAssembly versions.
page(resolve(games,'play.html'));
const player=version('/projects/gradient-deck/play.html',root).split('?v=')[1];
const article=resolve(games,'index.html');
const html=readFileSync(article,'utf8');
const linked=html.replace(/(href="\/projects\/gradient-deck\/play\.html)(\?game=\d+)?(?:[?&]v=\w+)?"/g,
  (_,url,game)=>url+(game?game+'&':'?')+'v='+player+'"');
if (html!==linked) writeFileSync(article,linked);
page(resolve(root,'index.html'));
update(resolve(root,'source/index.html'),/(<a href=")(\/(?:js|css)\/[^"?#]+\.(?:js|css))(?:\?v=\w+)?(?=" data-file)/g);
for (const dir of ['notebook','projects','source']) pages(resolve(root,dir));
