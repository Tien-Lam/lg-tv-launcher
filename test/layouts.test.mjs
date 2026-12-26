/*
 * Runs every layout that is ready in a browser, against each stand-in TV. A new
 * layout is covered as soon as it is marked ready. Needs Playwright; skipped without it.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import vm from 'node:vm';
import { serve } from '../dev/server.mjs';

const APP = join(import.meta.dirname, '..', 'app');
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* skipped below */ }
const skip = chromium ? false : 'Playwright is not installed';

const window = { Launcher: {} };
vm.runInNewContext(readFileSync(join(APP, 'layouts/index.js'), 'utf8'), { window });
const layouts = window.Launcher.LAYOUTS.filter((l) => l.ready).map((l) => l.id);

let site, browser;
before(async () => { if (!skip) { site = await serve({ port: 0 }); browser = await chromium.launch(); } });
after(async () => { await browser?.close(); site?.server.close(); });

async function open(query, viewport = { width: 1280, height: 720 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto(site.url + query);
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *'));
  return { page, errors, close: () => context.close() };
}
const opened = (page) => page.evaluate(() => window.FakeTV.opened);
const settle = (page) => page.waitForTimeout(150);

for (const id of layouts) {
  test(`${id}: survives every key on every stand-in TV`, { skip }, async () => {
    for (const tv of ['mixed', 'simple', 'unknown', 'many', 'one', 'empty', 'none']) {
      const { page, errors, close } = await open(`?layout=${id}&tv=${tv}`);
      for (const k of ['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'Escape', 'Enter']) await page.keyboard.press(k);
      await settle(page);
      assert.deepEqual(errors, [], tv);
      // One that fails is replaced by the default without an error on the page.
      assert.equal(await page.locator(`#stage.layout-${id}`).count(), 1, `${tv}: the layout failed`);
      await close();
    }
  });

  test(`${id}: OK opens the last input used, and it is remembered`, { skip }, async () => {
    const { page, errors, close } = await open(`?layout=${id}&tv=simple`);
    await page.evaluate(() => window.Launcher.api.open(window.Launcher.tv.state.inputs[1]));
    await settle(page);
    await page.reload();
    await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *'));
    await settle(page);
    await page.keyboard.press('Enter');
    await settle(page);
    assert.deepEqual((await opened(page)).map((o) => o.id), ['hdmi2:playstation-5']);
    assert.deepEqual(errors, []);
    await close();
  });

  test(`${id}: focus stays on an input when others come, go and move`, { skip }, async () => {
    const { page, errors, close } = await open(`?layout=${id}&tv=mixed`);
    // The last input opened is another one, so that going back to that one fails.
    await page.evaluate(() => window.Launcher.api.open(window.Launcher.tv.state.inputs[0]));
    await settle(page);
    await page.evaluate(() => {
      window.tried = [];
      window.Glasshouse.open = (kind, id, cb) => { window.tried.push(id); cb(new Error('Not now')); };
    });
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    await page.evaluate(() => window.Glasshouse.catalogue((err, { inputs }) => {
      window.FakeTV.set({ inputs: [{ id: 'usb:new', title: 'New drive', port: 0 }, ...inputs.reverse()] });
    }));
    await page.waitForFunction(() => window.Launcher.tv.state.inputs[0].name === 'New drive');
    await settle(page);
    await page.keyboard.press('Enter');
    const [before, after] = await page.evaluate(() => window.tried);
    assert.ok(before && before !== 'hdmi1:playstation-5', before);
    assert.equal(after, before);
    assert.deepEqual(errors, []);
    await close();
  });

  test(`${id}: follows changes, covering and Home`, { skip }, async () => {
    const { page, errors, close } = await open(`?layout=${id}&tv=simple`);
    await page.evaluate(() => { window.FakeTV.plug(3, 'Xbox'); });
    await page.waitForFunction(() => window.Launcher.tv.state.inputs.some((i) => /Xbox/.test(i.name)));
    await page.evaluate(() => { window.FakeTV.cover(true); window.FakeTV.unplug(1); window.FakeTV.home(); window.FakeTV.set({ inputs: [] }); });
    await settle(page);
    assert.deepEqual(errors, []);
    await close();
  });
}

// Opens Move for the input with this name, from the layout.
async function startMove(page, name) {
  await page.evaluate((n) => { const { api, tv } = window.Launcher; api.showOptions(tv.state.inputs.find((i) => i.name === n)); }, name);
  for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
  await settle(page);
}
const order = (page) => page.evaluate(() => window.Launcher.tv.state.inputs.map((i) => i.name));
// Two devices on one port, between others.
async function five(page) {
  await page.evaluate(() => window.FakeTV.set({ inputs: [[1, 'Apple TV'], [2, 'PlayStation 5'], [2, 'Xbox'], [3, 'Switch 2'], [4, 'Roku']]
    .map(([port, title]) => ({ id: `hdmi${port}:${title}`, title, port })) }));
  await page.waitForFunction(() => window.Launcher.tv.state.inputs.length === 5);
}

// Where each layout shows its inputs, from left to right and top to bottom.
const SHOWN = {
  shelf: () => [...document.querySelectorAll('.tag')].map((e) => [e.offsetTop * 10000 + e.offsetLeft, e.textContent]).sort((a, b) => a[0] - b[0]).map((x) => x[1]),
  'one-at-a-time': () => [...document.querySelectorAll('.pill')].map((e) => (e.classList.contains('on') ? 'on' : '')),
  'four-doors': () => [...document.querySelectorAll('.shut .port')].map((e) => e.textContent),
  'right-now': () => [...document.querySelectorAll('.label')].map((e) => e.textContent),
  'side-menu': () => [...document.querySelectorAll('.tile .name')].map((e) => e.textContent)
};
for (const id of layouts) {
  test(`${id}: every press shows while an input is moved`, { skip }, async () => {
    const { page, errors, close } = await open(`?layout=${id}&tv=simple`);
    await five(page);
    // Right now only suggests again, which also shows a new order, until a button is pressed.
    await page.keyboard.press('Escape');
    await startMove(page, 'Apple TV');
    let before = await page.evaluate(SHOWN[id]);
    for (const k of ['ArrowRight', 'ArrowRight']) {
      await page.keyboard.press(k);
      await settle(page);
      const now = await page.evaluate(SHOWN[id]);
      assert.notDeepEqual(now, before, k);
      before = now;
    }
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.options').count(), 0);
    assert.deepEqual(errors, []);
    await close();
  });
}

test('a name too long for its place loses the maker, or gets smaller type', { skip }, async () => {
  const inputs = [[1, 'DP-UB9000'], [2, 'Living room receiver under the television'], [3, 'SHIELD'], [4, 'Roku']].map(([port, title]) => ({ id: `hdmi${port}:x`, title, port }));
  const right = await open('?layout=right-now&tv=simple');
  await right.page.evaluate((list) => window.FakeTV.set({ inputs: list }), inputs);
  await right.page.waitForFunction(() => [...document.querySelectorAll('.label')].some((e) => e.textContent === 'DP-UB9000'));
  await right.close();
  const doors = await open('?layout=four-doors&tv=simple');
  await doors.page.evaluate((list) => window.FakeTV.set({ inputs: list }), inputs);
  await doors.page.waitForFunction(() => window.Launcher.tv.state.inputs[1].port === 'HDMI 2' && /Living/.test(window.Launcher.tv.state.inputs[1].name));
  await settle(doors.page);
  for (const k of ['ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowRight']) await doors.page.keyboard.press(k);
  await settle(doors.page);
  const [text, cut] = await doors.page.evaluate(() => { const e = document.querySelector('.words .name'); return [e.textContent, e.scrollHeight > e.clientHeight + 2]; });
  assert.equal(text, inputs[1].title);
  assert.equal(cut, false);
  await doors.close();
});

test('shelf: a press either shows or leaves the order alone, for devices of all sizes', { skip }, async () => {
  const { page, errors, close } = await open('?layout=shelf&tv=mixed');
  const names = await order(page);
  for (const name of names) {
    await startMove(page, name);
    for (const k of [...Array(names.length).fill('ArrowRight'), ...Array(names.length).fill('ArrowLeft')]) {
      const before = [await order(page), await page.evaluate(SHOWN.shelf)];
      await page.keyboard.press(k);
      await page.waitForTimeout(60);
      const after = [await order(page), await page.evaluate(SHOWN.shelf)];
      assert.equal(String(before[0]) === String(after[0]), String(before[1]) === String(after[1]), `${name} ${k}`);
    }
    await page.keyboard.press('Enter');
  }
  assert.deepEqual(errors, []);
  await close();
});

test('right-now: an app covering a move leaves the focus on the input being moved', { skip }, async () => {
  const { page, close } = await open('?layout=right-now&tv=simple');
  await five(page);
  const focused = () => page.evaluate(() => document.querySelector('.tile.focus .label').textContent);
  for (let i = 0; i < 5 && await focused() !== 'Xbox'; i++) await page.keyboard.press('ArrowRight');
  await startMove(page, 'Xbox');
  await page.evaluate(() => { window.FakeTV.cover(true); window.FakeTV.cover(false); });
  await settle(page);
  assert.equal(await focused(), 'Xbox');
  await close();
});

test('an input moved from Settings goes one place at a time, whatever the layout', { skip }, async () => {
  for (const id of ['shelf', 'four-doors']) {
    const { page, close } = await open(`?layout=${id}&tv=simple`);
    await five(page);
    await page.evaluate(() => window.Launcher.api.showSettings());
    await startMove(page, 'PlayStation 5');
    for (const at of [2, 3, 4]) {
      await page.keyboard.press('ArrowRight');
      await settle(page);
      assert.equal((await order(page)).indexOf('PlayStation 5'), at, id);
    }
    await close();
  }
});

test('side-menu: a long name is whole in focus and without its maker elsewhere', { skip }, async () => {
  const { page, close } = await open('?layout=side-menu&tv=simple');
  await page.evaluate(() => window.FakeTV.set({ inputs: ['DP-UB9000', 'Xbox', 'Roku', 'Switch 2', 'PlayStation 5'].map((title, i) => ({ id: `hdmi${i}:x`, title, port: i % 4 + 1 })) }));
  await page.waitForFunction(() => window.Launcher.tv.state.inputs.length === 5);
  await settle(page);
  const at = await page.evaluate(() => window.Launcher.tv.state.inputs.findIndex((i) => /UB9000/.test(i.name)));
  const [name, other] = [page.locator('.tile .name').nth(at), page.locator('.tile').nth(at ? 0 : 1)];
  await other.hover();
  assert.equal(await name.textContent(), 'DP-UB9000');
  await name.hover();
  assert.equal(await name.textContent(), 'Panasonic DP-UB9000');
  assert.equal(await name.locator('.word').count(), 2);
  await close();
});

test('a name of one wide word stays inside its place', { skip }, async () => {
  for (const [id, name] of [['shelf', '.title'], ['four-doors', '.words .name'], ['right-now', '.words .name'], ['one-at-a-time', '.name']]) {
    const { page, close } = await open(`?layout=${id}&tv=one`);
    await page.evaluate(() => window.FakeTV.set({ inputs: [{ id: 'hdmi1:x', title: 'WWWWWWWWWWWWWW', port: 1 }] }));
    await page.waitForFunction(() => /WWW/.test(window.Launcher.tv.state.inputs[0].name));
    await settle(page);
    assert.ok(await page.evaluate((q) => { const e = document.querySelector(q); return e.scrollWidth <= e.clientWidth + 1; }, name), id);
    await close();
  }
});

test('runs where document.fonts.ready is a function, as in the oldest TVs', { skip }, async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(() => {
    const real = document.fonts.ready;
    Object.defineProperty(document.fonts, 'ready', { value: () => { window.asked = true; return real; } });
  });
  for (const id of layouts) {
    await page.goto(`${site.url}?layout=${id}&tv=simple`);
    await page.waitForFunction(() => window.asked && document.querySelector('.layout *'));
    await settle(page);
    assert.equal(await page.locator(`#stage.layout-${id}`).count(), 1, id);
  }
  await context.close();
});

test('waits for Glasshouse to start', { skip }, async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(site.url + '?slow');
  await page.waitForFunction(() => /Waiting/.test(document.querySelector('.toast.on')?.textContent));
  await page.waitForFunction(() => window.Launcher.tv.state.ready, null, { timeout: 12000 });
  await context.close();
});

test('says when something will not open', { skip }, async () => {
  const { page, close } = await open('?tv=simple');
  await page.evaluate(() => { window.FakeTV.fail('The input is not available'); window.Launcher.api.open(window.Launcher.tv.state.inputs[0]); });
  await page.waitForFunction(() => /Couldn’t open Apple TV/.test(document.querySelector('.toast.on')?.textContent));
  await close();
});
