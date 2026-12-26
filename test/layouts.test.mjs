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
    // The first and last, with two devices on one port between them.
    await page.evaluate(() => window.FakeTV.set({ inputs: [[1, 'Apple TV'], [2, 'PlayStation 5'], [2, 'Xbox'], [3, 'Switch 2'], [4, 'Roku']]
      .map(([port, title]) => ({ id: `hdmi${port}:${title}`, title, port })) }));
    await page.waitForFunction(() => window.Launcher.tv.state.inputs.length === 5);
    await page.evaluate(() => { const { api, tv } = window.Launcher; api.showOptions(tv.state.inputs[0]); });
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(k);
    await settle(page);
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
