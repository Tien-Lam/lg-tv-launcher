import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { buildPackage } from '../tools/package.mjs';

// Reads a zip by its directory, the way Glasshouse does.
function unzip(path) {
  const buffer = readFileSync(path);
  const end = buffer.lastIndexOf('PK\x05\x06', undefined, 'latin1');
  const files = {};
  let at = buffer.readUInt32LE(end + 16);
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    const [method, crc, packed, size, nameLength] = [
      buffer.readUInt16LE(at + 10), buffer.readUInt32LE(at + 16), buffer.readUInt32LE(at + 20),
      buffer.readUInt32LE(at + 24), buffer.readUInt16LE(at + 28)];
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const raw = buffer.subarray(start, start + packed);
    const data = method === 8 ? inflateRawSync(raw) : raw;
    assert.equal(data.length, size, name);
    assert.equal(crc32(data), crc, name);
    files[name] = data.toString('utf8');
    at += 46 + nameLength;
  }
  return files;
}

function setup(t) {
  const folder = mkdtempSync(join(tmpdir(), 'package-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const write = (path, text) => {
    mkdirSync(join(folder, path, '..'), { recursive: true });
    writeFileSync(join(folder, path), text);
  };
  write('app/index.html', '<title>Launcher</title>'.repeat(50));
  write('app/launcher.json', '{}');
  write('app/devices/photos.js', 'window.LauncherDevicePhotos = {};');
  write('app/devices/photos/stray.webp', 'a photo left in the checkout');
  for (const name of ['one', 'two', 'three']) write(`photos/set/${name}.webp`, `photo ${name}`);
  write('photos/set/metadata.json', JSON.stringify({
    one: { width: 800, height: 600 }, two: { width: 800, height: 500 }, three: { width: 700, height: 500 },
  }));
  write('photos/pictures.json', JSON.stringify({
    one: { kind: 'photo', file: 'set/one.webp', background: 'transparent' },
    two: { kind: 'drawing', file: 'drawings/two.webp', background: 'transparent' },
    three: { kind: 'photo', file: 'set/three.webp', background: 'white' },
  }));
  return { folder, app: join(folder, 'app'), out: join(folder, 'dist'), photos: join(folder, 'photos') };
}

test('without photos the package holds the app and nothing else', (t) => {
  const { app, out } = setup(t);
  const made = buildPackage({ app, out });
  const files = unzip(made.path);
  assert.deepEqual(Object.keys(files), ['devices/photos.js', 'index.html', 'launcher.json']);
  assert.equal(files['devices/photos.js'], 'window.LauncherDevicePhotos = {};');
  assert.equal(made.photos, 0);
});

test('with photos the package holds those marked for use, and lists them', (t) => {
  const { app, out, photos } = setup(t);
  const made = buildPackage({ app, out, photos });
  const files = unzip(made.path);
  assert.match(made.path, /private\.zip$/);
  assert.equal(files['devices/photos/one.webp'], 'photo one');
  assert.ok(!('devices/photos/two.webp' in files));
  assert.ok(!('devices/photos/stray.webp' in files));
  assert.equal(files['devices/photos.js'], 'window.LauncherDevicePhotos = {"one":[800,600]};\n');
  // and the checkout is untouched
  assert.equal(readFileSync(join(app, 'devices/photos.js'), 'utf8'), 'window.LauncherDevicePhotos = {};');
});

test('photos with a background are left out unless asked for', (t) => {
  const { app, out, photos } = setup(t);
  assert.ok(!('devices/photos/three.webp' in unzip(buildPackage({ app, out, photos }).path)));
  assert.ok('devices/photos/three.webp' in unzip(buildPackage({ app, out, photos, boxed: true }).path));
});

test('the same files make the same package', (t) => {
  const { app, out } = setup(t);
  const first = readFileSync(buildPackage({ app, out }).path);
  assert.ok(first.equals(readFileSync(buildPackage({ app, out }).path)));
});

test('refuses a package Glasshouse would not take', (t) => {
  const { app, out } = setup(t);
  writeFileSync(join(app, 'big.webp'), Buffer.alloc(51 * 1024 * 1024));
  assert.throws(() => buildPackage({ app, out }), /50 MB limit/);
  assert.ok(!existsSync(join(out, 'lg-input-launcher.zip')));
  rmSync(join(app, 'big.webp'));
  rmSync(join(app, 'launcher.json'));
  assert.throws(() => buildPackage({ app, out }), /launcher\.json is missing/);
});
