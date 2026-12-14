// Run with Playwright installed, against a static copy or a deployment.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const baseURL = process.argv[2] || 'http://127.0.0.1:4173';

async function check(browser) {
  const page = await browser.newPage({ baseURL, viewport:{ width:1320, height:810 }, reducedMotion:'no-preference' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  async function visit(path) {
    await page.goto(path, { waitUntil:'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
  }
  async function checkEntrance(path) {
    await visit(path);
    await page.waitForFunction(() =>
      [...document.querySelectorAll('main .mouse')].filter(m => Number(m.style.opacity) > .25).length >= 2
    );
  }

  await visit('/');
  await page.locator('.replay:enabled').waitFor({ state:'visible', timeout:15000 });
  const scrollCover = fraction => page.evaluate(fraction =>
    scrollTo({ top:innerHeight*fraction, behavior:'instant' }), fraction);
  const coverMoving = () => page.waitForFunction(() =>
    [...document.querySelectorAll('.sequence .mouse')].some(m => +m.style.opacity > .4));
  const coverStopped = clip => page.waitForFunction(clip =>
    document.querySelector('.printed-screen').style.clipPath === clip &&
    [...document.querySelectorAll('.sequence .mouse')].every(m => +m.style.opacity === 0), clip);
  await scrollCover(.19);
  await coverMoving();
  await coverStopped('inset(50%)');
  await scrollCover(0);
  await coverMoving();
  await coverStopped('');

  for (const name of ['wind-tunnel','penny-hockey','console','chemistry-station','lego-football']) {
    const selector = '.reel .' + name;
    const section = page.locator(selector);
    const seek = fraction => section.evaluate((el, fraction) => {
      const top = scrollY + el.getBoundingClientRect().top - innerHeight * fraction;
      scrollTo({ top:Math.round(top), behavior:'instant' });
      return scrollY;
    }, fraction);
    const moving = () => page.waitForFunction(selector => {
      const el = document.querySelector(selector);
      return el.querySelector('p').style.clipPath &&
        [...el.querySelectorAll('.mouse')].filter(m => +m.style.opacity > .25).length >= 2;
    }, selector);
    const settled = built => page.waitForFunction(({selector,built}) => {
      const el = document.querySelector(selector);
      const stopped = [...el.querySelectorAll('.mouse')].every(m => +m.style.opacity === 0);
      if (!stopped || el.querySelector('.visual').style.opacity !== String(+built)) return false;
      if (!built) return el.querySelector('h2').style.opacity === '0';
      return [...el.querySelectorAll('h2,p,.open')].every(e => !e.style.clipPath) &&
        [...el.querySelectorAll('.print,.visual')].every(e => !e.style.transform) &&
        [...el.querySelectorAll('.jets path')].every(e => !e.style.strokeDashoffset);
    }, {selector,built});

    // One scroll event starts the whole composition, even away from the top.
    const start = await seek(.45);
    await moving();
    await settled(true);
    assert.equal(await page.evaluate(() => scrollY),start,name);
    // Small movements in the reading area leave it intact and unpinned.
    await seek(-.08);
    await seek(-.03);
    const offset = await section.evaluate(el =>
      el.querySelector('.frame').getBoundingClientRect().top - el.getBoundingClientRect().top);
    assert.ok(Math.abs(offset)<1,name);
    await settled(true);

    const end = await seek(.74);
    await moving();
    await settled(false);
    assert.equal(await page.evaluate(() => scrollY),end,name);
  }


  await visit('/projects/penny-hockey/#budget');
  await page.waitForFunction(() => scrollY > 1000 && document.querySelector('.cost .mouse'));
  await page.waitForFunction(() => [...document.querySelectorAll('.cost .mouse')].some(m => +m.style.opacity > .25));
  await page.waitForFunction(() => [...document.querySelectorAll('.cost-fill')].every(b => b.style.transform === 'scaleX(1)') &&
    [...document.querySelectorAll('.cost .mouse')].every(m => +m.style.opacity === 0));
  const costs = await page.locator('.cost table').evaluateAll(tables => tables.map(table =>
    [...table.querySelectorAll('tbody td:last-child')].reduce((cents, cell) =>
      cents + Math.round(Number(cell.textContent.slice(1))*100), 0)
  ));
  assert.deepEqual(costs, [890,4190]);
  await page.reload();
  await page.waitForFunction(() => scrollY === 0 && !location.hash);
  for (const name of ['wind-tunnel','penny-hockey','gradient-deck','chemistry-station','lego-football'])
    await checkEntrance('/projects/' + name + '/');
  for (const name of ['arduino','baez','lantern','design-process','penny-hockey','smart-goals'])
    await checkEntrance('/notebook/' + name + '/');

  await page.emulateMedia({ reducedMotion:'reduce' });
  await visit('/');
  assert.equal(await page.locator('.mouse').count(), 0);
  assert.equal(await page.locator('.project-list a').count(), 5);
  assert.deepEqual(errors, []);
  console.log('Timed builds, reverse scrolling, budget, reload, page entrances and reduced motion passed.');
}

chromium.launch().then(async browser => {
  try { await check(browser) } finally { await browser.close() }
}).catch(error => { console.error(error); process.exitCode=1 });
