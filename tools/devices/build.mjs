#!/usr/bin/env node
// Writes app/devices/data.js, the file the launcher loads, from the sources in
// this folder. Run it after changing any of them:
//
//   node tools/devices/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rules, patterns } from './names.mjs';
import { accents, categoryAccents } from './accents.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));

// In the order the device picker shows them.
const CATEGORIES = [
  ['consoles', 'Game consoles', ['Game consoles']],
  ['streaming', 'Streaming sticks and boxes', ['Streaming sticks and boxes']],
  ['tv-boxes', 'Cable, satellite and TV boxes', ['Cable, satellite and operator TV boxes']],
  ['computers', 'Computers', ['Mac and named computers', 'PCs shown by brand logo']],
  ['handhelds', 'Handheld consoles', ['Handheld PCs and handhelds that dock to a TV']],
  ['discs', 'Disc and media players', ['Blu-ray, DVD and media players']],
  ['sound', 'Soundbars and speakers', ['Soundbars and speakers']],
  ['receivers', 'Receivers and amplifiers', ['AV receivers and amplifiers']],
  ['retro', 'Retro and mini consoles', ['Retro and mini consoles']],
  ['phones', 'Phones and tablets', ['Phones and tablets']],
  ['cameras', 'Cameras', ['Cameras']],
  ['adapters', 'Switches and adapters', ['Boxes that sit between a device and the TV']],
  ['other', 'Casting, meetings and more', ['Casting, meeting, security and other']],
];

// The same squashing as squash() in app/devices/devices.js.
export function compact(text) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\+/g, ' plus ').replace(/[^a-z0-9]+/g, '');
}

export function build() {
  const source = read('devices.json');
  const logos = read('logos.json');
  const photos = read('photos.json');
  const drawings = read('drawings.json');
  const ids = new Set(source.map((d) => d.id));
  const problems = [];

  const categoryOf = new Map(CATEGORIES.flatMap(([id, , from]) => from.map((name) => [name, id])));
  const devices = source.map((d) => {
    const category = categoryOf.get(d.category);
    if (!category) problems.push(`${d.id}: unknown category ${d.category}`);
    if (d.logo && !logos[d.logo]) problems.push(`${d.id}: no logo ${d.logo}`);
    const photo = photos[d.id];
    const drawing = drawings.devices[d.id];
    if (!photo && !drawings.files[drawing]) problems.push(`${d.id}: no photo or drawing`);
    const out = {
      id: d.id, name: d.name, brand: d.brand, category, year: d.year, priority: d.priority,
      accent: accents[d.logo] || accents[d.brand] || categoryAccents[category],
      logo: d.logo, ...(photo ? { photo: [photo.w, photo.h] } : { drawing }),
    };
    const size = drawings.sizes && drawings.sizes[d.id];
    if (size) out.size = size;
    return out;
  });

  const expand = (list, where) => {
    const found = [];
    for (const entry of list) {
      const matches = entry.endsWith('*')
        ? source.filter((d) => d.id.startsWith(entry.slice(0, -1))).map((d) => d.id)
        : [entry].filter((id) => ids.has(id));
      if (!matches.length) problems.push(`names.mjs: ${where}: no device ${entry}`);
      for (const id of matches) if (!found.includes(id)) found.push(id);
    }
    return found;
  };

  // Hand-written names first: they win over a device's own name, because
  // "PlayStation 4" is the name of one model and what all of them report.
  const table = new Map();
  for (const [names, list, confidence, shown] of rules) {
    const found = expand(list, names);
    for (const entry of names.split('|')) {
      const whole = entry.startsWith('=');
      const name = compact(entry);
      if (table.has(name)) problems.push(`names.mjs: "${entry}" is listed twice`);
      table.set(name, { name, ids: found, confidence, ...(shown && { shown }), ...(whole && { whole }) });
    }
  }

  const own = new Map();
  const add = (text, id, shown) => {
    const name = compact(text);
    if (name.length < 4 || /^\d+$/.test(name) || /^tv/.test(name) || table.has(name)) return;
    if (!own.has(name)) own.set(name, { shown, ids: [] });
    if (!own.get(name).ids.includes(id)) own.get(name).ids.push(id);
  };
  for (const d of source) {
    if (/\b(and|or|other)\b/i.test(d.name) || d.brand === 'Various') continue; // several devices in one entry
    add(d.name, d.id, d.name);
    const base = d.name.replace(/\s*\([^)]*\)/g, '').trim();
    for (const part of base.split(' / ')) {
      add(part, d.id, part);
      // "Denon AVR-X1800H" also reports itself without the brand
      const short = part.startsWith(d.brand + ' ') ? part.slice(d.brand.length + 1) : '';
      if (/\d/.test(short)) add(short, d.id, part);
    }
    for (const [, inside] of d.name.matchAll(/\(([^)]*)\)/g)) {
      if (/^[A-Z]?\d{3,}[A-Z]?\d?$/.test(inside)) add(inside, d.id, base);
    }
  }
  for (const [name, { shown, ids: list }] of own) {
    table.set(name, list.length > 1
      ? { name, ids: list, confidence: 'family', shown }
      : { name, ids: list, confidence: 'model' });
  }

  if (problems.length) throw new Error(problems.join('\n'));

  const used = new Set(devices.map((d) => d.logo));
  return {
    categories: CATEGORIES.map(([id, name]) => ({ id, name })),
    devices,
    logos: Object.fromEntries(Object.entries(logos).filter(([slug]) => used.has(slug))),
    drawings: drawings.files,
    unknown: drawings.unknown,
    emptyPort: drawings.emptyPort,
    names: [...table.values()],
    patterns: patterns.map(([pattern, list]) => ({ pattern, ids: expand(list, pattern) })),
  };
}

export function render(data) {
  const lines = (value) => {
    const items = Array.isArray(value)
      ? value.map((v) => JSON.stringify(v))
      : Object.entries(value).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`);
    const [open, close] = Array.isArray(value) ? '[]' : '{}';
    return `${open}\n${items.join(',\n')}\n${close}`;
  };
  const body = Object.entries(data)
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? lines(value) : JSON.stringify(value)}`);
  return `/* Made by tools/devices/build.mjs. Change the files there, not this one. */\nwindow.LauncherDeviceData = {\n${body.join(',\n')}\n};\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = render(build());
  writeFileSync(new URL('../../app/devices/data.js', import.meta.url), text);
  console.log(`app/devices/data.js: ${Math.round(text.length / 1024)} KB`);
}
