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
  const readScreen = fraction => page.locator('.printed-screen').evaluate(async (img, fraction) => {
    scrollTo({ top:innerHeight*fraction, behavior:'instant' });
    for (let i=0; i<6; i++) await new Promise(requestAnimationFrame);
    return img.style.clipPath;
  }, fraction);
  const part = await readScreen(.075);
  assert.match(part, /^inset/);
  assert.notEqual(part, await readScreen(.3));
  assert.equal(await readScreen(.075), part);
  assert.equal(await readScreen(0), '');

  for (const name of ['wind-tunnel','penny-hockey','console','chemistry-station','lego-football']) {
    const section = page.locator('.reel .' + name);
    const seek = fraction => section.evaluate(async (el, fraction) => {
      const top = scrollY + el.getBoundingClientRect().top - innerHeight * fraction;
      scrollTo({ top:Math.round(top), behavior:'instant' });
      // Wait for intersection, measurement, and painting to settle.
      for (let i=0; i<6; i++) await new Promise(requestAnimationFrame);
      return {
        heading: el.querySelector('h2').style.clipPath,
        text: el.querySelector('p').style.clipPath,
        photos: [...el.querySelectorAll('.print')].map(p => p.style.transform),
        strokes: [...el.querySelectorAll('.jets path')].map(p => p.style.strokeDashoffset)
      };
    }, fraction);
    const start = await seek(.41);
    const middle = await seek(.22);
    assert.notEqual(start.heading, middle.heading, name);
    assert.notEqual(middle.text, '', name);
    assert.equal((await seek(-.14)).text, '', name);
    assert.deepEqual(await seek(.22), middle, name);
    assert.deepEqual(await seek(.41), start, name);
  }

  await visit('/projects/penny-hockey/#budget');
  await page.waitForFunction(() => scrollY > 1000 && document.querySelector('.cost .mouse'));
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
  console.log('Reverse scroll, budget, reload, page entrances and reduced motion passed.');
}

chromium.launch().then(async browser => {
  try { await check(browser) } finally { await browser.close() }
}).catch(error => { console.error(error); process.exitCode=1 });
