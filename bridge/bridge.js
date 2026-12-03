// Bridge: runs on the laptop next to Ableton. Once a second it sends the
// relay where the song is and takes the audience's votes (relay/api.js); the
// conductor turns the votes into small steps at each phrase line, scaled by
// the artist's Crowd amount. The room's steps also move the crowd macros
// (shaper.js -> MIDI CC on the virtual port "Crowd Control"). Also serves
// the artist panel.
//
//   RELAY_URL   relay address: http://localhost:8080 (default) or the Vercel URL
//   CROWD_KEY   key the relay expects, if it has one
//   PANEL_PORT  artist panel port (default 4747, localhost only)
//   --dry-run   print CCs instead of opening a MIDI port
//   --hold-axes start with the crowd axes paused; drum commands still go out
//
// The conductor (conductor/) plays the set in bars. It follows Live's MIDI
// clock on the virtual input "Crowd Control Clock" (Live: Preferences > Link,
// Tempo & MIDI > Output "Crowd Control Clock" > Sync on), or a stand-in clock
// at a fixed tempo. Panel endpoints: GET /conductor, POST /conductor
// {run, soft, bpm, amount}, POST /steer {words}, POST /plan {energy, mode, ...}.

import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AXES, MIDI_CHANNEL } from '../shared/axes.js';
import { DRUM_CHANNEL, muteCC, fillsCC } from '../shared/drums.js';
import { SYNTH_CHANNEL, synthCC } from '../shared/synths.js';
import { BarClock } from '../conductor/clock.js';
import { SoftClock } from '../conductor/softclock.js';
import { Conductor } from '../conductor/conductor.js';
import { Shaper, defaultSettings } from './shaper.js';
import { liveOut } from './live-out.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SETTINGS_FILE = path.join(HERE, '..', 'bridge-settings.json');
const HOME_FILE = path.join(HERE, '..', 'bridge-home.json'); // his own settings, read from Live before the performer plays
const PORT_NAME = 'Crowd Control';
const CLOCK_PORT_NAME = 'Crowd Control Clock';
const TICK_MS = 50;
const POLL_MS = 1000;

// `cc` sends on the crowd channel; `ccOn` sends on any channel (the drum
// controls the Beatstep shares, see shared/drums.js).
async function openMidi(dryRun) {
  if (dryRun) {
    const ccOn = (ch, n, v) => console.log(`ch ${ch} CC ${n} = ${v}`);
    return { cc: (n, v) => ccOn(MIDI_CHANNEL, n, v), ccOn, onClock: () => {}, label: 'dry run (no MIDI)' };
  }
  let midi;
  try {
    midi = await import('@julusian/midi');
  } catch (err) {
    throw new Error(`MIDI library failed to load (${err.message}). Run "npm install", or use --dry-run.`);
  }
  const out = new midi.Output();
  out.openVirtualPort(PORT_NAME);
  const ccOn = (ch, n, v) => out.sendMessage([0xb0 | (ch - 1), n, v]);
  // Live sends its clock here when Sync is on for this port.
  const clockIn = new midi.Input();
  clockIn.ignoreTypes(true, false, true);
  clockIn.openVirtualPort(CLOCK_PORT_NAME);
  const onClock = (fn) => clockIn.on('message', (_dt, msg) => fn(msg));
  return { cc: (n, v) => ccOn(MIDI_CHANNEL, n, v), ccOn, onClock, label: `MIDI port "${PORT_NAME}", channel ${MIDI_CHANNEL}` };
}

async function loadSettings() {
  const settings = defaultSettings(AXES);
  try {
    const saved = JSON.parse(await readFile(SETTINGS_FILE, 'utf8'));
    if (typeof saved.glide === 'number') settings.glide = saved.glide;
    if (typeof saved.crowdAmount === 'number') settings.crowdAmount = saved.crowdAmount;
    for (const a of AXES) Object.assign(settings.axes[a.id], saved.axes?.[a.id]);
  } catch {
    // first run, or unreadable file: defaults
  }
  return settings;
}

const readBody = (req) =>
  new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => (data += c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch {
        resolve({});
      }
    });
  });

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  const relayUrl = (process.env.RELAY_URL ?? 'http://localhost:8080').replace(/^ws/, 'http').replace(/\/$/, '');
  const key = (process.env.CROWD_KEY ?? '').trim();
  const panelPort = Number(process.env.PANEL_PORT ?? 4747);

  const midi = await openMidi(dryRun);
  const settings = await loadSettings();
  // --hold-axes: start with the crowd axes paused (as in mapping mode), so
  // only drum commands reach Live until the panel switches mapping off.
  if (process.argv.includes('--hold-axes')) settings.mapping = true;
  const shaper = new Shaper(AXES, settings);
  const status = { connected: false, voting: 0, votes: {} }; // votes: totals since the bridge started
  const save = () => writeFile(SETTINGS_FILE, JSON.stringify({ glide: settings.glide, crowdAmount: conductor.amount, axes: settings.axes }, null, 2)).catch(() => {});

  // --- conductor: plays the set; its moves reach Live over OSC ---
  const live = liveOut({ homeFile: HOME_FILE });
  const conductor = new Conductor({
    log: (line) => console.log(`[conductor] ${line}`),
    send: (m) => {
      if (m.type === 'live') live.move(m.key, m.value);
    },
  });
  if (typeof settings.crowdAmount === 'number') conductor.amount = settings.crowdAmount;

  // --- relay: send where the song is, take the votes ---
  let polling = false;
  setInterval(async () => {
    if (polling) return;
    polling = true;
    try {
      const res = await fetch(`${relayUrl}/api/bridge`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ music: conductor.music() }),
        signal: AbortSignal.timeout(4000),
      });
      if (res.status === 401) throw new Error('the relay rejected the key: check CROWD_KEY');
      if (!res.ok) throw new Error(`relay answered ${res.status}`);
      const { votes, voting } = await res.json();
      if (!status.connected) console.log(`Connected to relay ${relayUrl}`);
      status.connected = true;
      status.voting = voting;
      conductor.addVotes(votes);
      for (const [id, n] of Object.entries(votes ?? {})) status.votes[id] = (status.votes[id] ?? 0) + n;
    } catch (err) {
      if (status.connected || !status.error) console.log(`Relay ${relayUrl}: ${err.message}. Retrying...`);
      status.connected = false;
      status.error = err.message;
    } finally {
      polling = false;
    }
  }, POLL_MS);

  // --- output loop ---
  setInterval(() => {
    shaper.setCrowd(conductor.crowdMacros()); // the room's steps, gliding
    for (const c of shaper.tick(TICK_MS / 1000)) midi.cc(c.cc, c.value);
  }, TICK_MS);

  // --- artist panel ---
  const state = () => ({
    ...status,
    midi: midi.label,
    channel: MIDI_CHANNEL,
    glide: settings.glide,
    mapping: settings.mapping,
    conductor: { ...conductor.state(), history: undefined, clock: clockState() },
    axes: AXES.map((a) => ({
      ...a,
      ...settings.axes[a.id],
      crowd: shaper.crowd[a.id],
      out: shaper.out[a.id],
    })),
  });

  const actions = {
    axis({ id, influence, min, max, freeze }) {
      const s = settings.axes[id];
      if (!s) return;
      if (typeof influence === 'number') s.influence = influence;
      if (typeof min === 'number') s.min = min;
      if (typeof max === 'number') s.max = max;
      if (typeof freeze === 'boolean') s.freeze = freeze;
      save();
    },
    glide({ seconds }) {
      if (typeof seconds === 'number') settings.glide = Math.max(0, seconds);
      save();
    },
    mapping({ on }) {
      settings.mapping = !!on;
      if (!on) shaper.forgetSent();
    },
    // Send one axis's CC on its own so Live's MIDI map mode can learn it.
    learn({ id }) {
      const a = AXES.find((x) => x.id === id);
      if (!a) return;
      const v = Math.round(shaper.out[id] * 127);
      midi.cc(a.cc, v === 127 ? 126 : v + 1);
      midi.cc(a.cc, v);
    },
    // Forget the room's steps and votes: crowd macros glide back to centre.
    reset() {
      conductor.crowdSteps = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0 };
      conductor.pressure = {};
      conductor.votes = {};
    },
    // Drum lanes, on the Beatstep's own mappings: { part, lane, mute } and/or
    // { part, lane, fills }. The Beatstep overrides whenever it is touched.
    drum({ part, lane, mute, fills }) {
      const m = typeof mute === 'boolean' ? muteCC(part, Number(lane), mute) : null;
      const f = fills !== undefined ? fillsCC(part, Number(lane), Number(fills)) : null;
      for (const c of [m, f]) if (c) midi.ccOn(DRUM_CHANNEL, c.cc, c.value);
    },
    // Polymath on Bass / Lead / Cine: { part, control, value }, see shared/synths.js.
    synth({ part, control, value }) {
      const c = synthCC(part, control, value);
      if (c) midi.ccOn(SYNTH_CHANNEL, c.cc, c.value);
    },
  };

  // --- clock ---
  const clock = new BarClock({
    onTick: (pos) => conductor.onTick(pos),
    onStart: (pos) => console.log(`[clock] start at bar ${pos.bar}`),
    onStop: (pos) => console.log(`[clock] stop at bar ${pos.bar}`),
  });
  const softClock = new SoftClock(clock);
  let liveClockSeen = false;
  const clockState = () => ({ ...clock.position(), playing: clock.playing, source: liveClockSeen ? 'Live' : softClock.running ? 'stand-in' : 'none' });
  midi.onClock((msg) => {
    if (!liveClockSeen) {
      liveClockSeen = true;
      if (softClock.running) softClock.stop();
      console.log(`[clock] Live's clock is arriving on "${CLOCK_PORT_NAME}"`);
    }
    clock.handle(msg);
  });
  Object.assign(actions, {
    // { run: true|false, soft: true, bpm: 129, amount: 0..1 }. soft = stand-in
    // clock when Live sends none; amount = how much the room's votes move the song.
    conductor({ run, soft, bpm, amount }) {
      if (typeof amount === 'number') {
        conductor.amount = Math.max(0, Math.min(1, amount));
        save();
      }
      if (run === false) {
        conductor.stop();
        softClock.stop();
      } else if (run) {
        // Read his settings first (once; kept in bridge-home.json), so the
        // set grows out of his own patterns and melodies.
        return live
          .snapshot()
          .then((home) => conductor.setHome(home))
          .catch((err) => console.log(`[live] could not read your settings (${err.message}); playing from the built-in copy`))
          .then(() => {
            conductor.start();
            if (soft && !liveClockSeen) softClock.start(Number(bpm) || 129);
          });
      }
    },
    // Put his own settings back (the ones read before the performer started).
    restore() {
      conductor.stop();
      return live.restore().catch((err) => console.log(`[live] restore failed: ${err.message}`));
    },
    // Read his settings again (after he changes his own patterns by hand).
    rehome() {
      return live
        .snapshot({ fresh: true })
        .then((home) => conductor.setHome(home))
        .catch((err) => console.log(`[live] could not read your settings: ${err.message}`));
    },
    steer({ words }) {
      if (typeof words === 'string' && words.trim()) conductor.steer(words);
    },
    plan(fields) {
      conductor.plan(fields ?? {});
    },
  });

  http
    .createServer(async (req, res) => {
      if (req.method === 'GET' && req.url === '/conductor') {
        const body = { ...conductor.state(), clock: clockState() };
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      } else if (req.method === 'GET' && req.url === '/state') {
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state()));
      } else if (req.method === 'POST' && actions[req.url.slice(1)]) {
        await actions[req.url.slice(1)](await readBody(req));
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(state()));
      } else if (req.method === 'GET' && req.url === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(await readFile(path.join(HERE, 'panel', 'index.html')));
      } else {
        res.writeHead(404).end();
      }
    })
    .listen(panelPort, '127.0.0.1');

  console.log(`Output: ${midi.label}`);
  console.log(`Artist panel: http://localhost:${panelPort}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
