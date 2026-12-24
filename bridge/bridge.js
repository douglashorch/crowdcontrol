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
//   --no-macro-sync  do not move macros to match their knobs after a Selfie recall
//   --live-notes  play the melodies as live MIDI notes, not into the Crowd Melody devices
//
// The conductor (conductor/) plays the set in bars. It follows Live's MIDI
// clock on the virtual input "Crowd Control Clock" (Live: Preferences > Link,
// Tempo & MIDI > Output "Crowd Control Clock" > Sync on), or a stand-in clock
// at a fixed tempo. Panel endpoints: GET /conductor, POST /conductor
// {run, soft, bpm, amount}, POST /steer {words}, POST /plan {energy, mode, ...}.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { saveFile, readList } from './savefile.js';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AXES, MIDI_CHANNEL } from '../shared/axes.js';
import { TRACKS, DRUM_PARTS } from '../shared/live.js';
import { DRUM_CHANNEL, muteCC, fillsCC, CONDUCTOR_PITCH, PITCH_CHANNEL, pitchCC } from '../shared/drums.js';
import { SYNTH_CHANNEL, synthCC } from '../shared/synths.js';
import { BarClock } from '../conductor/clock.js';
import { SoftClock } from '../conductor/softclock.js';
import { Conductor } from '../conductor/conductor.js';
import { Shaper, defaultSettings } from './shaper.js';
import { REACTION, FADE, stepOf } from '../shared/crowdknobs.js';
import { liveOut } from './live-out.js';
import { startTouchOsc, saveVerdict } from './touchosc.js';
import { knobsFromLive } from '../conductor/drummer.js';
import { startMacroSync } from './macro-sync.js';
import { polyWrite, loadBank, crowdMelody } from './polywrite.js';
import { Favorites } from '../conductor/favorites.js';
import { crowdFx } from './crowd-fx.js';
import { WayOut, drumOf } from '../conductor/layers.js';
import { crowdTrigger } from './crowd-trigger.js';
import { melodyChrono } from './melody-chrono.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VERDICT_FILE = path.join(HERE, '..', 'lab-verdicts.jsonl'); // his keep / kill on the drum lab ideas
const SETTINGS_FILE = path.join(HERE, '..', 'bridge-settings.json');
const LOW_FILE = path.join(HERE, '..', 'bridge-clips.json'); // the Triggers turned down while his own clip plays: { track: { home, sent } }
const ASLEEP_FILE = path.join(HERE, '..', 'bridge-asleep.json'); // the Crowd Melody parts the bridge switched off when it stopped
const HOME_FILE = path.join(HERE, '..', 'bridge-home.json'); // his own settings, read from Live before the performer plays
const SET_DIR = path.join(HERE, '..', 'FM-CrowdControl_V1_1 Project'); // his saved sets: the macro links are read from the newest
const MACRO_MAP_FILE = path.join(HERE, '..', 'macro-map.json'); // those links, kept so a restart need not read the set again
const POLY_BANK_FILE = path.join(HERE, '..', 'sets', 'poly-bank.json'); // Scaler phrases for the Polymath player (tools/poly_bank.py)
const PORT_NAME = 'Crowd Control';
const CLOCK_PORT_NAME = 'Crowd Control Clock';
const TICK_MS = 50;
const POLL_MS = 1000;

// `cc` sends on the crowd channel; `ccOn` sends on any channel (the drum
// controls the Beatstep shares, see shared/drums.js).
async function openMidi(dryRun) {
  if (dryRun) {
    const ccOn = (ch, n, v) => console.log(`ch ${ch} CC ${n} = ${v}`);
    const note = (ch, n, v) => v && console.log(`ch ${ch} note ${n} vel ${v}`);
    return { cc: (n, v) => ccOn(MIDI_CHANNEL, n, v), ccOn, note, onClock: () => {}, label: 'dry run (no MIDI)' };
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
  // The melody player's notes (lead ch 13, cine ch 14, bass ch 11). Velocity 0 = note off.
  const note = (ch, n, v) => out.sendMessage(v ? [0x90 | (ch - 1), n, v] : [0x80 | (ch - 1), n, 0]);
  // The Beatstep's own lights (his ask 2026-12-12: "so that it shows up on
  // my Beat Step: what's muted and what's playing"). A lane mute goes to
  // Live on the Beatstep's mapping; the same message also goes to the
  // Beatstep itself, so its pad shows the lane's state. Sent to the hardware
  // only: nothing new is mapped in Live. Looked for again every 20 s (it may
  // be plugged in later).
  let beat = null;
  const findBeat = () => {
    if (beat) return;
    try {
      const o = new midi.Output();
      for (let k = 0; k < o.getPortCount(); k++) {
        if (/beatstep/i.test(o.getPortName(k))) {
          o.openPort(k);
          beat = o;
          console.log(`[beatstep] lights: sending lane mutes to "${o.getPortName(k)}"`);
          return;
        }
      }
      o.closePort?.();
    } catch (err) {
      console.log(`[beatstep] ${err.message}`);
    }
  };
  findBeat();
  setInterval(findBeat, 20000).unref();
  const toBeat = (ch, n, v) => {
    try {
      beat?.sendMessage([0xb0 | (ch - 1), n, v]);
    } catch {
      beat = null; // unplugged: look for it again
    }
  };
  // Live sends its clock here when Sync is on for this port.
  const clockIn = new midi.Input();
  clockIn.ignoreTypes(true, false, true);
  clockIn.openVirtualPort(CLOCK_PORT_NAME);
  const onClock = (fn) => clockIn.on('message', (_dt, msg) => fn(msg));
  return { cc: (n, v) => ccOn(MIDI_CHANNEL, n, v), ccOn, toBeat, note, onClock, label: `MIDI port "${PORT_NAME}", channel ${MIDI_CHANNEL} (melody notes: lead 13, cine 14, bass 11)` };
}

async function loadSettings() {
  const settings = defaultSettings(AXES);
  try {
    const saved = JSON.parse(await readFile(SETTINGS_FILE, 'utf8'));
    if (typeof saved.glide === 'number') settings.glide = saved.glide;
    if (typeof saved.crowdAmount === 'number') settings.crowdAmount = saved.crowdAmount;
    if (typeof saved.quickTaps === 'boolean') settings.quickTaps = saved.quickTaps;
    for (const k of ['master', 'taps', 'fade']) if (typeof saved[k] === 'number') settings[k] = saved[k];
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
  const saveNow = () => saveFile(SETTINGS_FILE, JSON.stringify({ glide: settings.glide, crowdAmount: conductor.amount, quickTaps: conductor.quick, master: conductor.master, taps: conductor.taps, fade: conductor.fade, axes: settings.axes }, null, 2)).catch(() => {});
  // a knob being turned sends many values: write the file once it rests
  let saving = null;
  const save = () => {
    clearTimeout(saving);
    saving = setTimeout(saveNow, 400);
  };

  // --- conductor: plays the set; its moves reach Live over OSC ---
  const live = liveOut({
    homeFile: HOME_FILE,
    pitches: CONDUCTOR_PITCH, // off: his MIDI alone picks the drum sounds
    onMute: (part, lane, muted) => {
      const c = muteCC(part, lane, muted); // STOP put his mutes back: the Beatstep's pads show them again
      if (c) midi.toBeat?.(DRUM_CHANNEL, c.cc, c.value);
    },
    // lane Pitch: on his own MIDI mappings (channel 1, CC 32-47), the way his knobs turn it
    pitchOut: (part, lane, raw) => {
      const c = pitchCC(part, lane, raw);
      if (!c) return;
      // Live's MIDI takeover ("Value Scaling") moves a knob by a share of the
      // jump, so one message lands off target (85 gave 64, measured). A knob
      // that is run to the bottom is in step with the control again: 1, 0,
      // then the value lands exactly. All three go out in the same instant.
      midi.ccOn(PITCH_CHANNEL, c.cc, 1);
      midi.ccOn(PITCH_CHANNEL, c.cc, 0);
      if (c.value > 0) midi.ccOn(PITCH_CHANNEL, c.cc, c.value);
    },
  });
  const grids = polyWrite({ dryRun, log: (line) => console.log(line) });
  const melodyDevice = crowdMelody({ dryRun, log: (line) => console.log(line) });
  let chrono = null; // his Crowd Melody Chronology (melody-chrono.js)
  const conductor = new Conductor({
    log: (line) => console.log(`[conductor] ${line}`),
    send: (m) => {
      if (m.type === 'live') live.move(m.key, m.value, { fresh: m.fresh });
      else if (m.type === 'drumMute') {
        // a lane on or off, on the pulse: his Beatstep's own mapping takes
        // 5 ms (OSC up to 100 ms, measured); OSC follows so Live ends up
        // right even where a mapping is missing
        const c = muteCC(m.part, m.lane, m.mute);
        if (c) midi.ccOn(DRUM_CHANNEL, c.cc, c.value);
        if (c) midi.toBeat?.(DRUM_CHANNEL, c.cc, c.value); // the Beatstep's pad shows it
        live.move(m.key, m.mute);
      } else if (m.type === 'note') midi.note(m.ch, m.note, m.vel);
      else if (m.type === 'allNotesOff') midi.ccOn(m.ch, 123, 0);
      else if (m.type === 'grid') grids.grid(m.part, m.seq, m.cells);
      else if (m.type === 'melody') melodyDevice.write(m);
      else if (m.type === 'melodyLane') chrono?.lane(m);
      else if (m.type === 'melodyClock') melodyDevice.clock(m.part, m.clock);
      else if (m.type === 'scale' && !dryRun) live.send('/live/song/set/scale_name', [m.name]); // Tone moves Live's scale (tone.js)
    },
  });
  conductor.poly.bank = loadBank(POLY_BANK_FILE);
  conductor.scaler.bank = loadBank(path.join(HERE, '..', 'sets', 'scaler-bank.json')); // tools/scaler_bank.py
  {
    // leads he kept ("keep lead"), saved next to the set so they come back next time
    const KEPT = path.join(HERE, '..', 'sets', 'kept-leads.json');
    conductor.scaler.kept = loadBank(KEPT)?.kept ?? [];
    conductor.scaler.store = { save: (kept) => saveFile(KEPT, JSON.stringify({ about: 'leads kept with "keep lead"; "lead N" brings one back', kept }, null, 1)).catch((e) => console.log('[lead] could not save kept leads: ' + e.message)) };
  }
  {
    // LIKE / DISLIKE / FAVORITE: the melody bank, saved next to the set (favorites.js)
    const FAVS = path.join(HERE, '..', 'sets', 'melody-favorites.json');
    conductor.scaler.favorites = new Favorites({
      store: { save: (data) => saveFile(FAVS, JSON.stringify(data, null, 1)).catch((e) => console.log('[favorites] could not save: ' + e.message)) },
    }).load(loadBank(FAVS));
    const fv = conductor.scaler.favorites;
    console.log(`[favorites] ${fv.liked.length} liked, ${fv.banned.length} banned`);
  }
  // The melodies go into the Crowd Melody devices on bass, lead and cine
  // (the Scaler player in device mode), from the start: a restart used to
  // fall back to live notes, and "new melody" then left the grids alone.
  // --live-notes keeps the old live-note melody player.
  if (conductor.scaler.ready && !process.argv.includes('--live-notes')) {
    conductor.steer('scaler on');
    conductor.steer('device lead');
  }
  console.log(conductor.poly.ready ? '[poly] phrase bank loaded: Polymath player ready (POST /poly {"on":true})' : '[poly] no phrase bank: run python3 tools/poly_bank.py');
  if (typeof settings.crowdAmount === 'number') conductor.amount = settings.crowdAmount;
  if (typeof settings.quickTaps === 'boolean') conductor.quick = settings.quickTaps;
  for (const k of ['master', 'taps', 'fade']) if (typeof settings[k] === 'number') conductor[k] = settings[k];
  // one limit per mood: the Host's knob, the iPad's and the panel's influence are the same number
  for (const a of AXES) Object.defineProperty(conductor.limits, a.id, { enumerable: true, get: () => settings.axes[a.id].influence });
  conductor.isHeld = (id) => !!settings.axes[id]?.freeze; // FREEZE holds the whole mood: no tap and no fade moves it
  // the eight knobs as the Host shows them: percent, or the step in the list
  const knobs = () => ({
    crowd: Math.round(conductor.master * 100),
    reaction: stepOf(REACTION, conductor.taps),
    fade: stepOf(FADE, conductor.fade),
    ...Object.fromEntries(AXES.map((a) => [a.id, Math.round(settings.axes[a.id].influence * 100)])),
  });

  // --- the set's key: read Live's global key (root + scale) about once a
  // second, so the melody, cine and bass follow every key change. Reading
  // only: nothing is changed in Live.
  if (!process.argv.includes('--no-key')) {
    let asking = false;
    let heard = false;
    setInterval(async () => {
      if (asking) return;
      asking = true;
      try {
        const root = await live.ask('/live/song/get/root_note', [], 800);
        const scale = root && (await live.ask('/live/song/get/scale_name', [], 800));
        if (root && scale) {
          if (!heard) console.log(`[key] reading Live's key: ${root[0]} ${scale[0]}`);
          heard = true;
          conductor.liveKey(root[0], scale[0]);
        }
      } finally {
        asking = false;
      }
    }, 1000).unref();
  }

  // --- the drum lanes as Live holds them: a Selfie recall (or his hand) can
  // stop the lane that clocks the Crowd Melody devices without the drummer
  // knowing. Read the four Chronology devices about once a second while the
  // conductor plays; the conductor moves the devices to a lane that runs.
  // Reading only: nothing is changed in Live by the read.
  if (!dryRun) {
    let reading = false;
    setInterval(async () => {
      if (reading || !conductor.running) return;
      reading = true;
      try {
        conductor.liveDrums(await live.readDrums());
      } catch {
        // no answer this time: try again next second
      } finally {
        reading = false;
      }
    }, 1000).unref();
  }

  // --- Live's launch quantization (the transport bar's menu): groove pads
  // wait for it, like clips. Read about once a second; reading only.
  {
    let asking = false;
    setInterval(async () => {
      if (asking) return;
      asking = true;
      try {
        const q = await live.ask('/live/song/get/clip_trigger_quantization', [], 800);
        if (q) conductor.setQuantization(q[0]);
      } finally {
        asking = false;
      }
    }, 1000).unref();
  }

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

  // --- the crowd's effect macros (the front macros of each track's Crowd FX rack, sets/crowd-fx.json) ---
  // the moves pull them too (conductor/band.js); his hand wins
  const fx = crowdFx({
    live,
    load: () => loadBank(path.join(HERE, '..', 'sets', 'crowd-fx.json')),
    out: () => shaper.out,
    moves: () => conductor.fxPulls(),
    style: () => conductor.fxStyle(), // the variation's own sound (sounds.js)
    interpreted: () => conductor.fxInterpreted(), // tracks whose macros the room no longer turns directly (gestures.js)
  });
  conductor.crowdFx = fx;
  if (!dryRun) conductor.canDrift = () => ![1, 2, 3, 4].some((l) => live.isLocked(`steps.perc.${l}`) || live.isLocked(`shift.perc.${l}`)) && !live.isLocked('reset.perc');
  if (!dryRun) conductor.shiftLocked = () => DRUM_PARTS.filter((p) => live.isLocked(`shift.${p}.1`)); // his V4 racks: one Shift macro for all drums
  if (!dryRun) {
    setTimeout(() => fx.resolveAll(), 1500).unref?.();
    setInterval(() => fx.resolveAll(), 20000).unref?.();
  }

  // --- the Crowd Melody Trigger knobs, shared with his hand (crowd-trigger.js) ---
  // Off with the Host (his ask 2026-12-11): the Crowd Melody devices the
  // bridge switched off come back on when the conductor starts.
  const asleep = new Set(await readList(ASLEEP_FILE));
  const saveAsleep = (list) => saveFile(ASLEEP_FILE, JSON.stringify(list) + '\n').catch(() => {});
  const trig = crowdTrigger({
    live,
    asleep,
    onWake: saveAsleep,
    skip: [TRACKS.chronology, ...DRUM_PARTS.map((p) => TRACKS[p])], // no melody device there, and their racks are big
    low: loadBank(LOW_FILE) ?? {},
    onLow: (list) => saveFile(LOW_FILE, JSON.stringify(list) + '\n').catch(() => {}),
  });
  conductor.trigger = trig;
  if (!dryRun) {
    chrono = melodyChrono({ live, track: TRACKS.chronology, onLate: () => conductor.melodyClock.lose(), onChange: (at) => {
      const tell = () => conductor.setMelodyClock(at?.letters ?? null);
      if (at && conductor.running) chrono.start().finally(tell); // it appeared while the conductor plays: his values first
      else tell();
    } });
    setTimeout(() => chrono.resolve(), 1500).unref?.();
    setInterval(() => chrono.resolve(), 20000).unref?.();
    let looking = false;
    setInterval(async () => {
      if (looking || !conductor.running) return;
      looking = true;
      if (await chrono.check().catch(() => false)) conductor.melodyClock.lose(); // hits may be missing: count again
      looking = false;
    }, 2000).unref?.();
    setInterval(() => (conductor.scaler.has = { ...Object.fromEntries(['acid', 'sub', 'keys', 'amb', 'fx'].map((p) => [p, trig.has(p)])), muted: trig.muted() }), 1000).unref?.();
  }
  if (!dryRun) {
    setTimeout(() => trig.resolve(), 2500).unref?.();
    setInterval(() => trig.resolve(), 20000).unref?.();
    let reading = false;
    setInterval(async () => {
      if (reading) return;
      reading = true;
      try {
        await trig.poll();
        await trig.pollClips(); // his own clips on the melody tracks
        await fx.poll();
      } finally {
        reading = false;
      }
    }, 1000).unref?.();
  }

  // --- output loop ---
  setInterval(() => {
    shaper.setCrowd(conductor.crowdMacros()); // the room's steps, gliding
    for (const c of shaper.tick(TICK_MS / 1000)) midi.cc(c.cc, c.value);
    if (!dryRun) {
      const band = conductor.band();
      fx.tick({ bar: (conductor.running ? conductor.nowBar : conductor.bar) ?? conductor.scaler.lastBar ?? null }); // his hand's 8 still bars count with the conductor off too
      const o = shaper.out ?? {};
      trig.tick({ playing: conductor.running || wayOut.active, leaving: wayOut.active, awake: wayOut.active ? wayOut.awake : conductor.awakeParts(), bar: conductor.scaler.lastBar, songs: conductor.scaler.songs, crowd: ((o.energy ?? 0.5) + (o.complexity ?? 0.5)) / 2, fade: conductor.scaler.evolveFade(), move: band?.trig ?? {}, frozen: !!conductor.frozen, thick: conductor.thick ?? 0 });
    }
  }, TICK_MS);

  // --- artist panel ---
  let starting = null; // a START that is still reading his settings: { } (STOP drops it)
  // Code saved after this bridge started is not playing yet (2026-12-22: he
  // tested new drums on a bridge that still ran the old ones).
  const bornAt = Date.now();
  const codeIsOld = () => {
    try {
      return ['bridge', 'conductor', 'shared'].some((d) => readdirSync(path.join(HERE, '..', d)).some((f) => f.endsWith('.js') && statSync(path.join(HERE, '..', d, f)).mtimeMs > bornAt));
    } catch {
      return false;
    }
  };
  let saidOld = false;
  setInterval(() => {
    const old = codeIsOld();
    if (old && !saidOld) console.log('[bridge] NEW CODE IS WAITING: turn the Host off and on to load it');
    status.oldCode = old;
    saidOld = old;
  }, 5000).unref();
  const state = () => ({
    ...status,
    starting: !!starting || !!status.ending, // between two states: the Host does not take this for his wish
    midi: midi.label,
    channel: MIDI_CHANNEL,
    knobs: knobs(),
    glide: settings.glide,
    mapping: settings.mapping,
    drumNotes, // do the drum tracks hear the fills? { ok, deaf: [track (its input)] }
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
      if (m) midi.toBeat?.(DRUM_CHANNEL, m.cc, m.value); // the pad shows it
    },
    // One lane's sound: { part, lane, value 0-3 }, sent like his own Pitch knob.
    pitch({ part, lane, value }) {
      live.move(`pitch.${part}.${Number(lane)}`, Number(value));
    },
    // Polymath on Bass / Lead / Cine: { part, control, value }, see shared/synths.js.
    synth({ part, control, value }) {
      const c = synthCC(part, control, value);
      if (c) midi.ccOn(SYNTH_CHANNEL, c.cc, c.value);
    },
  };

  // --- clock ---
  const clock = new BarClock({
    // an error in one bar must not end the bridge in the middle of a set
    onTick: (pos) => {
      try {
        conductor.onTick(pos);
        wayOut.tick(pos);
      } catch (err) {
        console.log(`[conductor] bar ${pos.bar}: ${err.stack ?? err.message}`);
      }
    },
    onStart: (pos) => {
      conductor.resume(pos);
      console.log(`[clock] start at bar ${pos.bar}`);
    },
    onStop: (pos) => {
      conductor.allOff(); // no melody note left hanging when Live stops
      console.log(`[clock] stop at bar ${pos.bar}`);
    },
  });
  conductor.songPlays = () => clock.playing;
  const softClock = new SoftClock(clock);
  let liveClockSeen = false;
  let joining = false;
  const clockState = () => ({ ...clock.position(), playing: clock.playing, source: liveClockSeen ? 'Live' : softClock.running ? 'stand-in' : 'none' });
  midi.onClock((msg) => {
    if (!liveClockSeen) {
      liveClockSeen = true;
      if (softClock.running) softClock.stop();
      console.log(`[clock] Live's clock is arriving on "${CLOCK_PORT_NAME}"`);
    }
    // Pulses but no Start seen: Live was already playing when the bridge
    // started. Ask Live where the song is and join there.
    if (msg[0] === 0xf8 && !clock.playing && !joining) {
      joining = true;
      live
        .ask('/live/song/get/current_song_time')
        .then((a) => {
          if (a && !clock.playing) {
            clock.join(Number(a[0]));
            console.log(`[clock] joined Live already playing, at bar ${clock.position().bar}`);
          }
        })
        .finally(() => setTimeout(() => (joining = false), 2000));
    }
    clock.handle(msg);
  });
  // STOP in layers (conductor/layers.js): the conductor is off at once, and what
  // it left in Live goes back to his in turn, over about 4 bars.
  // One after the other, never closer than 300 ms: when Live is slow to answer,
  // the steps must not pile up and leave together.
  let round = 0; // a new START makes the steps still waiting void
  let line = Promise.resolve();
  let owed = false; // a STOP is not finished: some of his values are not back yet
  const wayOut = new WayOut({
    playing: () => clock.playing,
    step: ({ melody, drum }, last) => {
      if (melody) return conductor.silence(melody); // its devices go off with the next trig.tick
      if (!beforeStart) return;
      // the last one takes everything that is left, also what Live was too busy to answer for
      const [before, mine] = [beforeStart, round];
      line = line
        .then(() => live.takeBack(before, last ? undefined : (k) => drumOf(k) === drum, () => mine === round))
        .then(() => last && mine === round && (owed = false))
        .catch((err) => console.log(`[live] ${drum}: restore failed: ${err.message}`))
        .then(() => mine === round && new Promise((r) => setTimeout(r, 300)));
    },
    done: () => {
      chrono?.stop();
      console.log('[conductor] STOP: everything is out');
    },
  });
  conductor.layered = true; // START the same way
  let beforeStart = null; // his raw settings in Live, read when START was pressed

  // --- do the drum tracks hear the notes? Fills, rolls, drops and builds are
  // live notes on port "Crowd Control", channels 5-8 (drumnotes.js). A drum
  // track whose "MIDI From" is something else plays none of them, and a Fill
  // is then only the groove dropping out (found 2026-12-12: the play set had
  // "No Input" on all four). Read every 20 s; reading only.
  const DRUM_IN = { kick: 'Ch. 5', snare: 'Ch. 6', cymbals: 'Ch. 7', perc: 'Ch. 8' };
  const drumNotes = { ok: null, deaf: [] }; // ok null = not read yet
  async function checkDrumIns() {
    const deaf = [];
    for (const [part, ch] of Object.entries(DRUM_IN)) {
      const t = await live.trackIndex(TRACKS[part]);
      const type = await live.ask('/live/track/get/input_routing_type', [t], 1500);
      const chan = await live.ask('/live/track/get/input_routing_channel', [t], 1500);
      if (!type || !chan) return; // no answer: keep what is known
      if (String(type[1]) !== PORT_NAME || String(chan[1]) !== ch) deaf.push(`${TRACKS[part]} (${type[1]}${chan[1] ? ` ${chan[1]}` : ''})`);
    }
    if (deaf.join() !== drumNotes.deaf.join() || drumNotes.ok === null) console.log(deaf.length ? `[drum notes] these tracks do not hear the fills: ${deaf.join(', ')}` : '[drum notes] all four drum tracks hear the fills');
    drumNotes.deaf = deaf;
    drumNotes.ok = deaf.length === 0;
  }
  if (!dryRun) {
    setTimeout(() => checkDrumIns().catch(() => {}), 4000).unref?.();
    setInterval(() => checkDrumIns().catch(() => {}), 20000).unref?.();
  }
  // While the conductor is off, a copy of his drums every 10 s: START uses it
  // when Live is too slow to answer in time, so STOP can always put them back.
  let idleDrums = null;
  if (!dryRun || process.env.CROWD_TEST) {
    let reading = false;
    const readIdle = async () => {
      if (reading || conductor.running || starting || wayOut.active) return;
      reading = true;
      try {
        const raw = await live.readAll((k) => !k.startsWith('poly'));
        if (!conductor.running && !starting && !wayOut.active) idleDrums = raw;
      } catch {
        // no answer: the next one
      } finally {
        reading = false;
      }
    };
    setTimeout(readIdle, 3000).unref();
    setInterval(readIdle, 10000).unref();
  }
  Object.assign(actions, {
    // { run: true|false, soft: true, bpm: 129, amount: 0..1 }. soft = stand-in
    // clock when Live sends none; amount = how much the room's votes move the song.
    // The eight knobs (shared/crowdknobs.js), any of them: crowd and the
    // moods 0-100, reaction and fade the step in their list.
    knobs(k) {
      const pct = (v) => Math.max(0, Math.min(1, v / 100));
      const step = (list, v) => list[Math.max(0, Math.min(list.length - 1, Math.round(v)))];
      if (Number.isFinite(k.crowd)) conductor.master = pct(k.crowd);
      if (Number.isFinite(k.reaction)) conductor.taps = step(REACTION, k.reaction);
      if (Number.isFinite(k.fade)) conductor.fade = step(FADE, k.fade);
      for (const a of AXES) if (Number.isFinite(k[a.id])) settings.axes[a.id].influence = pct(k[a.id]);
      save();
    },
    conductor({ run, soft, bpm, amount, quick }) {
      if (typeof amount === 'number') {
        conductor.amount = Math.max(0, Math.min(1, amount));
        save();
      }
      // quick: true = every tap moves its mood now, 4 taps = all the way;
      // false = the 8-bar votes scaled by the amount
      if (typeof quick === 'boolean') {
        conductor.quick = quick;
        save();
      }
      if (run === false) {
        // Only what the conductor did is undone, and only when it played:
        // a STOP while it is off touches nothing (a Selfie he recalled stays).
        if (wayOut.active) return; // on its way out already
        const was = conductor.running || owed;
        starting = null; // a START still reading must not play after this STOP
        conductor.stop();
        softClock.stop();
        if (!was) chrono?.stop();
        else {
          // his settings as they were when START was pressed (a Selfie he
          // had playing), not the older copy on disk; none read = nothing moved
          if (!beforeStart) console.log('[live] STOP: no copy of your settings from START; the drums stay as they are');
          owed = !!beforeStart;
          wayOut.begin();
        }
      } else if (run) {
        // Read his settings first (once; kept in bridge-home.json), so the
        // set grows out of his own patterns and melodies.
        if (starting) return; // already on its way: a second press changes nothing
        const mine = (starting = {});
        let have = null;
        wayOut.cancel();
        if (!conductor.running) round += 1;
        const again = conductor.running || owed; // owed = START in the middle of a STOP: what Live holds is half the conductor's, so his copy from before stays
        if (!again) beforeStart = null;
        const fresh = again
          ? Promise.resolve() // a second START in the middle of a set: what plays is the conductor's, not his
          : live
              .readAll((k) => !k.startsWith('poly')) // the drums only: the same quick read as every second while it plays (all controls took over 30 s, 2026-12-12, and START looked dead)
              .then((raw) => {
                // too late = the conductor plays already: these are its values, not his
                if (starting === mine) have = beforeStart = raw;
              })
              .catch((err) => console.log(`[live] could not read your settings before START (${err.message})`));
        return Promise.race([fresh, new Promise((r) => setTimeout(r, 3000))])
          .then(() => Promise.race([live.snapshot({ have }), new Promise((_, no) => setTimeout(() => no(new Error('Live is slow')), 3000))]))
          .then((home) => starting === mine && conductor.setHome(home))
          .catch((err) => console.log(`[live] could not read your settings (${err.message}); playing from the built-in copy`))
          .then(async () => {
            if (starting !== mine) return; // STOP came in between
            starting = null;
            if (!again && !beforeStart) beforeStart = idleDrums;
            await Promise.race([chrono?.start(), new Promise((r) => setTimeout(r, 1500))]);
            if (starting === null && !conductor.running) {
              conductor.start();
              owed = false;
            }
            if (soft && !liveClockSeen) softClock.start(Number(bpm) || 129);
          });
      }
    },
    // Point the four drum tracks at the port and their channel, monitor In
    // (a change to the open set; only on his word).
    async wiredrums() {
      for (const [part, ch] of Object.entries(DRUM_IN)) {
        const t = await live.trackIndex(TRACKS[part]);
        live.send('/live/track/set/input_routing_type', [t, PORT_NAME]);
        live.send('/live/track/set/input_routing_channel', [t, ch]);
        live.send('/live/track/set/current_monitoring_state', [t, 0]);
      }
      await new Promise((r) => setTimeout(r, 500));
      await checkDrumIns();
    },
    // FREEZE ALL, THIN, THICKEN (the iPad's PATTERNS row)
    freeze() {
      return conductor.freeze();
    },
    thicken(d) {
      return conductor.thicken(d);
    },
    // CROWD TO NEUTRAL: the room's moods walk back to the centre over 8 bars.
    neutral(bars = 8) {
      conductor.neutral(bars);
    },
    // Put his own settings back (the ones read before the performer started).
    restore() {
      wayOut.cancel();
      owed = false;
      round += 1;
      conductor.stop();
      chrono?.stop();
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
      if (typeof words === 'string' && words.trim()) return saveVerdict(VERDICT_FILE, conductor.steer(words).verdict);
    },
    // "Yours": read the drums as they are now (a Selfie preset he recalled)
    // and let the drummer evolve them.
    async yours() {
      // read now (what Selfie just recalled); start at Live's next launch point
      const v = await live.readDrums();
      conductor.queueLaunch(() => conductor.performer.startYours(knobsFromLive(v)), 'Yours');
      console.log('[conductor] groove: Yours (read the four Chronology devices)');
    },
    plan(fields) {
      conductor.plan(fields ?? {});
    },
    // Move one control now: { key: 'poly.lead.1.off1', value: 50 } (keys: shared/live.js).
    set({ key, value } = {}) {
      if (typeof key === 'string') live.move(key, value);
    },
    // The Polymath player: { on: true|false } and/or { renew: true } (new ideas next bar).
    poly({ on, renew } = {}) {
      if (typeof on === 'boolean') conductor.usePoly(on);
      if (renew) conductor.poly.renew();
    },
  });

  // --- macro sync: after a Selfie recall, move each macro to where its
  // knobs now are, so Push shows the truth (bridge/macro-sync.js). Paused
  // while the conductor plays: it writes those macros itself.
  const macros = process.argv.includes('--no-macro-sync')
    ? null
    : startMacroSync({ live, projectDir: SET_DIR, cacheFile: MACRO_MAP_FILE, paused: () => conductor.state().running || wayOut.active });
  Object.assign(actions, {
    // { on: true|false }: switch the macro sync on or off
    macroSync({ on } = {}) {
      macros?.toggle(typeof on === 'boolean' ? on : undefined);
    },
  });

  // --- TouchOSC (the Crowd Control layout on the iPad: CONTROL and CROWD pages) ---
  const pad = startTouchOsc({ addressFile: dryRun && !process.env.CROWD_TEST ? null : path.join(HERE, '..', 'bridge-ipad.json'), starting: () => !!starting, ending: () => wayOut.active, conductor, actions, verdictFile: VERDICT_FILE, panel: state }); // panel: the CROWD page shows what the browser panel shows

  http
    .createServer(async (req, res) => {
      if (req.method === 'GET' && req.url === '/conductor') {
        const body = { ...conductor.state(), clock: clockState(), macroSync: macros?.state() ?? null };
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
      } else if (req.method === 'GET' && req.url === '/crowdfx') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(fx.state()));
      } else if (req.method === 'GET' && req.url === '/trigger') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(trig.state()));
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

  // Quitting the bridge (the Host switched Off): end any melody note still
  // sounding, then switch the Crowd Melody devices off with it (his ask
  // 2026-12-11) and remember which, so the next start switches them on.
  // While the conductor plays it is also a full STOP: the melody grids are
  // emptied and his drum settings from START come back (his ask 2026-12-22).
  let quitting = false;
  async function quit() {
      if (quitting) return;
      quitting = true;
      status.ending = true;
      starting = null;
      const playing = conductor.running || wayOut.cancel() || owed; // in the middle of a STOP too: the rest goes back now
      conductor.start = () => {}; // a START still reading his settings must not play now
      if (playing) {
        conductor.stop();
        conductor.silence();
        chrono?.stop();
      }
      conductor.allOff();
      softClock.stop();
      pad.off();
      setTimeout(() => process.exit(0), 7000).unref?.(); // never hang (the Host kills at 9 s)
      try {
        const off = dryRun ? [] : await trig.sleep();
        if (off.length) {
          console.log(`Crowd Melody off with the Host: ${off.join(', ')}`);
          await saveFile(ASLEEP_FILE, JSON.stringify([...new Set([...asleep, ...off])]) + '\n');
        }
      } catch {
        // Live gone (quitting): nothing to switch off
      }
      try {
        if (playing && beforeStart && !dryRun) await live.takeBack(beforeStart);
      } catch (err) {
        console.log(`[live] your drum settings did not come back: ${err.message}`);
      }
      setTimeout(() => process.exit(0), 150); // let the last UDP sends leave
  }
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, quit);
  actions.quit = () => void setTimeout(quit, 50); // the Host switching off a bridge it did not start; answer first

  console.log(`Output: ${midi.label}`);
  console.log(`Artist panel: http://localhost:${panelPort}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
