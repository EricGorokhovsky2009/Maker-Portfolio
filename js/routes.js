// Keep links to the old overlay pages and section bookmarks working.
(() => {
  const pages = {
    '#/p/gradient-deck': 'projects/gradient-deck/',
    '#/p/chem': 'projects/chemistry-station/',
    '#/p/wind': 'projects/wind-tunnel/',
    '#/p/penny': 'projects/penny-hockey/',
    '#/p/lego': 'projects/lego-football/',
    '#/p/site': 'projects/website/',
    '#/l/lantern': 'notebook/lantern/',
    '#/l/edp': 'notebook/design-process/',
    '#/l/baez': 'notebook/baez/',
    '#/l/pennylog': 'notebook/penny-hockey/',
    '#/l/arduino': 'notebook/arduino/',
    '#/l/smart': 'notebook/smart-goals/',
    '#profile': '#about', '#posts': '#notebook',
    '#school': '#projects', '#personal': '#projects'
  };
  function forward() {
    const to = pages[location.hash];
    if (to) location.replace(to);
  }
  forward();
  addEventListener('hashchange', forward);
})();
