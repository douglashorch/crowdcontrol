// The phone page and its API on the laptop, with votes kept in memory. On
// Vercel the same API runs from api/*.js (see relay/api.js).
//
//   PORT       port to listen on (default 8080)
//   CROWD_KEY  if set, the bridge must send this key

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeApi, MemoryStore } from './api.js';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const ROUTES = { 'POST /api/vote': 'vote', 'GET /api/state': 'state', 'POST /api/bridge': 'bridge' };

export function startRelay({ port = 8080, key = '' } = {}) {
  const store = new MemoryStore();
  const api = makeApi(store, { key });

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const route = ROUTES[`${req.method} ${url.pathname}`];
    if (route) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(`http://localhost${req.url}`, {
        method: req.method,
        headers: req.headers,
        body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
      });
      const response = await api[route](request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      return res.end(Buffer.from(await response.arrayBuffer()));
    }
    const file = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
    try {
      const body = await readFile(path.join(WEB_DIR, file));
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });

  server.listen(port);
  return { server, store, close: () => new Promise((resolve) => server.close(resolve)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080);
  startRelay({ port, key: process.env.CROWD_KEY ?? '' });
  console.log(`Crowd Control relay on http://localhost:${port}`);
}
