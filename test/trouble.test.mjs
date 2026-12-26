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
async function open(t, tv, { store, change } = {}) {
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
  await page.goto(`${site.url}?tv=${tv}`);
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *'), null, { timeout: 5000 });
  return { page, errors, names: () => page.evaluate(() => window.Launcher.tv.state.inputs.map((i) => i.name)) };
}
const toast = (page, text) => page.waitForFunction((re) => new RegExp(re).test(document.querySelector('.toast.on')?.textContent), text, { timeout: 3000 });

test('starts when the saved values are damaged', { skip }, async (t) => {
  const { errors, names } = await open(t, 'simple', { store: { history: { a: 1 }, inputs: { 'hdmi1|apple tv': { name: 7 } }, ports: 3, 'picture:hdmi1|apple tv': true } });
  assert.match((await names())[0], /^Apple TV/);
  assert.deepEqual(errors, []);
});

test('asks again when the catalogue makes no sense', { skip }, async (t) => {
  const { errors } = await open(t, 'simple', { change: (g) => {
    const real = g.catalogue, answers = [null, { apps: 'x' }];
    g.catalogue = (cb) => { if (answers.length) cb(null, answers.shift()); else real(cb); };
  } });
  assert.deepEqual(errors, []);
});

test('shows the inputs though the channels never come', { skip }, async (t) => {
  const { names } = await open(t, 'simple', { change: (g) => { g.channels = () => {}; } });
  assert.equal((await names()).length, 4);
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
    const real = g.channels;
    g.channels = (cb) => setTimeout(() => real(cb), 150);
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
  await toast(page, 'stays hidden');
});
