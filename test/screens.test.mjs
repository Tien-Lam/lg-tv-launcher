// The shared screens, used with the keys a remote has. Needs Playwright; skipped without it.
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

async function open(query) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(site.url + query);
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *'));
  const settle = () => page.waitForTimeout(200);
  const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); await settle(); };
  const hold = async () => { await page.keyboard.down('Enter'); await page.waitForTimeout(700); await page.keyboard.up('Enter'); await settle(); };
  const focus = () => page.evaluate(() => { const all = document.querySelectorAll('.focus'); return all.length ? all[all.length - 1].textContent : null; });
  const inputs = () => page.evaluate(() => window.Launcher.tv.state.inputs.map((i) => i.name));
  const panels = () => page.evaluate(() => document.querySelectorAll('.panel').length);
  const reload = async () => { await page.reload(); await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout *')); await settle(); };
  const close = async () => { assert.deepEqual(errors, []); await context.close(); };
  return { page, press, hold, focus, inputs, panels, reload, close, settle };
}

test('OK on an unknown input asks once what it is, and the choice survives a restart', { skip }, async () => {
  const t = await open('?tv=unknown');
  await t.press('Enter');
  assert.equal(await t.panels(), 1);
  const chosen = await t.page.evaluate(() => document.querySelector('.device.focus .name').textContent);
  await t.press('Enter');
  assert.equal(await t.panels(), 0);
  // Which edition it is helps to choose, and is left out of the name.
  assert.equal(chosen, 'PlayStation 5 Slim (disc)');
  assert.equal((await t.inputs())[0], 'PlayStation 5 Slim');
  await t.reload();
  assert.equal((await t.inputs())[0], 'PlayStation 5 Slim');
  await t.press('Enter');
  assert.deepEqual(await t.page.evaluate(() => window.FakeTV.opened), [{ kind: 'input', id: 'hdmi1' }]);
  await t.close();
});

test('an unknown input can be used without choosing', { skip }, async () => {
  const t = await open('?tv=unknown');
  await t.press('Enter', 'ArrowLeft', 'ArrowDown', 'ArrowDown');
  assert.equal(await t.focus(), 'Just switch to it');
  await t.press('Enter', 'Enter');
  assert.equal(await t.page.evaluate(() => window.Launcher.tv.state.inputs[0].label), 'HDMI 1');
  await t.press('Enter');
  assert.equal(await t.page.evaluate(() => window.FakeTV.opened.length), 2);
  await t.close();
});

test('rename, and go back to its own name', { skip }, async () => {
  const t = await open('?tv=simple');
  const before = (await t.inputs())[0];
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'Enter');
  await t.page.keyboard.type('Den box');
  await t.press('Enter');
  assert.equal((await t.inputs())[0], 'Den box');
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown', 'ArrowDown', 'Enter');
  assert.equal((await t.inputs())[0], before);
  await t.close();
});

test('move, hide, and show again from Settings', { skip }, async () => {
  const t = await open('?tv=simple');
  const [first, second] = await t.inputs();
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowRight');
  await t.press('Enter');
  assert.deepEqual((await t.inputs()).slice(0, 2), [second, first]);
  assert.match(await t.focus(), new RegExp(first));
  await t.hold();
  await t.press(...Array(4).fill('ArrowDown'), 'Enter');
  assert.ok(!(await t.inputs()).includes(first));
  await t.page.evaluate(() => window.Launcher.api.showSettings());
  await t.press('ArrowDown', 'ArrowRight', ...Array(9).fill('ArrowDown'));
  assert.match(await t.focus(), /Hidden/);
  await t.press('Enter', ...Array(9).fill('ArrowDown'), 'Enter');
  assert.ok((await t.inputs()).includes(first));
  await t.close();
});

test('moves pressed before Glasshouse has been read again all count', { skip }, async () => {
  const t = await open('?tv=mixed');
  const first = (await t.inputs())[0];
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  // Glasshouse is slower than the presses, and an answer from before them comes in between.
  await t.page.evaluate(() => {
    for (const call of ['setOrder', 'catalogue']) {
      const real = window.Glasshouse[call];
      window.Glasshouse[call] = (...args) => { const cb = args.pop(); real(...args, (...answer) => setTimeout(() => cb(...answer), 250)); };
    }
    window.Launcher.tv.refresh();
  });
  for (const place of [1, 2, 3]) {
    await t.page.keyboard.press('ArrowRight');
    assert.equal((await t.inputs()).indexOf(first), place);
  }
  for (let i = 0; i < 10; i++) {
    await t.page.waitForTimeout(100);
    assert.equal((await t.inputs()).indexOf(first), 3);
  }
  await t.reload();
  assert.equal((await t.inputs())[3], first);
  await t.close();
});

test('a device that appears during a move does not jump to the front', { skip }, async () => {
  const t = await open('?tv=simple');
  const [first, second] = await t.inputs();
  const names = await t.page.evaluate(() => new Promise((done) => {
    const { tv } = window.Launcher, { setOrder } = window.Glasshouse;
    window.Glasshouse.setOrder = (kind, ids, cb) => setTimeout(() => setOrder(kind, ids, cb), 300);
    tv.move(tv.state.inputs[0], 1, () => done(tv.state.inputs.map((i) => i.name)));
    window.FakeTV.plug(3, 'Xbox');
  }));
  assert.deepEqual(names.slice(0, 2), [second, first]);
  assert.equal(names.length, 4);
  assert.ok(names.includes('Xbox'));
  await t.close();
});

test('Settings says which layout is in use as soon as it changes', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => window.Launcher.api.showSettings());
  await t.press('ArrowRight', 'Enter');
  await t.page.waitForFunction(() => window.Launcher.layoutInUse() === 'shelf');
  await t.settle();
  assert.equal(await t.focus(), 'The shelf, in use');
  await t.close();
});

test('a layout chosen while an app is open is told it is covered', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => {
    window.told = [];
    window.Launcher.addLayout('shelf', () => ({ update() {}, key() {}, covered(now) { window.told.push(now); } }));
    window.FakeTV.cover(true);
    window.FakeTV.dashboard('layout', 'shelf');
  });
  await t.page.waitForFunction(() => window.Launcher.layoutInUse() === 'shelf');
  assert.deepEqual(await t.page.evaluate(() => window.told), [true]);
  await t.close();
});

test('Back leaves each screen, and Home leaves them all', { skip }, async () => {
  const t = await open('?tv=mixed');
  for (const show of ['showApps', 'showSettings']) {
    await t.page.evaluate((s) => window.Launcher.api[s](), show);
    await t.press('ArrowDown', 'ArrowRight', 'ArrowDown', 'Escape', 'Escape');
    assert.equal(await t.panels(), 0, show);
  }
  await t.page.evaluate(() => { window.Launcher.api.showApps(); window.Launcher.api.showSettings(); window.FakeTV.home(); });
  assert.equal(await t.panels(), 0);
  await t.close();
});

test('apps open from All apps, and hiding one is shared with Glasshouse', { skip }, async () => {
  const t = await open('?tv=mixed');
  await t.page.evaluate(() => window.Launcher.api.showApps());
  await t.press('ArrowRight', 'Enter');
  assert.deepEqual(await t.page.evaluate(() => window.FakeTV.opened), [{ kind: 'app', id: 'youtube.leanback.v4' }]);
  await t.press('Escape');
  await t.page.evaluate(() => window.Launcher.api.showSettings());
  await t.press('ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter');
  const hidden = () => t.page.evaluate(() => window.FakeTV.saved().hidden.app);
  assert.ok((await hidden()).includes('netflix'));
  // It keeps its place and the focus, so OK again brings it back.
  assert.equal(await t.focus(), 'NetflixHidden');
  await t.press('Enter');
  assert.deepEqual(await hidden(), ['com.webos.app.lgchannels']);
  await t.close();
});

test('an own picture is made small, saved and can be removed', { skip }, async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
  const page = await context.newPage();
  await page.goto(site.url + '?tv=simple#pictures');
  await page.waitForSelector('.picture-item');
  // A large, noisy picture: the hardest to make small.
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
    const g = c.getContext('2d'), d = g.createImageData(1600, 1200);
    for (let i = 0; i < d.data.length; i++) d.data[i] = i % 4 === 3 ? 255 : (i * 7919) % 251;
    g.putImageData(d, 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.picture-item button')]);
  await chooser.setFiles({ name: 'box.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await page.waitForFunction(() => /^Saved/.test(document.querySelector('.pictures .result').textContent));
  const saved = await page.evaluate(() => Object.entries(window.FakeTV.saved().store).filter(([k]) => k.startsWith('picture:')).map(([, v]) => v.src.length));
  assert.equal(saved.length, 1);
  assert.ok(saved[0] <= 30000, `${saved[0]} characters`);
  await page.click('text=Remove');
  await page.waitForFunction(() => /^Removed/.test(document.querySelector('.pictures .result').textContent));
  await context.close();
});

test('a mouse or Magic Remote works too', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.click('.tile:nth-child(2)');
  await t.settle();
  assert.deepEqual((await t.page.evaluate(() => window.FakeTV.opened)).map((o) => o.id), ['hdmi2:playstation-5']);
  await t.page.hover('.tile:nth-child(1)');
  await t.page.mouse.down();
  await t.page.waitForTimeout(700);
  await t.page.mouse.up();
  assert.equal(await t.panels(), 1);
  await t.close();
});

test('moving says the place, also where the layout does not show it', { skip }, async () => {
  const t = await open('?tv=simple&layout=right-now');
  const place = () => t.page.evaluate(() => document.querySelector('.options .body').textContent);
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter');
  assert.match(await place(), /Place 1 of 4/);
  await t.press('ArrowRight');
  assert.match(await place(), /Place 2 of 4/);
  await t.close();
});

test('the wheel goes down the shared screens, whichever way it turns the layouts', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => window.Launcher.api.showSettings());
  await t.page.mouse.move(1270, 710);
  await t.page.mouse.wheel(0, 100);
  await t.settle();
  assert.equal(await t.focus(), 'Inputs');
  await t.close();
});

test('showing an empty port does not promise what Glasshouse may refuse', { skip }, async () => {
  const t = await open('?tv=simple');
  // As with "Hide inputs with nothing connected" on, on the dashboard.
  await t.page.evaluate(() => {
    const real = window.Glasshouse.catalogue;
    window.Glasshouse.catalogue = (cb) => real((err, c) => { c.inputs.forEach((i) => { i.hidden = i.hidden || i.unused; }); cb(err, c); });
    window.Launcher.tv.refresh();
  });
  await t.settle();
  await t.page.evaluate(() => window.Launcher.api.showOptions(window.Launcher.tv.state.hiddenInputs[0]));
  await t.press('ArrowDown', 'Enter');
  assert.match(await t.page.evaluate(() => document.querySelector('.toast.on').textContent), /stays hidden, because the Glasshouse dashboard hides it/);
  await t.close();
});

test('an input whose device goes quiet can be opened, renamed and given its own picture back', { skip }, async () => {
  const t = await open('?tv=simple');
  const state = () => t.page.evaluate(() => { const s = window.Launcher.tv.state; return [s.inputs.findIndex((i) => i.key === s.last), s.inputs[1].name, window.Launcher.tv.hasPicture(s.inputs[1])]; });
  await t.page.evaluate(() => window.Launcher.tv.setPicture(window.Launcher.tv.state.inputs[1], { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', w: 1, h: 1 }));
  await t.page.evaluate(() => window.FakeTV.plug(2, null));
  await t.settle();
  await t.press('ArrowRight', 'Enter');
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'Enter');
  await t.page.keyboard.type('Den');
  await t.press('Enter');
  assert.deepEqual(await state(), [1, 'Den', true]);
  await t.page.evaluate(() => window.FakeTV.plug(2, 'PlayStation 5'));
  await t.settle();
  assert.deepEqual(await state(), [1, 'Den', true]);
  await t.close();
});

test('choosing another device for a quiet port leaves the old one as it was', { skip }, async () => {
  const t = await open('?tv=simple');
  const state = () => t.page.evaluate(() => { const i = window.Launcher.tv.state.inputs[1]; return [i.name, window.Launcher.tv.hasPicture(i)]; });
  await t.page.evaluate(() => window.Launcher.tv.setPicture(window.Launcher.tv.state.inputs[1], { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', w: 1, h: 1 }));
  await t.page.evaluate(() => window.FakeTV.plug(2, null));
  await t.settle();
  await t.press('ArrowRight', 'Enter');
  await t.page.evaluate(() => window.Launcher.api.chooseDevice(window.Launcher.tv.state.inputs[1]));
  await t.press('ArrowRight', 'ArrowRight');
  const chosen = await t.page.evaluate(() => document.querySelector('.device.focus .name').textContent);
  await t.press('Enter');
  assert.deepEqual(await state(), [chosen.replace(/ \(.*/, ''), false]);
  assert.ok(await t.page.evaluate(() => { const s = window.Launcher.tv.state; return s.last === s.inputs[1].key; }));
  await t.page.evaluate(() => window.FakeTV.plug(2, 'PlayStation 5'));
  await t.settle();
  assert.deepEqual(await state(), ['PlayStation 5', true]);
  await t.close();
});

test('a screen left on is darkened until the remote is used', { skip }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.clock.install();
  // The shelf stacks its focused name over the others, which must not lift it over the darkening.
  await page.goto(site.url + '?tv=simple&layout=shelf');
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.tag.focus'));
  const dimmed = () => page.evaluate(() => document.querySelector('.dim').classList.contains('on'));
  await page.clock.runFor(4 * 60000);
  await page.keyboard.press('ArrowRight');
  await page.clock.runFor(4 * 60000);
  assert.equal(await dimmed(), false);
  await page.clock.runFor(3 * 60000);
  assert.equal(await dimmed(), true);
  assert.equal(await page.evaluate(() => {
    document.querySelector('.dim').style.pointerEvents = 'auto';
    const r = document.querySelector('.tag.focus').getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).className;
  }), 'dim on');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await dimmed(), false);
  // Behind an app nothing is darkened, and coming back starts the wait again.
  await page.evaluate(() => window.FakeTV.cover(true));
  await page.clock.runFor(12 * 60000);
  assert.equal(await dimmed(), false);
  await page.evaluate(() => window.FakeTV.cover(false));
  await page.clock.runFor(4 * 60000);
  assert.equal(await dimmed(), false);
  await page.clock.runFor(2 * 60000);
  assert.equal(await dimmed(), true);
  await context.close();
});

test('the key that ends the screen saver only wakes the screen', { skip }, async () => {
  const t = await open('?tv=simple');
  const opened = () => t.page.evaluate(() => window.FakeTV.opened.length);
  const covered = () => t.page.evaluate(() => document.documentElement.classList.contains('covered'));
  // For four seconds after a press, or the pointer the browser reports as it starts, a heartbeat is not believed.
  await t.page.waitForTimeout(4200);
  await t.page.evaluate(() => window.FakeTV.saver(true));
  assert.equal(await covered(), true);
  await t.press('Enter');
  assert.deepEqual([await opened(), await covered()], [0, false]);
  await t.press('Enter');
  assert.equal(await opened(), 1);
  await t.close();
});

test('coming back said late changes nothing under someone already using it', { skip }, async () => {
  const t = await open('?tv=many&layout=right-now');
  await t.page.evaluate(() => { window.FakeTV.cover(true); window.FakeTV.home(); });
  await t.press('ArrowRight', 'ArrowRight');
  const before = await t.focus();
  await t.page.waitForTimeout(1200);
  assert.equal(await t.focus(), before);
  await t.close();
});

test('a page hidden behind an app counts as covered', { skip }, async () => {
  const t = await open('?tv=simple');
  const look = (hidden) => t.page.evaluate((h) => {
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    return document.documentElement.classList.contains('covered');
  }, hidden);
  assert.deepEqual([await look(true), await look(false)], [true, false]);
  await t.close();
});

test('a device that names itself while its screens are open gets what was chosen', { skip }, async () => {
  const t = await open('?tv=unknown');
  await t.press('Enter');
  await t.page.evaluate(() => window.FakeTV.plug(1, 'MIBOX-X9'));
  await t.settle();
  await t.press('Enter');
  assert.equal((await t.inputs())[0], 'PlayStation 5 Slim');
  await t.page.evaluate(() => window.Launcher.api.showOptions(window.Launcher.tv.state.inputs[2]));
  await t.press('ArrowDown', 'ArrowDown', 'Enter');
  await t.page.evaluate(() => window.FakeTV.plug(3, 'Something'));
  await t.settle();
  await t.page.keyboard.type('Den');
  await t.press('Enter');
  assert.equal((await t.inputs())[2], 'Den');
  // One that is unplugged takes its screens along.
  await t.page.evaluate(() => { window.Launcher.api.chooseDevice(window.Launcher.tv.state.inputs[1]); window.FakeTV.unplug(2); });
  await t.settle();
  assert.equal(await t.panels(), 0);
  assert.match(await t.page.evaluate(() => document.querySelector('.toast.on').textContent), /no longer there/);
  await t.close();
});

test('choosing a device keeps the owner\u2019s picture', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => new Promise((done) => window.Launcher.tv.setPicture(window.Launcher.tv.state.inputs[0], { src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', w: 1, h: 1 }, done)));
  await t.page.evaluate(() => window.Launcher.api.chooseDevice(window.Launcher.tv.state.inputs[0]));
  await t.press('ArrowRight', 'Enter');
  assert.match(await t.page.evaluate(() => document.querySelector('.toast.on').textContent), /with your own picture/);
  assert.equal(await t.page.evaluate(() => window.Launcher.tv.hasPicture(window.Launcher.tv.state.inputs[0])), true);
  await t.close();
});

test('holding an arrow keeps the focus in sight', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => window.Launcher.api.chooseDevice(window.Launcher.tv.state.inputs[0]));
  await t.press('ArrowLeft', ...Array(4).fill('ArrowDown'), 'ArrowRight');
  // The first time it scrolls, at the second press, it slides there. After that a held key would run ahead of it.
  const out = await t.page.evaluate(async () => {
    const list = document.querySelectorAll('.picker .grid-box')[1].getBoundingClientRect();
    let hidden = 0;
    for (let i = 0; i < 12; i++) {
      document.body.dispatchEvent(Object.assign(new Event('keydown', { bubbles: true, cancelable: true }), { keyCode: 40 }));
      await new Promise((f) => setTimeout(f, 60));
      const r = document.querySelector('.device.focus').getBoundingClientRect();
      if (i > 1 && (r.top < list.top - 1 || r.bottom > list.bottom + 1)) hidden++;
    }
    return hidden;
  });
  assert.equal(out, 0);
  await t.close();
});

test('a press on something drawn again meanwhile does not count as a long one', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.hover('.tile:nth-child(1)');
  await t.page.mouse.down();
  await t.page.evaluate(() => new Promise((done) => window.Launcher.tv.refresh(done)));
  await t.page.mouse.up();
  await t.page.waitForTimeout(700);
  assert.equal(await t.panels(), 0);
  await t.close();
});

test('the clock can be 12-hour, and stops behind an app', { skip }, async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.clock.install({ time: new Date(2026, 0, 5, 20, 40) });
  await page.goto(site.url + '?tv=simple');
  await page.waitForFunction(() => window.Launcher.tv.state.ready && document.querySelector('.layout .time'));
  const time = () => page.evaluate(() => document.querySelector('.layout .time').textContent);
  assert.equal(await time(), '20:40');
  await page.evaluate(() => window.Launcher.tv.setSetting('clock24', false));
  assert.equal(await time(), '8:40');
  await page.evaluate(() => window.FakeTV.cover(true));
  await page.clock.runFor(120000);
  assert.equal(await time(), '8:40');
  await page.evaluate(() => window.FakeTV.cover(false));
  assert.equal(await time(), '8:42');
  await context.close();
});

test('All apps has every app, Live TV, LG Home and what else Glasshouse lists', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => window.Launcher.api.showApps());
  const has = await t.page.evaluate(() => document.querySelector('.all-apps').textContent);
  for (const text of ['More apps', 'Web Browser', 'Kodi']) assert.ok(has.includes(text), text);
  for (const text of ['Live TV', 'LG Home', 'AirPlay']) {
    await t.page.evaluate((x) => [...document.querySelectorAll('.pill')].find((e) => e.textContent === x).click(), text);
    await t.settle();
  }
  assert.deepEqual(await t.page.evaluate(() => window.FakeTV.opened), [{ kind: 'input', id: 'tv' }, { kind: 'lg', id: null }, { kind: 'input', id: 'airplay' }]);
  await t.close();
});

test('Home ends the screen saver, and the next key counts', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.waitForTimeout(4200);
  await t.page.evaluate(() => { window.FakeTV.saver(true); window.FakeTV.home(); });
  assert.equal(await t.page.evaluate(() => document.documentElement.classList.contains('covered')), false);
  await t.press('Enter');
  assert.equal(await t.page.evaluate(() => window.FakeTV.opened.length), 1);
  await t.close();
});

test('a screen about a device that leaves a shared port closes, and never changes another', { skip }, async () => {
  const t = await open('?tv=simple');
  const set = (...titles) => t.page.evaluate((list) => window.FakeTV.set({ inputs: list.map((title) => ({ id: title, title, port: 2 })) }), titles);
  await set('Xbox', 'Apple TV');
  await t.settle();
  await t.page.evaluate(() => window.Launcher.api.chooseDevice(window.Launcher.tv.state.inputs[0]));
  await set('Apple TV');
  await t.settle();
  assert.equal(await t.panels(), 0);
  // The same for one without a name, whose port is only empty now.
  await t.page.evaluate(() => window.FakeTV.plug(4));
  await t.settle();
  await t.page.evaluate(() => { const { api, tv } = window.Launcher; api.showOptions(tv.state.inputs.find((i) => i.portNumber === 4)); window.FakeTV.unplug(4); });
  await t.settle();
  assert.equal(await t.panels(), 0);
  await t.close();
});

test('Rename opened by a long OK stays open while OK is held', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown');
  await t.page.keyboard.down('Enter');
  await t.page.waitForTimeout(700);
  await t.page.keyboard.down('Enter'); // a repeat
  await t.page.keyboard.up('Enter');
  assert.equal(await t.page.locator('.field').count(), 1);
  await t.close();
});

test('an app hidden and shown again before Glasshouse answers stays shown', { skip }, async () => {
  const t = await open('?tv=simple');
  await t.page.evaluate(() => {
    const real = window.Glasshouse.setHidden;
    window.Glasshouse.setHidden = (...args) => { const cb = args.pop(); real(...args, (err) => setTimeout(() => cb(err), 500)); };
    window.Launcher.api.showSettings();
  });
  await t.press('ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter');
  await t.page.waitForFunction(() => /^Hiding Netflix/.test(document.querySelector('.toast.on')?.textContent));
  await t.press('Enter');
  await t.page.waitForFunction(() => /^Netflix is shown again/.test(document.querySelector('.toast.on')?.textContent));
  assert.deepEqual(await t.page.evaluate(() => window.FakeTV.saved().hidden.app), ['com.webos.app.lgchannels']);
  await t.close();
});

test('a move that is refused goes back', { skip }, async () => {
  const t = await open('?tv=simple');
  const before = await t.inputs();
  await t.page.evaluate(() => { window.Glasshouse.setOrder = (kind, ids, cb) => setTimeout(() => cb(new Error('No answer')), 50); });
  await t.hold();
  await t.press('ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowRight');
  await t.page.waitForFunction(() => /could not be saved/.test(document.querySelector('.toast.on')?.textContent));
  assert.deepEqual(await t.inputs(), before);
  await t.close();
});

test('a choice of device can be forgotten', { skip }, async () => {
  const t = await open('?tv=unknown');
  await t.press('Enter', 'Enter');
  await t.hold();
  await t.press('ArrowDown', 'Enter', 'ArrowLeft', 'ArrowDown', 'ArrowDown');
  assert.equal(await t.focus(), 'Forget my choice');
  await t.press('Enter', 'Enter');
  assert.equal((await t.inputs())[0], 'New device');
  await t.close();
});

test('two of the same say where they are in Right now, and Four doors goes round', { skip }, async () => {
  const t = await open('?tv=unknown&layout=right-now');
  assert.deepEqual(await t.page.evaluate(() => [...document.querySelectorAll('.label')].slice(0, 3).map((e) => e.textContent)), ['HDMI 1', 'MIBOX-X9', 'HDMI 3']);
  await t.close();
  const d = await open('?tv=simple&layout=four-doors');
  await d.press('ArrowLeft', 'ArrowUp');
  assert.match(await d.focus(), /Settings/);
  await d.close();
});
