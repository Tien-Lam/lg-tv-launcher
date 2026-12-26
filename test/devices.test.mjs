import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { build, render } from '../tools/devices/build.mjs';

const app = new URL('../app/', import.meta.url);
const photos = JSON.parse(readFileSync(new URL('../tools/devices/photos.json', import.meta.url)));

function load() {
  const window = {};
  const context = vm.createContext({ window });
  for (const file of ['data.js', 'devices.js']) {
    vm.runInContext(readFileSync(new URL(`devices/${file}`, app), 'utf8'), context);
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

test('a photo is used where there is one, and a drawing everywhere else', () => {
  const { w, h } = photos['steam-machine'];
  assert.deepEqual(library.get('steam-machine').picture, { src: 'devices/photos/steam-machine.webp', w, h, kind: 'photo' });
  for (const { id } of library.categories()) {
    for (const d of library.list(id)) assert.equal(d.picture.kind === 'photo', d.id in photos, d.id);
  }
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

// Reads the size from a WebP and the names of the parts it holds.
function webp(path) {
  const file = readFileSync(path);
  assert.equal(file.toString('latin1', 0, 4) + file.toString('latin1', 8, 12), 'RIFFWEBP');
  const parts = {};
  for (let at = 12; at + 8 <= file.length;) {
    const size = file.readUInt32LE(at + 4);
    parts[file.toString('latin1', at, at + 4)] = file.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  const [whole, plain] = [parts.VP8X, parts['VP8 ']];
  const [w, h] = whole ? [whole.readUIntLE(4, 3) + 1, whole.readUIntLE(7, 3) + 1]
    : [plain.readUInt16LE(6) & 0x3fff, plain.readUInt16LE(8) & 0x3fff];
  return { w, h, parts: Object.keys(parts) };
}

test('every picture is in use, has the size listed and carries nothing hidden', () => {
  const drawings = JSON.parse(readFileSync(new URL('../tools/devices/drawings.json', import.meta.url))).files;
  const listed = {
    photos: Object.fromEntries(Object.entries(photos).map(([id, photo]) => [`${id}.webp`, photo])),
    drawings,
  };
  for (const [folder, files] of Object.entries(listed)) {
    const found = readdirSync(new URL(`devices/${folder}/`, app)).filter((name) => name !== 'credits.txt');
    assert.deepEqual(found.sort(), Object.keys(files).sort());
    for (const name of found) {
      const { w, h, parts } = webp(new URL(`devices/${folder}/${name}`, app));
      assert.deepEqual([w, h], [files[name].w, files[name].h], name);
      assert.deepEqual(parts.filter((part) => !['VP8X', 'ALPH', 'VP8 '].includes(part)), [], name);
    }
  }
});

test('every photo is credited', () => {
  const credits = readFileSync(new URL('devices/photos/credits.txt', app), 'utf8');
  for (const [id, { author, licence, source }] of Object.entries(photos)) {
    assert.ok(author && licence && /^https?:/.test(source), id);
    assert.ok(credits.includes(`\n${id}.webp: `), id);
    assert.ok(credits.includes(`${author}. ${licence}\n  ${source}\n`), id);
  }
  const credited = [...credits.matchAll(/^(\S+)\.webp: /gm)].map((match) => match[1]);
  assert.deepEqual(credited, Object.keys(photos));
});
