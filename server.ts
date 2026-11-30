// Production server: serves the built game from dist/ plus the local API.
// Usage: yarn build && yarn start   (PORT and HOST env vars override defaults)

import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiMiddleware } from './server/api.js';

const PORT = Number(process.env.PORT || 5333);
const HOST = process.env.HOST || '127.0.0.1';
const DIST = join(fileURLToPath(new URL('.', import.meta.url)), 'dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon',
  '.json': 'application/json', '.wasm': 'application/wasm', '.mjs': 'text/javascript', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
};

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/ is missing. Run `yarn build` first.');
  process.exit(1);
}

const api = apiMiddleware();

http.createServer((req, res) => {
  api(req, res, () => {
    const path = normalize(decodeURIComponent(new URL(req.url!, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(DIST, path);
    if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
    const immutable = file.includes(`${join(DIST, 'assets')}`);
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] || 'application/octet-stream',
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(file).pipe(res);
  });
}).listen(PORT, HOST, () => console.log(`Watercooler running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`));
