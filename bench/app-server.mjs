// Serves one production build the way Vercel does: static and prerendered files straight from
// disk with Vercel's cache headers, everything else through SvelteKit's own server (the same
// `Server` class and manifest the Vercel function uses).
// Usage: node app-server.mjs <target directory> <origin>   (prints the port it listens on)
import http from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const [, , dir, origin] = process.argv;
const output = join(dir, '.svelte-kit/output');
const load = (file) => import(pathToFileURL(file).href);

const kit = join(dir, 'node_modules/@sveltejs/kit/src/exports/node');
const { getRequest, setResponse } = await load(join(kit, 'index.js'));
await (await load(join(kit, 'polyfills.js'))).installPolyfills();
const { Server } = await load(join(output, 'server/index.js'));
const { manifest } = await load(join(output, 'server/manifest.js'));
const app = new Server(manifest);
await app.init({ env: process.env });

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2'
};

const files = new Map();
function file(path) {
  if (!files.has(path)) {
    let found = null;
    if (existsSync(path) && statSync(path).isFile()) {
      const data = readFileSync(path);
      const etag = `"${createHash('sha1').update(data).digest('hex')}"`;
      found = { data, etag, type: TYPES[extname(path)] ?? 'application/octet-stream' };
    }
    files.set(path, found);
  }
  return files.get(path);
}

function staticFile(pathname) {
  const path = normalize(decodeURIComponent(pathname));
  if (path.includes('..')) return null;
  const asset = path !== '/' && file(join(output, 'client', path));
  if (asset) return asset;
  const prerendered = join(output, 'prerendered');
  return (
    file(join(prerendered, 'pages', path === '/' ? 'index.html' : `${path}.html`)) ??
    file(join(prerendered, 'dependencies', path))
  );
}

const server = http.createServer({ keepAliveTimeout: 120_000 }, async (req, res) => {
  const { pathname } = new URL(req.url, origin);
  const found = req.method === 'GET' || req.method === 'HEAD' ? staticFile(pathname) : null;
  if (found) {
    res.setHeader('content-type', found.type);
    res.setHeader('etag', found.etag);
    res.setHeader(
      'cache-control',
      pathname.startsWith('/_app/immutable/')
        ? 'public, immutable, max-age=31536000'
        : 'public, max-age=0, must-revalidate'
    );
    if (req.headers['if-none-match']?.replace(/^W\//, '') === found.etag) {
      res.statusCode = 304;
      return res.end();
    }
    return res.end(req.method === 'HEAD' ? undefined : found.data);
  }
  try {
    const request = await getRequest({ base: origin, request: req });
    const response = await app.respond(request, { getClientAddress: () => '203.0.113.7' });
    await setResponse(res, response);
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.end();
  }
});
server.listen(0, '127.0.0.1', () => console.log(`PORT ${server.address().port}`));
