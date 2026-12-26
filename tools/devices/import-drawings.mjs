#!/usr/bin/env node
// Copies a set of device drawings into app/devices/drawings/ and writes
// drawings.json beside this file. Only needed when drawings change; run
// build.mjs afterwards.
//
//   node tools/devices/import-drawings.mjs <folder with drawings.json and images/>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const from = process.argv[2];
const source = JSON.parse(readFileSync(join(from, 'drawings.json'), 'utf8'));
const target = new URL('../../app/devices/drawings/', import.meta.url);

const out = { unknown: '', emptyPort: '', files: {}, devices: {}, sizes: {} };

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
function add(file, generic) {
  const name = basename(file);
  const { width, height } = source.drawings[name.replace(/\.webp$/, '')];
  if (!out.files[name]) cpSync(join(from, file), new URL(name, target));
  out.files[name] = { w: width, h: height, ...(generic && { generic: true }) };
  return name;
}

out.unknown = add(source.special.unknown, true);
out.emptyPort = add(source.special.emptyPort, true);
for (const [id, { drawing, file, match }] of Object.entries(source.devices)) {
  out.devices[id] = add(file, match === 'type');
  const { size } = source.drawings[drawing];
  if (size) out.sizes[id] = { w: size.w, h: size.h };
}

const lines = (object) => `{\n${Object.entries(object)
  .map(([key, value]) => `    ${JSON.stringify(key)}: ${JSON.stringify(value)}`).join(',\n')}\n  }`;
writeFileSync(new URL('drawings.json', import.meta.url), `{\n${Object.entries(out)
  .map(([key, value]) => `  ${JSON.stringify(key)}: ${typeof value === 'object' ? lines(value) : JSON.stringify(value)}`)
  .join(',\n')}\n}\n`);
console.log(`${Object.keys(out.files).length} drawings for ${Object.keys(out.devices).length} devices, ${Object.keys(out.sizes).length} with a size`);
