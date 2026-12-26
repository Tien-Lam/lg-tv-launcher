import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { build, render } from '../tools/devices/build.mjs';

const app = new URL('../app/', import.meta.url);

function load(photos) {
  const window = {};
  const context = vm.createContext({ window });
  for (const file of ['photos.js', 'data.js', 'devices.js']) {
    vm.runInContext(readFileSync(new URL(`devices/${file}`, app), 'utf8'), context);
    if (file === 'photos.js' && photos) window.LauncherDevicePhotos = photos;
  }
  // through JSON, so that objects from the other context compare as equal
  return Object.fromEntries(Object.entries(window.LauncherDevices)
    .map(([name, fn]) => [name, (...args) => JSON.parse(JSON.stringify(fn(...args)))]));
}

const library = load();
const match = (title) => library.match({ id: 'x', title, port: 1, tuner: false });

test('data.js is up to date with its sources', () => {
  assert.equal(readFileSync(new URL('devices/data.js', app), 'utf8'), render(build()));
});

const EXPECTED = [
  // [what the TV shows, id, confidence, name]
  ['PlayStation 5', 'playstation-5-slim-disc', 'family', 'PlayStation 5'],
  ['PlayStation®5', 'playstation-5-slim-disc', 'family', 'PlayStation 5'],
  ['PS5-123', 'playstation-5-slim-disc', 'family', 'PlayStation 5'],
  ['LivingRoomPS5', 'playstation-5-slim-disc', 'family', 'PlayStation 5'],
  ['PS5 Pro', 'playstation-5-pro', 'model', 'PlayStation 5 Pro'],
  ['PlayStation 4', 'playstation-4-slim', 'family', 'PlayStation 4'],
  ['PlayStation 4 (HDMI2)', 'playstation-4-slim', 'family', 'PlayStation 4'],
  ['STEREO 70s / PlayStation 5', 'playstation-5-slim-disc', 'family', 'PlayStation 5'],
  ['STEREO 70s', 'marantz-stereo-70s', 'model', 'Marantz Stereo 70s'],
  ['Xbox', 'xbox-series-x', 'brand', 'Xbox'],
  ['Xbox Series X', 'xbox-series-x', 'family', 'Xbox Series X'],
  ['XBOXONE', 'xbox-one-s', 'family', 'Xbox One'],
  ['Switch 2', 'nintendo-switch-2', 'model', 'Nintendo Switch 2'],
  ['NintendoSwitc', 'nintendo-switch-oled-model', 'family', 'Nintendo Switch'],
  ['HDMI Switch', 'hdmi-switch-generic', 'category', 'HDMI Switch'],
  ['Apple TV', 'apple-tv-4k-3rd-generation', 'family', 'Apple TV'],
  ['AppleTV', 'apple-tv-4k-3rd-generation', 'family', 'Apple TV'],
  ['Chromecast', 'chromecast-with-google-tv-4k', 'family', 'Chromecast'],
  ['Chromecast Ult', 'chromecast-ultra', 'model', 'Chromecast Ultra'],
  ['Google TV Stre', 'google-tv-streamer-4k', 'model', 'Google TV Streamer (4K)'],
  ['SHIELD Android', 'shield-tv-pro-p2897', 'family', 'NVIDIA SHIELD TV'],
  ['AFTGAZL', 'fire-tv-cube-3rd-generation', 'model', 'Fire TV Cube (3rd generation)'],
  ['AFTSSS', 'fire-tv-stick-3rd-generation', 'model', 'Fire TV Stick (3rd generation)'],
  ['Fire TV', 'fire-tv-stick-4k-plus-2nd-generation-4k-renamed', 'family', 'Fire TV'],
  ['AVR-X1700H', 'denon-avr-x1700h', 'model', 'Denon AVR-X1700H'],
  ['Denon AVR-X2700H', 'denon-avr-x1800h', 'family', 'Denon AVR-X2700H'],
  ['RX-V6A', 'yamaha-rx-v6a', 'model', 'Yamaha RX-V6A'],
  ['HT-A7000', 'sony-ht-a7000', 'model', 'Sony HT-A7000'],
  ['BD', 'sony-ubp-x700', 'category', 'BD'],
  ['Blu-ray player', 'sony-ubp-x700', 'category', 'Blu-ray player'],
  ['Canal+', 'canal-plus-decoder', 'brand', 'Canal+'],
  ['Décodeur', 'free-to-air-dvb-t2-or-satellite-receiver-generic', 'category', 'Décodeur'],
  ['Gaming PC', 'windows-pc', 'category', 'Gaming PC'],
  ['Living Room PC', 'windows-pc', 'category', 'Living Room PC'],
  ['Raspberry Pi 4', 'raspberry-pi-4', 'model', 'Raspberry Pi 4'],
  ['Apple TV (2nd generation)', 'apple-tv-2nd-generation', 'model', 'Apple TV (2nd generation)'],
  ['Sky Q', 'sky-q-box', 'family', 'Sky Q'],
];

for (const [title, id, confidence, name] of EXPECTED) {
  test(`recognises "${title}"`, () => assert.deepEqual(match(title), { id, confidence, name }));
}

test('leaves alone what says nothing about the device', () => {
  for (const title of ['HDMI 2', 'HDMI2', 'HDMI-3', '', undefined, 'TV', 'Living Room', 'Bedroom', 'Free time',
    'Skyline', 'Upcoming', 'ゲーム', 'Device 1', '12345', 'CECTester', 'constructor']) {
    assert.equal(match(title), null, String(title));
  }
  assert.equal(library.match({ title: 'Apple TV', tuner: true }), null);
  assert.equal(library.match(null), null);
});

test('every device recognises its own full name', () => {
  const wrong = [];
  for (const { id: category } of library.categories()) {
    for (const device of library.list(category)) {
      if (/\b(and|or|other)\b|\(generic\)/i.test(device.name)) continue;
      const found = match(device.name);
      const offered = library.suggest(device.name).some((d) => d.id === device.id);
      if (!found || !offered) wrong.push(`${device.name} -> ${found && found.id}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('every device is complete and its files exist', () => {
  const ids = [];
  for (const { id: category, name } of library.categories()) {
    assert.ok(name);
    const devices = library.list(category);
    assert.ok(devices.length, category);
    for (const d of devices) {
      ids.push(d.id);
      assert.equal(d.category, category);
      assert.match(d.accent, /^#[0-9a-f]{6}$/);
      assert.ok(d.logo === null || (d.logo.path && d.logo.viewBox.length === 4), d.id);
      assert.ok(d.picture.w > 0 && d.picture.h > 0, d.id);
      assert.notEqual(d.picture.kind, 'photo', d.id);
      assert.ok(existsSync(new URL(d.picture.src, app)), d.picture.src);
      assert.ok(d.size === null || (d.size.w > 0 && d.size.h > 0), d.id);
      assert.deepEqual(library.get(d.id), d);
    }
  }
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, JSON.parse(readFileSync(new URL('../tools/devices/devices.json', import.meta.url))).length);
  for (const blank of [library.generic({ port: 2 }), library.emptyPort({ port: 2 })]) {
    assert.equal(blank.id, null);
    assert.equal(blank.name, 'HDMI 2');
    assert.ok(existsSync(new URL(blank.picture.src, app)));
  }
});

test('get() answers null for an unknown id', () => {
  for (const id of ['nope', '', undefined, null, 'constructor']) assert.equal(library.get(id), null);
});

test('a photo is used where the package has one, and the drawing everywhere else', () => {
  const withPhotos = load({ 'steam-machine': [800, 600] });
  assert.deepEqual(withPhotos.get('steam-machine').picture,
    { src: 'devices/photos/steam-machine.webp', w: 800, h: 600, kind: 'photo' });
  assert.notEqual(withPhotos.get('xbox-series-x').picture.kind, 'photo');
});

test('suggest() always has up to six different devices, the match first', () => {
  for (const title of ['PlayStation 5', 'HDMI 2', '', 'Samsung', 'qwerty', 'Soundbar']) {
    const ids = library.suggest(title).map((d) => d.id);
    assert.equal(ids.length, 6, title);
    assert.equal(new Set(ids).size, 6, title);
  }
  assert.equal(library.suggest('PlayStation 5')[0].id, 'playstation-5-slim-disc');
  assert.ok(library.suggest('PlayStation 5').some((d) => d.id === 'playstation-5-pro'));
});

test('search() finds by brand and part of a name', () => {
  assert.ok(library.search('sony x700').some((d) => d.id === 'sony-ubp-x700'));
  assert.deepEqual(library.search('  '), []);
  assert.deepEqual(library.search('zzzz'), []);
});

test('no photo is committed', () => {
  assert.match(readFileSync(new URL('devices/photos.js', app), 'utf8'), /LauncherDevicePhotos = \{\};/);
  const files = readdirSync(new URL('devices/', app), { recursive: true });
  assert.deepEqual(files.filter((f) => /^photos[\\/]/.test(f)), []);
});
