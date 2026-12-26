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
  write('app/devices/photos/one.webp', 'photo one');
  return { folder, app: join(folder, 'app'), out: join(folder, 'dist') };
}

test('the package holds the app and nothing else', (t) => {
  const { app, out } = setup(t);
  const made = buildPackage({ app, out });
  const files = unzip(made.path);
  assert.deepEqual(Object.keys(files), ['devices/photos/one.webp', 'index.html', 'launcher.json']);
  assert.equal(files['devices/photos/one.webp'], 'photo one');
  assert.equal(made.files, 3);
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
