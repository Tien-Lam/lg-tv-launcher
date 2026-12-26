/*
 * Serves the launcher to a computer's browser, with the stand-in for Glasshouse
 * added to its page the way Glasshouse adds its own script.
 *
 *   node dev/server.mjs [--port 8090] [--root dist/<folder>]
 *
 * --root serves another copy of app/, such as a package with photos in it.
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const BASE = '/home/launcher/';
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

export function serve({ port = 8090, root = join(HERE, '..', 'app') } = {}) {
  root = resolve(root);
  const server = createServer(async (req, res) => {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    const send = (status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    if (pathname === '/') { res.writeHead(302, { Location: BASE + search }); return res.end(); }
    try {
      if (pathname === '/assets/home-kit.js') return send(200, TYPES['.js'], await readFile(join(HERE, 'glasshouse.js')));
      if (!pathname.startsWith(BASE)) return send(404, 'text/plain', 'Not found');
      const file = resolve(root, decodeURIComponent(pathname.slice(BASE.length)) || 'index.html');
      if (!file.startsWith(root + sep)) return send(404, 'text/plain', 'Not found');
      let body = await readFile(file);
      if (file === join(root, 'index.html')) body = String(body).replace('<head>', '<head><script src="/assets/home-kit.js"></script>');
      send(200, TYPES[extname(file)] || 'application/octet-stream', body);
    } catch {
      send(404, 'text/plain', 'Not found');
    }
  });
  return new Promise((done, fail) => {
    server.on('error', fail);
    server.listen(port, '127.0.0.1', () => done({ server, url: `http://localhost:${server.address().port}${BASE}` }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = (name) => { const i = process.argv.indexOf(name); return i < 0 ? undefined : process.argv[i + 1]; };
  const { url } = await serve({ port: Number(arg('--port') || 8090), root: arg('--root') });
  console.log(`The launcher is at ${url}\nOther stand-in TVs: ${url}?tv=simple (or unknown, many, one, empty, none)`);
}
