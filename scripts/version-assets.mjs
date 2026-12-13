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
function pages(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const file=resolve(dir,entry.name);
    if (entry.isDirectory()) pages(file);
    else if (entry.name.endsWith('.html')) page(file);
  }
}
function page(file) {
  update(file,/(<(?:script|link|img) [^>]*?(?:src|href)=")(?!https?:)([^"?#]+\.(?:js|css|svg|webp))(?:\?v=\w+)?(?=")/g);
}
page(resolve(root,'index.html'));
for (const dir of ['notebook','projects']) pages(resolve(root,dir));
