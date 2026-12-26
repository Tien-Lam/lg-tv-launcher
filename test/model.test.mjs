import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const APP = join(import.meta.dirname, '..', 'app');
const window = {};
const context = vm.createContext({ window });
vm.runInContext(readFileSync(join(APP, 'core/model.js'), 'utf8'), context);
vm.runInContext(readFileSync(join(APP, 'layouts/index.js'), 'utf8'), context);
const { model, LAYOUTS, DEFAULT_LAYOUT } = window.Launcher;

const pic = { src: 'x.svg', w: 4, h: 2, kind: 'drawing' };
const make = (id, name) => ({ id, name, picture: pic, logo: null, accent: '#000000', size: null });
const known = { ps5: make('ps5', 'PlayStation 5 Slim'), atv: make('atv', 'Apple TV 4K'), sam: make('sam', 'Samsung player') };
const devices = {
  get: (id) => known[id] || null,
  match: ({ title }) => /ps5|playstation/i.test(title) ? { id: 'ps5', name: 'PlayStation 5', confidence: 'family' }
    : /apple/i.test(title) ? { id: 'atv', name: 'Apple TV 4K', confidence: 'model' }
    : /samsung/i.test(title) ? { id: 'sam', name: 'Samsung', confidence: 'brand' } : null,
  generic: () => make(null, 'Device'), emptyPort: () => make(null, 'Empty port'),
};
const hdmi = (port, title, more) => ({ id: `hdmi${port}:${title}`, title, port, ...more });
const none = () => ({ inputs: {}, ports: {}, pictures: {} });
// Copied out of the vm, whose arrays are not this one's.
const read = (list, saved = none()) => structuredClone(model.inputs(list, saved, devices));

test('names, labels and how sure each is', () => {
  const { inputs } = read([hdmi(1, 'PS5-A1'), hdmi(2, 'Apple TV'), hdmi(3, 'Samsung'), hdmi(4, 'HDMI 4')]);
  assert.deepEqual(inputs.map((i) => [i.name, i.label, i.recognised, i.ask]), [
    ['PlayStation 5', 'HDMI 1', 'likely', false], ['Apple TV 4K', 'HDMI 2', 'matched', false],
    ['Samsung', 'HDMI 3', 'likely', false], ['New device', 'HDMI 4, choose the device', 'unknown', true]]);
});

test('a name the owner typed in Glasshouse is kept', () => {
  assert.equal(read([hdmi(1, 'Playstation in the bedroom')]).inputs[0].name, 'Playstation in the bedroom');
});

test('devices sharing a port, and an empty port', () => {
  const { inputs } = read([hdmi(2, 'PS5'), hdmi(2, 'Apple TV'), hdmi(3, 'HDMI 3', { unused: true })]);
  assert.deepEqual(inputs.map((i) => [i.label, i.shared, i.empty]), [['HDMI 2, shared', true, false], ['HDMI 2, shared', true, false], ['Nothing plugged in', false, true]]);
});

test('two devices with one name on one port have different keys', () => {
  const { inputs } = read([hdmi(2, 'PS5'), hdmi(2, 'PS5')]);
  assert.notEqual(inputs[0].key, inputs[1].key);
});

test('a chosen device survives the input changing id', () => {
  const saved = none();
  saved.inputs['hdmi4|hdmi 4'] = { device: 'atv' };
  const [i] = read([{ id: 'something-else', title: 'HDMI 4', port: 4 }], saved).inputs;
  assert.deepEqual([i.name, i.recognised, i.label], ['Apple TV 4K', 'chosen', 'HDMI 4']);
});

test('a rename and an own picture win over everything', () => {
  const saved = none();
  saved.inputs['hdmi1|ps5'] = { device: 'atv', name: 'Den' };
  saved.pictures['hdmi1|ps5'] = { src: 'data:,', w: 1, h: 1 };
  const [i] = read([hdmi(1, 'PS5')], saved).inputs;
  assert.deepEqual([i.name, i.picture.src], ['Den', 'data:,']);
});

test('a device that goes quiet is still itself, known or not', () => {
  for (const title of ['PS5', 'Zorbtron']) {
    const saved = none(), key = `hdmi1|${title.toLowerCase()}`;
    saved.pictures[key] = { src: 'own', w: 1, h: 1 };
    saved.ports = structuredClone(model.ports(read([hdmi(1, title)]).inputs, saved));
    const [named] = read([hdmi(1, title)], saved).inputs, [quiet] = read([hdmi(1, 'HDMI 1')], saved).inputs;
    assert.equal(model.ports([named], saved), null);
    assert.equal(quiet.portKey, 'hdmi1|hdmi 1');
    assert.deepEqual({ ...quiet, id: named.id }, { ...named, portKey: quiet.portKey });
    assert.equal(read([hdmi(1, 'HDMI 1', { unused: true })], saved).inputs[0].empty, true);
  }
});

test('what the owner chose for the port itself wins over the name it last had', () => {
  const saved = none();
  saved.ports = { 1: { title: 'PS5' } };
  saved.inputs['hdmi1|hdmi 1'] = { device: 'atv' };
  assert.equal(read([hdmi(1, 'HDMI 1')], saved).inputs[0].name, 'Apple TV 4K');
});

test('a nameless input beside a named one does not take its name', () => {
  const saved = none();
  saved.ports = { 1: { title: 'PS5' } };
  assert.deepEqual(read([hdmi(1, 'HDMI 1'), hdmi(1, 'PS5')], saved).inputs.map((i) => i.key), ['hdmi1|hdmi 1', 'hdmi1|ps5']);
});

test('hidden inputs, the tuner and extras are kept apart', () => {
  const r = read([{ id: 'tv', title: 'TV', port: 0, tuner: true }, hdmi(1, 'PS5', { hidden: true }), { id: 'airplay', title: 'AirPlay', port: 0 }, { id: 'usb:x', title: 'Stick', port: 0 }]);
  assert.deepEqual([r.tuner.id, r.hidden.length, r.extras[0].name, r.inputs[0].label], ['tv', 1, 'AirPlay', 'USB']);
});

test('the clock', () => {
  const at = (h, m) => new Date(2026, 0, 1, h, m);
  assert.deepEqual([model.time(at(0, 5), true), model.time(at(0, 5), false), model.time(at(20, 40), false)], ['0:05', '12:05', '8:40']);
});

test('the dashboard offers exactly the layouts that are ready', () => {
  const { settings } = JSON.parse(readFileSync(join(APP, 'launcher.json'), 'utf8'));
  const layout = settings.find((s) => s.key === 'layout');
  const ready = Array.from(LAYOUTS).filter((l) => l.ready);
  assert.deepEqual(layout.options.map((o) => o.value).sort(), ready.map((l) => l.id).sort());
  assert.equal(layout.default, DEFAULT_LAYOUT);
});
