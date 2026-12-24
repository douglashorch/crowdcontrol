// The Host script (devices/host/crowd-host.js) with a stand-in Max and a
// stand-in bridge: it runs only while BOTH the On button and Live's own
// device switch are on (his ask 2026-12-22: the lamps stayed green and the
// music went on with the device switched off in Live).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'devices', 'host');
const PORT = 4797;
// answers /state (slowly, so a check can be under way at the switch-off), ends on SIGTERM after 600 ms or on POST /quit
const BRIDGE = `import http from 'node:http';
const end = () => setTimeout(() => process.exit(0), 600);
process.on('SIGTERM', end);
http.createServer((q, r) => {
  if (q.url === '/quit') { r.end('{}'); return end(); }
  setTimeout(() => r.end(JSON.stringify({ connected: true, voting: 0, axes: [], conductor: { running: true, section: 'groove' } })), 200);
}).listen(${PORT}, '127.0.0.1');`;
const MAX = `const h = {};
process.stdin.on('data', (d) => { for (const l of String(d).split('\\n').filter(Boolean)) { const [k, ...a] = JSON.parse(l); h[k]?.(...a); } });
module.exports = { addHandler: (k, f) => (h[k] = f), post() {}, outlet: async (...a) => void process.stdout.write(JSON.stringify(a) + '\\n') };`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const up = () => fetch(`http://127.0.0.1:${PORT}/state`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
async function until(want, ms = 9000) {
  for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if ((await up()) === want) return true;
  return false;
}

test('host switch: Live\'s device switch and the On button each stop the bridge and the lamps, and both on starts it again', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'crowdhost-'));
  const host = path.join(dir, 'devices', 'host');
  await mkdir(path.join(dir, 'node_modules', 'max-api'), { recursive: true });
  await mkdir(host, { recursive: true });
  await cp(path.join(HOST, 'crowd-host.js'), path.join(host, 'crowd-host.js'));
  await writeFile(path.join(host, 'package.json'), '{"type":"commonjs"}');
  await writeFile(path.join(host, 'run.mjs'), BRIDGE);
  await writeFile(path.join(dir, 'node_modules', 'max-api', 'index.js'), MAX);
  await writeFile(path.join(dir, '.crowd-key'), 'test');
  const env = { ...process.env, CROWD_PANEL_PORT: String(PORT), CROWD_NODE: process.execPath };
  const p = spawn(process.execPath, [path.join(host, 'crowd-host.js')], { env, stdio: ['pipe', 'pipe', 'inherit'] });
  const lamps = {};
  let buf = '';
  p.stdout.on('data', (d) => {
    const rows = (buf += d).split('\n');
    buf = rows.pop();
    for (const r of rows) {
      const m = JSON.parse(r);
      if (m[0] === 'lamp') lamps[m[1]] = m[2];
    }
  });
  const tell = (...a) => p.stdin.write(JSON.stringify(a) + '\n');
  const green = async (v) => {
    for (let i = 0; i < 60 && !(lamps.bridge === v && lamps.online === v); i++) await wait(100);
    return lamps.bridge === v && lamps.online === v;
  };
  const isOff = async (why) => {
    assert.ok(await until(false), `${why}: the bridge ends`);
    await wait(1300); // past the next check
    assert.deepEqual([lamps.bridge, lamps.online], [0, 0], `${why}: both lamps stay dark`);
    assert.equal(await up(), false, `${why}: nothing starts it again`);
  };
  let left = null;
  try {
    tell('device', 0);
    tell('power', 1);
    await wait(500);
    assert.equal(await up(), false, 'On pressed, device off in Live: nothing starts');
    tell('device', 1);
    assert.ok((await until(true)) && (await green(1)), 'both on: it runs, lamps green');
    tell('device', 0);
    await isOff('device off in Live');
    tell('device', 1);
    assert.ok((await until(true)) && (await green(1)), 'back on');
    tell('device', 0);
    tell('device', 1); // while the old bridge is still ending
    await wait(900);
    assert.ok((await until(true)) && (await green(1)), 'off and on at once: a new bridge runs');
    await wait(900);
    assert.ok(await up(), '... and keeps running');
    tell('power', 0);
    await isOff('On button off');
    // a bridge somebody else started: Off stops that one too
    left = spawn(process.execPath, [path.join(host, 'run.mjs')], { stdio: 'ignore' });
    await until(true);
    tell('power', 1);
    assert.ok(await green(1));
    tell('device', 0);
    await isOff('a bridge from outside');
  } finally {
    left?.kill('SIGKILL');
    tell('power', 0);
    await wait(100);
    p.kill('SIGTERM');
    await rm(dir, { recursive: true, force: true });
  }
});
