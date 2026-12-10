// Crowd Control Host: the script inside "Crowd Control Host.amxd".
//
// Max for Live runs this with its own Node (node.script). Switching the
// device On starts, as child processes of this script:
//   - the bridge (bridge/bridge.js): takes the phones' votes, runs the
//     conductor (drums, melodies) and sends MIDI / OSC to Live, and
//   - in Local mode only, the relay (relay/server.js): the phone page and
//     vote API on this laptop, port 8080. In Online mode the phones use the
//     page on Vercel and the bridge reads the votes from there.
// Switching Off, deleting the device or quitting Live stops them.
//
// The services run on the Mac's own Node 20+ when one is installed
// (Homebrew, nvm, Volta ...), because the bridge's MIDI library is built for
// it; Max's Node is the fallback.
//
// Messages from the patch:
//   power 0|1        start / stop everything
//   mode 0|1         0 = Online (shapethemusic.vercel.app), 1 = Local (this laptop)
//   conductor 0|1    start / stop the conductor (drums, melodies) in the bridge
//   amount 0..100    the Crowd amount: how far the room's votes move the song
//   open panel|phones  open the artist panel or the phone page in the browser
// To the patch (first word routes it):
//   ready            the script is up: the patch re-sends its knobs
//   lamp relay|bridge|online 0|1, voting n, axes a1..a5 (0-127),
//   running 0|1, section <name>, status <text>, log <text>

const Max = require('max-api');
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..'); // the repo: devices/host -> repo
const RUNNER = path.join(__dirname, 'run.mjs');
const ONLINE_URL = process.env.CROWD_RELAY_URL || 'https://shapethemusic.vercel.app';
const RELAY_PORT = 8080;
const PANEL_PORT = 4747;
const POLL_MS = 1000;

const want = { power: false, mode: 0, conductor: null, amount: null };
const kids = {}; // name -> { proc, adopted, restarts: [times] }
let nodeBin = null;
let lastStatus = '';

const say = (...a) => Max.outlet(...a).catch(() => {});
function status(text) {
  if (text === lastStatus) return;
  lastStatus = text;
  say('status', text);
}
function log(line) {
  line = String(line).trim();
  if (!line) return;
  Max.post(line);
  say('log', line.slice(0, 160));
}

// --- the Mac's Node ---------------------------------------------------------

function nodeVersion(bin) {
  try {
    const r = spawnSync(bin, ['-v'], { encoding: 'utf8', timeout: 4000 });
    const m = /^v(\d+)\./.exec(r.stdout || '');
    return m ? Number(m[1]) : 0;
  } catch {
    return 0;
  }
}

function findNode() {
  const home = os.homedir();
  const list = [process.env.CROWD_NODE, '/opt/homebrew/bin/node', '/usr/local/bin/node', path.join(home, '.volta', 'bin', 'node')];
  for (const dir of [path.join(home, '.nvm', 'versions', 'node'), path.join(home, '.local', 'share', 'fnm', 'node-versions')]) {
    try {
      const versions = fs.readdirSync(dir).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
      for (const v of versions) list.push(path.join(dir, v, 'bin', 'node'), path.join(dir, v, 'installation', 'bin', 'node'));
    } catch {
      // not installed
    }
  }
  for (const p of (process.env.PATH || '').split(path.delimiter)) if (p) list.push(path.join(p, 'node'));
  for (const bin of list) if (bin && fs.existsSync(bin) && nodeVersion(bin) >= 20) return bin;
  if (Number(process.versions.node.split('.')[0]) >= 20) return process.execPath; // Max's own Node
  return null;
}

// --- services ---------------------------------------------------------------

async function answers(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(800) });
    return res.status < 500;
  } catch {
    return false;
  }
}

function crowdKey() {
  try {
    return fs.readFileSync(path.join(ROOT, '.crowd-key'), 'utf8').trim();
  } catch {
    return '';
  }
}

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  return 'localhost';
}

const phoneUrl = () => (want.mode === 1 ? `http://${lanAddress()}:${RELAY_PORT}` : ONLINE_URL);

function env() {
  const e = { ...process.env, PORT: String(RELAY_PORT), PANEL_PORT: String(PANEL_PORT) };
  if (want.mode === 1) {
    e.RELAY_URL = `http://localhost:${RELAY_PORT}`;
    e.CROWD_KEY = '';
  } else {
    e.RELAY_URL = ONLINE_URL;
    e.CROWD_KEY = crowdKey();
  }
  // Live starts Max with a short PATH; give the children the usual places too.
  e.PATH = [path.dirname(nodeBin), '/opt/homebrew/bin', '/usr/local/bin', e.PATH || '/usr/bin:/bin'].join(path.delimiter);
  return e;
}

function startKid(name, args) {
  const kid = kids[name] || (kids[name] = { restarts: [] });
  const proc = spawn(nodeBin, [RUNNER, name, ...args], { cwd: ROOT, env: env(), stdio: ['pipe', 'pipe', 'pipe'] });
  kid.proc = proc;
  kid.adopted = false;
  let buf = '';
  const onData = (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      log(`[${name}] ${buf.slice(0, i)}`);
      buf = buf.slice(i + 1);
    }
  };
  proc.stdout.on('data', onData);
  proc.stderr.on('data', onData);
  proc.on('error', (err) => log(`[${name}] could not start: ${err.message}`));
  proc.on('exit', (code, signal) => {
    if (kid.proc !== proc) return;
    kid.proc = null;
    if (!want.power) return;
    log(`[${name}] stopped (${signal || `exit ${code}`})`);
    const now = Date.now();
    kid.restarts = kid.restarts.filter((t) => now - t < 120000);
    if (kid.restarts.length >= 4) {
      status(`${name} keeps stopping: see the Max window`);
      return;
    }
    kid.restarts.push(now);
    setTimeout(() => want.power && !kid.proc && startKid(name, args), 2000);
  });
}

function stopKid(name) {
  const kid = kids[name];
  if (!kid?.proc) return;
  const proc = kid.proc;
  kid.proc = null;
  try {
    proc.stdin.end(); // run.mjs ends itself when its stdin closes
    proc.kill('SIGTERM');
  } catch {
    // already gone
  }
  setTimeout(() => {
    if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
  }, 3000);
}

async function start() {
  nodeBin = nodeBin || findNode();
  if (!nodeBin) {
    status('needs Node 20+: brew install node');
    return;
  }
  if (!fs.existsSync(path.join(ROOT, 'node_modules'))) {
    status(`run "npm install" once in ${ROOT}`);
    return;
  }
  if (want.mode === 0 && !crowdKey()) {
    status('Online needs the .crowd-key file (see README), or switch to Local');
    return;
  }
  status('starting ...');
  if (want.mode === 1 && !kids.relay?.proc) {
    if (await answers(`http://127.0.0.1:${RELAY_PORT}/api/state`)) {
      log('[relay] already running outside Live: using it');
      (kids.relay = kids.relay || { restarts: [] }).adopted = true;
    } else startKid('relay', []);
  }
  if (!kids.bridge?.proc) {
    if (await answers(`http://127.0.0.1:${PANEL_PORT}/state`)) {
      log('[bridge] already running outside Live (Terminal?): using it. Stop it there to run it from here.');
      (kids.bridge = kids.bridge || { restarts: [] }).adopted = true;
    } else startKid('bridge', (process.env.CROWD_BRIDGE_FLAGS || '').split(' ').filter(Boolean));
  }
}

function stop() {
  stopKid('bridge');
  stopKid('relay');
  for (const k of Object.values(kids)) k.adopted = false;
  say('lamp', 'relay', 0);
  say('lamp', 'bridge', 0);
  say('lamp', 'online', 0);
  say('voting', 0);
  say('running', 0);
  say('axes', 64, 64, 64, 64, 64); // the crowd lets go: macros sit where your hand put them
  status('off');
}

async function restart() {
  stop();
  await new Promise((r) => setTimeout(r, 1000));
  if (want.power) await start();
}

// --- the bridge's state, once a second ----------------------------------------

async function post(route, body) {
  try {
    const res = await fetch(`http://127.0.0.1:${PANEL_PORT}/${route}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

let polling = false;
let synced = false; // the device's knobs were sent to this bridge
setInterval(async () => {
  if (!want.power || polling) return;
  polling = true;
  try {
    const relayUp = want.mode === 1 ? await answers(`http://127.0.0.1:${RELAY_PORT}/api/state`) : true;
    if (want.mode === 1) say('lamp', 'relay', relayUp ? 1 : 0);
    let s = null;
    try {
      const res = await fetch(`http://127.0.0.1:${PANEL_PORT}/state`, { signal: AbortSignal.timeout(800) });
      s = res.ok ? await res.json() : null;
    } catch {
      s = null;
    }
    say('lamp', 'bridge', s ? 1 : 0);
    if (!s) {
      synced = false;
      if (lastStatus !== 'off' && !/keeps stopping|needs|run "npm|Online needs/.test(lastStatus)) status('starting ...');
      return;
    }
    if (!synced) {
      synced = true;
      if (typeof want.amount === 'number') await post('conductor', { amount: want.amount / 100 });
      if (typeof want.conductor === 'boolean') await post('conductor', { run: want.conductor });
    }
    say('lamp', 'online', s.connected ? 1 : 0);
    say('voting', s.voting || 0);
    say('axes', ...(s.axes || []).map((a) => Math.round(a.out ?? 64)));
    say('running', s.conductor?.running ? 1 : 0);
    say('section', String(s.conductor?.section ?? '-'));
    if (s.connected) status(`${s.voting || 0} ${s.voting === 1 ? 'phone' : 'phones'} voting · ${phoneUrl().replace(/^https?:\/\//, '')}`);
    else status(s.error ? `votes: ${s.error}` : 'waiting for the vote server ...');
  } finally {
    polling = false;
  }
}, POLL_MS);

// --- from the patch -------------------------------------------------------------

Max.addHandler('power', async (v) => {
  want.power = Number(v) > 0;
  if (want.power) await start();
  else stop();
});

Max.addHandler('mode', async (v) => {
  const mode = Number(v) > 0 ? 1 : 0;
  if (mode === want.mode) return;
  want.mode = mode;
  log(`mode: ${mode ? 'Local (this laptop)' : `Online (${ONLINE_URL})`}`);
  synced = false;
  if (want.power) await restart();
});

Max.addHandler('conductor', async (v) => {
  want.conductor = Number(v) > 0;
  if (want.power) await post('conductor', { run: want.conductor });
});

Max.addHandler('amount', async (v) => {
  want.amount = Math.max(0, Math.min(100, Number(v) || 0));
  if (want.power) await post('conductor', { amount: want.amount / 100 });
});

Max.addHandler('open', (what) => {
  const url = what === 'phones' ? phoneUrl() : `http://localhost:${PANEL_PORT}`;
  spawn('open', [url], { stdio: 'ignore', detached: true }).unref();
});

for (const sig of ['SIGINT', 'SIGTERM', 'exit']) process.on(sig, () => {
  want.power = false;
  for (const k of Object.values(kids)) k.proc?.kill('SIGTERM');
  if (sig !== 'exit') process.exit(0);
});

log(`Crowd Control Host: repo ${ROOT}`);
say('ready');
status('off');
