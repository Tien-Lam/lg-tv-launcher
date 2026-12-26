// Glasshouse and saved values misbehaving. Needs Playwright; skipped without it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { serve } from '../dev/server.mjs';

let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skipped below */ }
const skip = chromium ? false : 'Playwright is not installed';
let site, browser;
before(async () => { if (!skip) { site = await serve({ port: 0 }); browser = await chromium.launch(); } });
after(async () => { await browser?.close(); site?.server.close(); });

// change(Glasshouse) runs before the launcher starts. store is what was saved earlier.
async function open(t, tv, { store, change, layout, missing } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (store) {
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value),
      [`stand-in:${tv}`, JSON.stringify({ store, hidden: { app: [], input: [] }, order: { app: [], input: [] } })]);
  }
  if (change) {
    await page.route('**/home-kit.js', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: `${await response.text()}\n(${change})(window.Glasshouse);` });
    });
  }
  if (missing) await page.route(missing, (route) => route.abort());
  await page.goto(`${site.url}?tv=${tv}${layout ? `&layout=${layout}` : ''}`);
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *, .toast.on'), null, { timeout: 5000 });
  return { page, errors, names: () => page.evaluate(() => window.Launcher.tv.state.inputs.map((i) => i.name)) };
}
const toast = (page, text) => page.waitForFunction((re) => new RegExp(re).test(document.querySelector('.toast.on')?.textContent), text, { timeout: 3000 });

test('starts when the saved values are damaged', { skip }, async (t) => {
  const { errors, names } = await open(t, 'simple', { store: { history: { a: 1 }, inputs: { 'hdmi1|apple tv': { name: 7 } }, ports: 3, 'picture:hdmi1|apple tv': true } });
  assert.match((await names())[0], /^Apple TV/);
  assert.deepEqual(errors, []);
});

test('a picture that does not load gives way to the generic one', { skip }, async (t) => {
  // What each picture ends up showing: its file, or nothing if it or what holds it can't be seen.
  const settle = (page) => page.waitForFunction(() => {
    const pictures = [...document.querySelectorAll('.layout img.picture')];
    const shown = pictures.map((img) => {
      for (let e = img; e; e = e.parentElement) if (e.style.visibility === 'hidden' || e.style.opacity === '0') return 'nothing';
      return img.complete && img.naturalWidth ? img.getAttribute('src').split('/').pop() : null;
    });
    return shown.length > 0 && !shown.includes(null) && shown;
  }, null, { timeout: 5000 }).then((handle) => handle.jsonValue());
  await Promise.all(['four-doors', 'one-at-a-time', 'right-now', 'shelf', 'side-menu'].map(async (layout) => {
    const some = await open(t, 'simple', { layout, missing: '**/devices/photos/*.webp' });
    const shown = await settle(some.page);
    assert.ok(shown.includes('unknown-device.webp'), layout);
    assert.ok(!shown.includes('nothing'), layout);
    const none = await open(t, 'simple', { layout, missing: '**/devices/{photos,drawings}/*.webp' });
    assert.deepEqual((await settle(none.page)).filter((name) => !/^(nothing|antenna)/.test(name)), [], layout);
    assert.deepEqual([...some.errors, ...none.errors], [], layout);
  }));
});

test('asks again when the catalogue makes no sense', { skip }, async (t) => {
  const { errors } = await open(t, 'simple', { change: (g) => {
    const real = g.catalogue, answers = [null];
    g.catalogue = (cb) => { if (answers.length) cb(null, answers.shift()); else real(cb); };
  } });
  assert.deepEqual(errors, []);
});

test('a choice that is refused does not look saved', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  const before = await names();
  await page.evaluate(() => new Promise((done) => {
    const { tv } = window.Launcher;
    window.Glasshouse.storage.set = (key, value, cb) => setTimeout(() => cb(new Error('A launcher can keep up to 256 KB.')), 20);
    tv.setChoice(tv.state.inputs[0], { name: 'Den' }, done);
  }));
  assert.deepEqual(await names(), before);
});

test('pictures leave room for everything else', { skip }, async (t) => {
  const picture = { src: 'data:image/webp;base64,'.padEnd(30000, 'A'), w: 480, h: 320 };
  const store = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`picture:other${i}`, picture]));
  const { page } = await open(t, 'simple', { store });
  const answers = await page.evaluate((p) => {
    const { tv } = window.Launcher, [one, two] = tv.state.inputs;
    const ask = (call, ...args) => new Promise((done) => tv[call](...args, (err) => done(err ? err.message : null)));
    return Promise.all([ask('setPicture', one, p), ask('setChoice', two, { name: 'Den' })]);
  }, picture);
  assert.match(answers[0], /no room for another picture/);
  assert.equal(answers[1], null);
});

test('pressing quickly while moving an input never moves it back', { skip }, async (t) => {
  const { page, names } = await open(t, 'many', { change: (g) => {
    const real = g.catalogue;
    g.catalogue = (cb) => real((...answer) => setTimeout(() => cb(...answer), 150));
  } });
  const [moved] = await names();
  await page.evaluate(() => window.Launcher.api.showOptions(window.Launcher.tv.state.inputs[0]));
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
  const places = [];
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(60);
    places.push((await names()).indexOf(moved));
  }
  assert.deepEqual(places, [...places].sort((a, b) => a - b));
  assert.ok(places.at(-1) > 1, String(places));
});

test('says so when the dashboard keeps an input hidden', { skip }, async (t) => {
  const { page } = await open(t, 'simple', { change: (g) => {
    const real = g.catalogue;
    g.catalogue = (cb) => real((err, c) => { c?.inputs.forEach((i) => { i.hidden = true; }); cb(err, c); });
  } });
  await page.evaluate(() => window.Launcher.api.showOptions(window.Launcher.tv.state.hiddenInputs[0]));
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
  await toast(page, 'stays hidden, because');
});

test('two choices refused together both come back', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  const before = await names();
  const clock = await page.evaluate(async () => {
    const { tv } = window.Launcher, real = window.Glasshouse.storage.set;
    const answers = [false, false, false, true, true];
    window.Glasshouse.storage.set = (key, value, cb) => {
      if (answers.shift()) real(key, value, cb); else setTimeout(() => cb(new Error('No answer')), 100);
    };
    const ask = (call, ...args) => new Promise((done) => tv[call](...args, done));
    const [one, two] = tv.state.inputs;
    await Promise.all([ask('setChoice', one, { name: 'Den' }), ask('setChoice', two, { name: 'Attic' }),
      ask('setSetting', 'clock24', false), ask('setSetting', 'clock24', true), ask('setSetting', 'clock24', false)]);
    return [tv.state.settings.clock24, window.FakeTV.saved().store.clock24];
  });
  assert.deepEqual(await names(), before);
  assert.deepEqual(clock, [false, false]);
});

test('a dashboard change in the middle of a save loses nothing', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  await page.evaluate(() => new Promise((done) => {
    const { tv } = window.Launcher;
    tv.setChoice(tv.state.inputs[0], { name: 'Den' }, () => setTimeout(done, 300));
    window.FakeTV.dashboard('clock24', false);
  }));
  assert.equal((await names())[0], 'Den');
  assert.equal(await page.evaluate(() => window.Launcher.tv.state.settings.clock24), false);
});

for (const layout of ['four-doors', 'side-menu']) {
  test(`${layout}: focus stays on the same item when Live TV appears`, { skip }, async (t) => {
    const { page } = await open(t, 'simple', { layout });
    await page.evaluate(() => window.FakeTV.set({ channels: [] }));
    await page.waitForFunction(() => !window.Launcher.tv.state.liveTv);
    for (let i = 0; i < 5; i++) await page.keyboard.press(layout === 'side-menu' ? 'ArrowLeft' : 'ArrowRight');
    const top = () => page.evaluate(() => [...document.querySelectorAll('.item')].findIndex((e) => e.classList.contains('focus')));
    const before = await top();
    await page.evaluate(() => window.FakeTV.set({ channels: [{ id: '1', number: '1', title: 'One' }] }));
    await page.waitForFunction(() => window.Launcher.tv.state.liveTv);
    assert.equal(await top(), before + 1);
  });
}

test('All apps: focus stays on LG Home when Live TV appears', { skip }, async (t) => {
  const { page } = await open(t, 'simple');
  await page.evaluate(() => window.FakeTV.set({ channels: [] }));
  await page.waitForFunction(() => !window.Launcher.tv.state.liveTv);
  await page.evaluate(() => window.Launcher.api.showApps());
  for (let i = 0; i < 8; i++) await page.keyboard.press('ArrowDown');
  const focus = () => page.evaluate(() => document.querySelector('.panel .focus').textContent);
  assert.equal(await focus(), 'LG Home');
  await page.evaluate(() => window.FakeTV.set({ channels: [{ id: '1', number: '1', title: 'One' }] }));
  await page.waitForFunction(() => window.Launcher.tv.state.liveTv);
  assert.equal(await focus(), 'LG Home');
  // A seventh button starts a row of its own.
  await page.evaluate(() => {
    const more = { id: 'dms:nas', title: 'My NAS', port: 0 };
    window.Glasshouse.catalogue((err, c) => window.FakeTV.set({ inputs: [...c.inputs, more], channels: [] }));
  });
  await page.waitForFunction(() => !window.Launcher.tv.state.liveTv && window.Launcher.tv.state.extras.length === 4);
  await page.keyboard.press('ArrowRight');
  assert.equal(await focus(), 'Settings');
  await page.evaluate(() => window.FakeTV.set({ channels: [{ id: '1', number: '1', title: 'One' }] }));
  await page.waitForFunction(() => window.Launcher.tv.state.liveTv);
  assert.equal(await focus(), 'Settings');
});

test('pictures of inputs that are gone can be removed', { skip }, async (t) => {
  const context = await browser.newContext();
  t.after(() => context.close());
  const page = await context.newPage();
  const picture = { src: 'data:image/webp;base64,AA', w: 4, h: 3 };
  // One the TV no longer lists, and one from a device without a name on a port that is empty now.
  const store = { 'picture:hdmi1|old box': picture, 'picture:hdmi3|hdmi 3': picture };
  await page.addInitScript((value) => localStorage.setItem('stand-in:simple', value), JSON.stringify({ store, hidden: { app: [], input: [] }, order: { app: [], input: [] } }));
  await page.goto(`${site.url}?tv=simple#pictures`);
  await page.click('[aria-label="Remove your picture for old box"]');
  await page.click('[aria-label="Remove your picture for hdmi 3"]');
  await page.waitForFunction(() => !Object.keys(window.FakeTV.saved().store).some((k) => /^picture:/.test(k)));
});

test('answers out of order leave what is saved on screen', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  await page.evaluate(() => {
    const { tv } = window.Launcher, real = window.Glasshouse.storage.set, one = tv.state.inputs[0];
    window.Glasshouse.storage.set = (key, value, cb) => setTimeout(() => real(key, value, cb), 200);
    const first = new Promise((done) => tv.setChoice(one, { name: 'Den' }, done));
    window.Glasshouse.storage.set = (key, value, cb) => setTimeout(() => cb(new Error('No answer')), 20);
    return Promise.all([first, new Promise((done) => tv.setChoice(one, { name: 'Attic' }, done))]);
  });
  assert.equal((await names())[0], 'Den');
});

test('a quiet device is still known after a restart', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  const before = (await names())[0];
  await page.waitForFunction(() => window.FakeTV.saved().store.ports?.[1]);
  await page.addInitScript(() => {
    let kit;
    Object.defineProperty(window, 'FakeTV', { get: () => kit, set: (v) => { kit = v; v.plug(1); } });
  });
  await page.reload();
  await page.waitForFunction(() => window.Launcher.tv.state.ready);
  assert.equal((await names())[0], before);
});

test('holding OK to save a name does not press what is behind', { skip }, async (t) => {
  const { page, names } = await open(t, 'simple');
  await page.evaluate(() => window.Launcher.api.showOptions(window.Launcher.tv.state.inputs[0]));
  for (const k of ['ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
  await page.keyboard.type('Den');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter'); // a repeat, as from a held key
  await page.waitForTimeout(700);
  await page.keyboard.up('Enter');
  assert.equal((await names())[0], 'Den');
  assert.equal(await page.locator('.panel').count(), 0);
  assert.deepEqual(await page.evaluate(() => window.FakeTV.opened), []);
});

test('an app without an icon shows a whole first letter', { skip }, async (t) => {
  const { page } = await open(t, 'simple');
  const letter = (title) => page.evaluate((x) => window.Launcher.ui.appIcon({ title: x }, 50).textContent, title);
  assert.deepEqual([await letter('\u{1F3AE} Games'), await letter('plex'), await letter('')], ['\u{1F3AE}', 'P', '?']);
});

test('a message with a long unbroken name stays on its card', { skip }, async (t) => {
  const { page } = await open(t, 'simple');
  await page.evaluate(() => window.Launcher.api.say(`Switching to ${'W'.repeat(90)}`));
  assert.ok(await page.evaluate(() => { const e = document.querySelector('.toast'); return e.scrollWidth <= e.clientWidth; }));
});

test('a layout that will not load is replaced once', { skip }, async (t) => {
  let asked = 0;
  const { page } = await open(t, 'simple', { store: { layout: 'shelf' }, missing: (url) => url.pathname.endsWith('/shelf/layout.js') && !!++asked });
  await page.waitForSelector('#stage.layout-side-menu');
  await page.evaluate(() => new Promise((done) => window.Launcher.tv.refresh(done)));
  await page.waitForTimeout(200);
  assert.equal(asked, 1);
  assert.equal(await page.evaluate(() => window.Launcher.layoutInUse()), 'side-menu');
});

test('a layout chosen again on the dashboard is tried again', { skip }, async (t) => {
  let failures = 1;
  const { page } = await open(t, 'simple', { store: { layout: 'shelf' }, missing: (url) => url.pathname.endsWith('/shelf/layout.js') && failures-- > 0 });
  await page.waitForSelector('#stage.layout-side-menu');
  for (const id of ['four-doors', 'shelf']) {
    await page.evaluate((x) => window.FakeTV.dashboard('layout', x), id);
    await page.waitForSelector(`#stage.layout-${id}`);
  }
});

test('another layout stands in when even the default will not load', { skip }, async (t) => {
  let asked = 0;
  const { page } = await open(t, 'simple', { missing: (url) => url.pathname.endsWith('/side-menu/layout.js') && !!++asked });
  await page.waitForSelector('#stage.layout-shelf');
  await page.evaluate(() => new Promise((done) => window.Launcher.tv.refresh(done)));
  assert.equal(asked, 1);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.FakeTV.opened.length === 1);
});

test('Settings says a layout is in use only when it is', { skip }, async (t) => {
  const { page } = await open(t, 'simple', { missing: '**/shelf/layout.js' });
  await page.waitForSelector('#stage.layout-side-menu');
  const choose = (id) => page.evaluate((x) => new Promise((done) => window.Launcher.chooseLayout(x, done)), id);
  await choose('shelf');
  await page.waitForTimeout(200);
  await toast(page, 'could not be loaded');
  await choose('four-doors');
  await toast(page, 'Four doors is in use');
  assert.equal(await page.locator('link[href*="layouts/"]').count(), 1);
});

test('a layout that could not be saved is not said to be loading', { skip }, async (t) => {
  const { page } = await open(t, 'simple');
  await page.route('**/shelf/layout.js', async (route) => { await new Promise((f) => setTimeout(f, 900)); route.continue(); });
  await page.evaluate(() => { window.Glasshouse.storage.set = (key, value, cb) => setTimeout(() => cb(new Error('No answer')), 100); window.Launcher.chooseLayout('shelf'); });
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.toast.on').count(), 0);
});

test('a failed choice keeps the layout on screen', { skip }, async (t) => {
  const { page } = await open(t, 'simple', { store: { layout: 'four-doors' }, missing: '**/side-menu/layout.js' });
  await page.waitForSelector('#stage.layout-four-doors');
  await page.evaluate(() => new Promise((done) => window.Launcher.chooseLayout('side-menu', done)));
  await toast(page, 'could not be loaded');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#stage.layout-four-doors').count(), 1);
});

test('comes back by itself after every layout failed', { skip }, async (t) => {
  let down = true;
  const { page } = await open(t, 'simple', { missing: (url) => down && /\/layouts\/.*\/layout\./.test(url.pathname) });
  await toast(page, 'No layout could be loaded');
  down = false;
  await page.evaluate(() => { window.FakeTV.cover(true); window.FakeTV.home(); });
  await page.waitForSelector('#stage.layout-side-menu');
  assert.equal(await page.locator('.toast.on').count(), 0);
});

test('a layout chosen, left and chosen again while it loads slowly still works', { skip }, async (t) => {
  const { page, errors } = await open(t, 'simple');
  await page.route('**/shelf/layout.js', async (route) => { await new Promise((f) => setTimeout(f, 400)); route.continue(); });
  for (const id of ['shelf', 'side-menu', 'shelf']) {
    await page.evaluate((x) => { window.Launcher.chooseLayout(x); }, id);
    await page.waitForTimeout(60);
  }
  await page.waitForSelector('#stage.layout-shelf');
  await page.waitForTimeout(600);
  assert.equal(await page.locator('link[href*="shelf/layout.css"]').count(), 1);
  await page.evaluate(() => { window.Launcher.chooseLayout('side-menu'); });
  await page.waitForSelector('#stage.layout-side-menu');
  assert.deepEqual(errors, []);
});
