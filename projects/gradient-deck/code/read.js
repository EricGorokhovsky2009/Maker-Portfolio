(() => {
  const files = [...document.querySelectorAll('a[data-file]')];
  // Ordinary source links still work without JavaScript. Keep each view shareable.
  for (const link of files) {
    link.dataset.url = link.href;
    link.href = '#' + link.dataset.file;
  }
  let request;
  async function read() {
    request?.abort();
    request = new AbortController();
    const [key,fn] = location.hash.slice(1).split('/');
    const file = files.find(link => link.dataset.file === key) || files[0];
    const url = file.dataset.url;
    for (const link of files) {
      if (link === file) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    const code = document.querySelector('code');
    const name = file.dataset.name || new URL(url).pathname.split('/').pop();
    document.querySelector('h2').textContent = name;
    const download = document.querySelector('[download]');
    download.href = url;
    download.download = name;
    document.querySelector('article').hidden = false;
    if (code.dataset.loaded === key && !fn && !code.querySelector('.focus')) return;
    code.setAttribute('aria-busy','true');
    try {
      const response = await fetch(url,{signal:request.signal});
      if (!response.ok) throw Error();
      const source = await response.text();
      const rows = document.createDocumentFragment();
      let target;
      for (const text of source.trimEnd().split('\n')) {
        const line = document.createElement('span');
        line.textContent = text + '\n';
        if (text.trimStart().startsWith('//')) line.className = 'comment';
        if (fn && !target && text.includes(' '+fn+'(') && text.trimEnd().endsWith('{')) {
          line.className = 'focus';
          target = line;
        }
        rows.append(line);
      }
      code.replaceChildren(rows);
      code.dataset.loaded = file.dataset.file;
      code.removeAttribute('aria-busy');
      code.parentElement.scrollLeft = 0;
      if (target) target.scrollIntoView({behavior:'instant'});
    } catch (error) {
      if (error.name !== 'AbortError') {
        code.removeAttribute('aria-busy');
        delete code.dataset.loaded;
        code.textContent = 'Can’t open this file here. Try the download link.';
      }
    }
  }
  window.addEventListener('hashchange',read);
  read();
})();
