// Relay: serves the audience page and collects votes over WebSocket.
// The bridge (next to Ableton) connects here as a "device" and receives the
// same state broadcast as the phones.
//
//   PORT       port to listen on (default 8080)
//   CROWD_KEY  if set, a device must present this key to connect or reset

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Crowd } from './crowd.js';
import { AXES, AXIS_IDS } from '../shared/axes.js';

const WEB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const BROADCAST_MS = 250;

export function startRelay({ port = 8080, key = '', crowdOptions } = {}) {
  const crowd = new Crowd(AXIS_IDS, crowdOptions);
  let music = { running: false }; // where the song is, from the bridge's conductor
  const publicAxes = AXES.map(({ id, name, low, high }) => ({ id, name, low, high }));
  let nextId = 1;

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') return res.writeHead(200).end('ok');
    const file = url.pathname === '/' ? 'index.html' : path.basename(url.pathname);
    try {
      const body = await readFile(path.join(WEB_DIR, file));
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 512 });
  const audienceCount = () => [...wss.clients].filter((c) => c.role === 'audience').length;

  wss.on('connection', (socket, req) => {
    const url = new URL(req.url, 'http://x');
    const wantsDevice = url.searchParams.get('role') === 'device';
    if (wantsDevice && key && url.searchParams.get('key') !== key) {
      socket.close(4401, 'bad key');
      return;
    }
    socket.role = wantsDevice ? 'device' : 'audience';
    socket.clientId = nextId++;
    socket.alive = true;
    socket.on('pong', () => (socket.alive = true));
    socket.send(JSON.stringify({ type: 'hello', axes: publicAxes }));

    socket.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      if (socket.role === 'audience' && msg.type === 'vote') {
        crowd.vote(socket.clientId, msg.axis, msg.dir, Date.now());
      } else if (socket.role === 'device' && msg.type === 'reset') {
        crowd.reset();
      } else if (socket.role === 'device' && msg.type === 'music') {
        music = pickMusic(msg);
      }
    });
    socket.on('close', () => {
      crowd.forget(socket.clientId);
      // no bridge left: nothing is conducting
      if (socket.role === 'device' && ![...wss.clients].some((c) => c !== socket && c.role === 'device')) music = { running: false };
    });
    socket.on('error', () => {});
  });

  const broadcast = setInterval(() => {
    if (wss.clients.size === 0) return;
    const now = Date.now();
    const payload = JSON.stringify({
      type: 'state',
      axes: crowd.snapshot(now),
      people: audienceCount(),
      voting: crowd.activeVoters(now),
      music,
    });
    for (const c of wss.clients) if (c.readyState === 1) c.send(payload);
  }, BROADCAST_MS);

  // Drop phones that vanished without closing (screen lock, lost signal).
  const reaper = setInterval(() => {
    for (const c of wss.clients) {
      if (!c.alive) c.terminate();
      else {
        c.alive = false;
        c.ping();
      }
    }
  }, 30_000);

  server.listen(port);
  return {
    server,
    crowd,
    close: () =>
      new Promise((resolve) => {
        clearInterval(broadcast);
        clearInterval(reaper);
        for (const c of wss.clients) c.terminate();
        wss.close(() => server.close(resolve));
      }),
  };
}

// Only the fields the phones show, so a device cannot push anything else to them.
function pickMusic(m) {
  if (!m.running) return { running: false };
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const section = ['intro', 'build', 'peak', 'groove', 'break', 'drop'].includes(m.section) ? m.section : null;
  return { running: true, section, bar: n(m.bar), of: n(m.of), dropIn: n(m.dropIn) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080);
  startRelay({ port, key: process.env.CROWD_KEY ?? '' });
  console.log(`Crowd Control relay on http://localhost:${port}`);
  if (!process.env.CROWD_KEY) console.log('CROWD_KEY is not set: any device can connect and reset.');
}
