#!/usr/bin/env node
// Builds the .zip to upload on the Glasshouse dashboard from app/.
//
//   node tools/package.mjs                     drawings only, safe to share
//   node tools/package.mjs --photos <folder>   with device photos, for your own TV
//
// Photos with a white or scenic background show as a box on a tile, so those
// devices keep their drawings. Add --boxed to use the photos anyway.
//
// The folder holds pictures.json, which says which devices use a photo and where
// it is, and beside the photos a metadata.json with their sizes. Most of the
// photos belong to the makers, so a package with them is private: never commit it
// or attach it to a release. Each run also leaves the same files unpacked in
// dist/, to open in a browser.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { parseArgs } from 'node:util';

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

// Copies the photos marked for use and returns the manifest devices.js reads.
function addPhotos(from, to, boxed) {
  const read = (path) => JSON.parse(readFileSync(join(from, path), 'utf8'));
  const sizes = {};
  const manifest = {};
  mkdirSync(to, { recursive: true });
  for (const [id, picture] of Object.entries(read('pictures.json'))) {
    if (picture.kind !== 'photo' || (picture.background !== 'transparent' && !boxed)) continue;
    const list = join(dirname(picture.file), 'metadata.json');
    sizes[list] ||= read(list);
    cpSync(join(from, picture.file), join(to, `${id}.webp`));
    manifest[id] = [sizes[list][id].width, sizes[list][id].height];
  }
  return manifest;
}

export function buildPackage({ app = join(ROOT, 'app'), out = join(ROOT, 'dist'), photos, boxed = false } = {}) {
  const name = photos ? 'lg-input-launcher-private' : 'lg-input-launcher';
  const folder = join(out, name);
  const photoFolder = join(folder, 'devices', 'photos');
  rmSync(folder, { recursive: true, force: true });
  cpSync(app, folder, { recursive: true });
  rmSync(photoFolder, { recursive: true, force: true }); // never by accident

  let count = 0;
  if (photos) {
    const manifest = addPhotos(resolve(photos), photoFolder, boxed);
    count = Object.keys(manifest).length;
    if (!count) throw new Error(`No photos marked for use in ${photos}`);
    writeFileSync(join(folder, 'devices', 'photos.js'), `window.LauncherDevicePhotos = ${JSON.stringify(manifest)};\n`);
  }

  for (const needed of ['index.html', 'launcher.json']) {
    if (!existsSync(join(folder, needed))) throw new Error(`app/${needed} is missing`);
  }
  const files = filesIn(folder);
  const unpacked = files.reduce((sum, file) => sum + file.data.length, 0);
  const packed = zip(files);
  if (packed.length > LIMITS.upload) throw new Error(`The package is ${(packed.length / MB).toFixed(1)} MB, over Glasshouse's 50 MB limit`);
  if (unpacked > LIMITS.unpacked) throw new Error(`The files are ${(unpacked / MB).toFixed(1)} MB unpacked, over Glasshouse's 100 MB limit`);
  if (files.length > LIMITS.files) throw new Error(`${files.length} files, over Glasshouse's limit of 5,000`);

  const path = join(out, `${name}.zip`);
  writeFileSync(path, packed);
  return { path, folder, bytes: packed.length, unpacked, files: files.length, photos: count };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { photos: { type: 'string' }, boxed: { type: 'boolean' } } });
  const made = buildPackage(values);
  console.log(`${relative(process.cwd(), made.path)}: ${(made.bytes / MB).toFixed(1)} MB, ${made.files} files, ${made.photos} photos`);
  if (made.photos) console.log('Private: this one holds makers\' photos. Upload it to your own TV only.');
}
