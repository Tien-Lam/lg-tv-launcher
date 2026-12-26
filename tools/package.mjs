#!/usr/bin/env node
// Builds the .zip to upload on the Glasshouse dashboard from app/.
//
//   node tools/package.mjs
//
// Each run also leaves the same files unpacked in dist/, to open in a browser.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MB = 1024 * 1024;
// What Glasshouse accepts (server/lib/home-launcher.js there).
export const LIMITS = { upload: 50 * MB, unpacked: 100 * MB, files: 5000 };

const ALREADY_COMPRESSED = /\.(webp|jpe?g|png|woff2)$/i;

// A plain zip: Glasshouse reads stored and Deflate entries. Dates are fixed so
// that the same files always make the same package.
export function zip(files) {
  const DATE = 0x5c21; // 1 January 2026
  const parts = [];
  const directory = [];
  let offset = 0;
  for (const { name, data } of files) {
    const method = ALREADY_COMPRESSED.test(name) ? 0 : 8;
    const packed = method ? deflateRawSync(data, { level: 9 }) : data;
    const nameBytes = Buffer.from(name, 'utf8');
    const fields = Buffer.alloc(26); // the part both headers share
    fields.writeUInt16LE(20, 0); // version needed
    fields.writeUInt16LE(0x0800, 2); // names are UTF-8
    fields.writeUInt16LE(method, 4);
    fields.writeUInt16LE(DATE, 8);
    fields.writeUInt32LE(crc32(data), 10);
    fields.writeUInt32LE(packed.length, 14);
    fields.writeUInt32LE(data.length, 18);
    fields.writeUInt16LE(nameBytes.length, 22);
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), fields, nameBytes, packed);

    const rest = Buffer.alloc(14); // comment, disk and attributes, all zero
    rest.writeUInt32LE(offset, 10);
    directory.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields, rest, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const index = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(index.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, index, end]);
}

function filesIn(folder) {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
    .map((entry) => join(entry.parentPath, entry.name))
    .map((path) => ({ name: relative(folder, path).split(sep).join('/'), data: readFileSync(path) }))
    .sort((a, b) => (a.name < b.name ? -1 : 1));
}

export function buildPackage({ app = join(ROOT, 'app'), out = join(ROOT, 'dist') } = {}) {
  const folder = join(out, 'lg-input-launcher');
  rmSync(folder, { recursive: true, force: true });
  cpSync(app, folder, { recursive: true });

  for (const needed of ['index.html', 'launcher.json']) {
    if (!existsSync(join(folder, needed))) throw new Error(`app/${needed} is missing`);
  }
  const files = filesIn(folder);
  const unpacked = files.reduce((sum, file) => sum + file.data.length, 0);
  const packed = zip(files);
  if (packed.length > LIMITS.upload) throw new Error(`The package is ${(packed.length / MB).toFixed(1)} MB, over Glasshouse's 50 MB limit`);
  if (unpacked > LIMITS.unpacked) throw new Error(`The files are ${(unpacked / MB).toFixed(1)} MB unpacked, over Glasshouse's 100 MB limit`);
  if (files.length > LIMITS.files) throw new Error(`${files.length} files, over Glasshouse's limit of 5,000`);

  const path = `${folder}.zip`;
  writeFileSync(path, packed);
  return { path, folder, bytes: packed.length, unpacked, files: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const made = buildPackage();
  console.log(`${relative(process.cwd(), made.path)}: ${(made.bytes / MB).toFixed(1)} MB, ${made.files} files`);
}
