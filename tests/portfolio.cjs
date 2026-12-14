// Run with Playwright installed, against a static copy or a deployment.
const assert = require('node:assert/strict');
const { chromium, devices } = require('playwright');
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
  const tip=page.locator('.progress-tip svg:last-child');
  await tip.waitFor({state:'hidden'});
  await scrollCover(.19);
  await tip.waitFor({state:'visible'});
  await coverMoving();
  await coverStopped('inset(50%)');
  await tip.waitFor({state:'hidden'});
  assert.ok(await page.locator('.progress-track i').evaluate(fill => fill.getBoundingClientRect().width>0));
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

    if(name==='wind-tunnel') {
      // Continue down past the project. Hands must erase it while still visible.
      await seek(-.48);
      await moving();
      await settled(false);
      await seek(.14);
      await moving();
      await settled(true);
    }
    const end = await seek(.74);
    await moving();
    await settled(false);
    assert.equal(await page.evaluate(() => scrollY),end,name);
  }


  const showAt = (selector, y) => page.locator(selector).first().evaluate((el,y) => {
    scrollTo({top:scrollY+el.getBoundingClientRect().top-innerHeight*y,behavior:'instant'});
  },y);
  const writing = selector => page.waitForFunction(sel => {
    const target = document.querySelector(sel);
    return target.style.clipPath.startsWith('polygon') && !target.style.opacity;
  },selector);
  const finished = selector => page.waitForFunction(sel =>
    [...document.querySelectorAll(sel)].every(el => !el.style.clipPath && !el.style.opacity),selector);
  await page.locator('nav a[href="#notebook"]').click();
  await Promise.all([writing('.entry time'),writing('.entry span')]);
  await finished('.entry time,.entry span');
  await showAt('.entry',.025);
  await writing('.entry span');
  await page.waitForFunction(() => document.querySelector('.entry time').style.opacity==='0');
  await showAt('.entry',.18);
  await writing('.entry time');
  await finished('.entry time,.entry span');
  await page.evaluate(() => scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
  await page.locator('.hud-progress[aria-valuenow="100"]').waitFor();
  await tip.waitFor({state:'hidden'});
  const profile = 'https://github.com/EricGorokhovsky2009';
  await finished('#contact a');
  assert.equal(await page.getByRole('link',{name:'GitHub'}).getAttribute('href'),profile);
  await page.getByRole('link',{name:'Site code'}).click();
  await page.locator('code[data-loaded="cursors"]').waitFor();
  assert.ok((await page.locator('code').textContent()).includes('function crew('));
  assert.equal(await page.getByRole('link',{name:'GitHub'}).getAttribute('href'),profile);
  assert.equal(await page.locator('[download]').getAttribute('download'),'app.js');
  await page.getByRole('link',{name:'Homepage'}).click();
  await page.locator('code[data-loaded="home"]').waitFor();
  assert.equal(await page.locator('[download]').getAttribute('download'),'index.html');
  assert.ok((await page.locator('code').textContent()).includes('<!doctype html>'));

  await visit('/projects/gradient-deck/#games');
  const cards = '.games .shelf>a';
  assert.equal(await page.locator(cards).count(),5);
  await Promise.all(Array.from({length:5},(_,i)=>writing(cards+':nth-child('+(i+1)+') span')));
  await writing(cards+' small');
  await finished('#games h2');
  await finished(cards+' span,'+cards+' small');
  await showAt(cards,-.05);
  await writing(cards+' span');
  await page.waitForFunction(() => [...document.querySelectorAll('.games .shelf span')].every(el => el.style.opacity==='0'));
  await showAt(cards,.2);
  await writing(cards+' span');
  await finished(cards+' span,'+cards+' small');

  await visit('/projects/penny-hockey/#budget');
  await page.waitForFunction(() => scrollY > 1000 && document.querySelector('.cost .mouse'));
  await page.waitForFunction(() => [...document.querySelectorAll('.cost .mouse')].some(m => +m.style.opacity > .25));
  await page.waitForFunction(() => [...document.querySelectorAll('.cost-fill')].every(b => b.style.transform === 'scaleX(1)') &&
    [...document.querySelectorAll('.cost .mouse')].every(m => +m.style.opacity === 0));
  await finished('#budget h2');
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

  await visit('/projects/gradient-deck/code/#main/loop');
  await page.locator('code .focus').waitFor();
  await page.waitForFunction(() => {
    const pre=document.querySelector('pre');
    const line=pre.querySelector('.focus').getBoundingClientRect();
    return !pre.style.clipPath && getComputedStyle(pre.parentElement).opacity==='1' &&
      line.top>0 && line.bottom<innerHeight;
  });
  await visit('/projects/gradient-deck/play.html');
  const menu=page.locator('.deck-display canvas[aria-hidden]');
  await menu.waitFor();
  await page.keyboard.press('ArrowRight');
  await menu.waitFor({state:'detached'});
  await page.locator('#deck[aria-label*="Skyloom selected"]').waitFor();

  await page.emulateMedia({ reducedMotion:'reduce', forcedColors:'active' });
  await visit('/');
  await scrollCover(.25);
  assert.equal(await tip.isVisible(),false);
  assert.equal(await page.locator('.mouse').count(), 0);
  assert.equal(await page.locator('.project-list a').count(), 5);
  await scrollCover(0);
  const play = page.getByRole('button',{name:'Play animations'});
  const stop = page.getByRole('button',{name:'Stop animations'});
  // With Windows contrast themes the icon and progress must stay visible.
  assert.ok(await play.evaluate(button => {
    const icon = getComputedStyle(button, '::before').backgroundColor;
    const face = getComputedStyle(button, '::after').backgroundColor;
    const fill = getComputedStyle(document.querySelector('.progress-track i')).backgroundColor;
    const track = getComputedStyle(document.querySelector('.progress-track span')).backgroundColor;
    return icon!==face && fill!==track;
  }));
  await page.locator('.skip').focus();
  await page.keyboard.press('Tab');
  assert.ok(await play.evaluate(el => el===document.activeElement));
  await page.keyboard.press('Enter');
  await coverMoving();
  await stop.click();
  await page.waitForFunction(() => !document.querySelector('.mast span').style.clipPath &&
    [...document.querySelectorAll('.sample')].every(el => +el.style.opacity === 1));
  assert.equal(await page.locator('.mouse:visible').count(),0);
  await play.click();
  await coverMoving();
  await scrollCover(.25);
  await tip.waitFor({state:'visible'});
  await checkEntrance('/notebook/arduino/');
  await stop.click();
  await visit('/projects/penny-hockey/');
  await play.waitFor();
  assert.equal(await page.locator('.mouse').count(),0);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.locator('main .mouse').first().waitFor();
  assert.equal(await play.isVisible(),false);
  assert.deepEqual(errors, []);
  console.log('Timed builds, reverse scrolling, links, source, budget, reload, entrances and motion controls passed.');
}

async function checkPhone(browser) {
  const page = await browser.newPage({ ...devices['Pixel 7'], baseURL, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto('/');
  await page.getByRole('button',{name:'Play animations'}).tap();
  await page.waitForFunction(() => [...document.querySelectorAll('.sequence .mouse')].some(m => +m.style.opacity > .4));
  await page.locator('nav a[href="#notebook"]').tap();
  await page.waitForFunction(() => [...document.querySelectorAll('#notebook .mouse')].some(m => +m.style.opacity > .4));
  await page.waitForFunction(() => !document.querySelector('.entry span').style.clipPath);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth));
  await page.locator('.entry').first().tap();
  await page.waitForURL('**/notebook/**');
  await page.getByRole('button',{name:'Stop animations'}).tap();
  await page.getByRole('button',{name:'Play animations'}).waitFor();
  assert.deepEqual(errors, []);
  console.log('Phone tap navigation, cursor bounds and motion preference passed.');
}

chromium.launch().then(async browser => {
  try { await check(browser); await checkPhone(browser) } finally { await browser.close() }
}).catch(error => { console.error(error); process.exitCode=1 });
