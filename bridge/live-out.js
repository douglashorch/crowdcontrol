// The performer's moves -> Live, over AbletonOSC's nested commands. Also
// reads the artist's own settings before the performer starts (the "home"
// the set comes back to) and can put them back afterwards.
import { readFile } from 'node:fs/promises';
import { saveFile } from './savefile.js';
import { openOsc, f } from './osc.js';
import { CONDUCTOR_HUB, locate, allKeys, fromRaw, DRUM_PARTS, SYNTH_PARTS, TRACKS } from '../shared/live.js';

const PAGE = 60; // parameters per nested/params answer

const TRACKS_MS = 10000;
export function liveOut({ log = console.log, homeFile, pitchOut = null, onMute = null, pitches = true, tracksMs = TRACKS_MS }) {
  // pitchOut(part, lane, raw): the lane Pitch goes out as MIDI on his own
  // mappings (shared/drums.js), not over OSC. Sent only when it changes, so
  // his own knob keeps what he sets until the performer asks for a new sound.
  const pitchSent = new Map();
  const osc = openOsc();
  let tracks = null; // name -> index
  let tracksAt = 0; // when Live gave them
  let pending = new Map(); // "track|path" -> { track, path, sets: Map(index -> value) }
  let flushing = false;
  // Knobs a macro drives are LOCKED in Live: writing one fails, and Live's
  // OSC server then drops the rest of that message and handles nothing more
  // until its next 100 ms tick. (Found 2026-12-04: the four Pitch macros of
  // each drum rack were locked, so a new groove's Clock and Fills for lanes
  // 2-4 never arrived: House kept the breakbeat's lanes.) So the bridge
  // looks every 15 s which knobs are locked and leaves those out.
  const locks = new Map(); // "track|path" -> Set(index)
  const silent = new Map(); // "track|path" -> looks in a row with no answer
  let lockNote = '';
  async function readLocks() {
    const groups = new Map();
    for (const key of allKeys()) {
      const loc = locate(key, 0);
      if (!loc) continue;
      const path = loc.path ?? String(loc.device ?? 0);
      const id = `${loc.track}|${path}`;
      if (!groups.has(id)) groups.set(id, { track: loc.track, path, keys: new Map() });
      groups.get(id).keys.set(loc.index, key);
    }
    const names = [];
    for (const [id, g] of groups) {
      // a device that is not in this set (his V2.2 has no Polymath) never
      // answers: after 3 looks ask again only every 20th (5 minutes)
      const missed = silent.get(id) ?? 0;
      if (missed >= 3 && missed % 20) {
        silent.set(id, missed + 1);
        continue;
      }
      try {
        const t = await trackIndex(g.track);
        const found = new Set();
        let answered = true;
        for (const start of new Set([...g.keys.keys()].map((i) => Math.floor(i / PAGE) * PAGE))) {
          const answer = await osc.ask('/live/xcelon/nested/params', [t, g.path, start], 1500);
          if (!answer) {
            answered = false;
            break;
          }
          for (const line of answer.slice(1)) {
            const [i, , , , , state] = String(line).split('|');
            if (state === 'LOCKED' && g.keys.has(Number(i))) found.add(Number(i));
          }
        }
        silent.set(id, answered ? 0 : missed + 1);
        if (answered) locks.set(id, found); // no answer: keep what we knew
        for (const i of locks.get(id) ?? []) if (!(pitchOut && g.keys.get(i).startsWith('pitch.'))) names.push(g.keys.get(i));
      } catch {
        // Live is away: try again next time
      }
    }
    const note = names.sort().join(', ');
    if (note !== lockNote) {
      lockNote = note;
      log(note ? `[live] ${names.length} knobs are driven by a macro in Live, so I cannot move them and leave them alone: ${note}` : '[live] no knob I move is locked by a macro');
    }
  }
  const isLocked = (key) => {
    const loc = locate(key, 0);
    return !!loc && !!locks.get(`${loc.track}|${loc.path ?? String(loc.device ?? 0)}`)?.has(loc.index);
  };
  setTimeout(readLocks, 500).unref();
  setInterval(readLocks, 15000).unref();

  // The names are read again every 10 s: he adds and moves tracks while the
  // bridge runs, and an old list finds no new track, or the wrong one. That
  // read runs on the side: no move waits for it. No answer: the last list stays.
  let reading = null;
  const readTracks = () =>
    (reading ??= osc.ask('/live/song/get/track_names').then((names) => {
      tracksAt = Date.now();
      if (!names) return;
      const got = {};
      names.forEach((n, i) => {
        if (!(n in got)) got[n] = i;
      });
      tracks = got;
    }).finally(() => (reading = null)));
  async function trackIndex(name) {
    if (!tracks) await readTracks();
    else if (Date.now() - tracksAt > tracksMs) readTracks().catch(() => {});
    if (!tracks) throw new Error('Live did not answer on OSC port 11000 (is AbletonOSC loaded?)');
    if (!(name in tracks)) throw new Error(`no track named "${name}" in the open set`);
    return tracks[name];
  }

  // Live's tempo: the drummer sets a program's tempo; 'home' puts back the
  // tempo Live had before the first change.
  let tempoHome = null;
  async function tempo(value) {
    try {
      if (value === 'home') {
        if (tempoHome !== null) {
          osc.send('/live/song/set/tempo', [f(tempoHome)]);
          log(`[live] tempo back to ${tempoHome}`);
        }
        tempoHome = null;
        return;
      }
      if (tempoHome === null) {
        const now = await osc.ask('/live/song/get/tempo');
        tempoHome = Number(now?.[0]);
        if (!Number.isFinite(tempoHome)) tempoHome = null;
      }
      osc.send('/live/song/set/tempo', [f(Number(value))]);
      log(`[live] tempo ${value}${tempoHome !== null ? ` (was ${tempoHome})` : ''}`);
    } catch (err) {
      log(`[live] tempo: ${err.message}`);
    }
  }

  // Knobs that reach Chronology through a macro. Chronology can hold another
  // value inside than its knob shows (measured 2026-12-04: the knobs said
  // 8 steps, 100 %, 2 hits; the kick lane played scattered 16ths at about
  // 35 %). Writing the value the macro already has changes nothing in Live,
  // so Chronology never hears it. On a new groove each of these goes out a
  // hair off first (0.3 of a macro step: Chronology rounds, the pattern is
  // the same, tested) and exact 150 ms later: two real changes, and
  // Chronology takes the value.
  const NUDGED = new Set(['trig', 'reset', 'clock', 'fills', 'shiftall']);
  const NUDGE = 0.3;
  const NUDGE_MS = 150;
  const exact = new Map(); // key -> the value to land on when its nudge is over

  // Moves made in the same moment go out as one setmany per device.
  const mine = new Map(); // key -> the raw value the conductor last sent
  const seen = new Map(); // key -> the raw value Live holds: as last read (about once a second while it plays), or as last sent
  // STOP (his ask 2026-12-12: his stuff plays on, the conductor's stops):
  // a control goes back to its value from START only where Live still holds
  // the conductor's value. A control he changed since (a Selfie he recalled
  // while the conductor played) is his and stays.
  // only = just these controls (STOP in layers: one drum track at a time);
  // what could not be read stays in `mine`, so the last call takes it back.
  // still() = false once a new START has the drums: a late answer from Live
  // then changes nothing.
  async function takeBack(before, only = () => true, still = () => true) {
    if (!still()) return;
    clearTimeout(checkAt); // the groove is over: nothing of it goes out again
    for (const key of [...exact.keys()]) if (only(key)) exact.delete(key);
    const now = await readAll((k) => k in before && only(k));
    if (!still()) return;
    const back = {};
    for (const [key, sent] of mine) {
      if (!only(key)) continue;
      if (!(key in before) || !(key in now)) continue;
      if (Math.abs(Number(now[key]) - Number(sent)) <= Math.max(NUDGE * 1.5, 1e-3)) back[key] = before[key];
    }
    for (const key of [...mine.keys()]) if (only(key)) mine.delete(key);
    if (Object.keys(back).length) await restore(back);
    log(`[live] STOP: ${Object.keys(back).length} controls back to your values from START; the rest were yours already`);
  }

  // Did Live take the new groove? A knob or mute that got lost leaves a lane
  // of the old groove inside the new one. 1.2 s after a groove goes out, read
  // the drums and send again what differs, up to 3 times. Only values the
  // conductor has not moved since count.
  let checkAt = null;
  function checkSoon(tries = 3) {
    clearTimeout(checkAt);
    checkAt = setTimeout(async () => {
      const sent = new Map(mine);
      let now;
      try {
        now = await readAll((k) => sent.has(k));
      } catch {
        if (tries > 1) checkSoon(tries - 1); // Live is busy: look again
        return;
      }
      const lost = [...sent].filter(([k, v]) => k in now && mine.get(k) === v && !exact.has(k) && !isLocked(k) && Math.abs(Number(now[k]) - Number(v)) > 0.5);
      if (!lost.length) return;
      log(`[live] ${lost.length} drum controls did not arrive, sent again: ${lost.map(([k]) => k).join(', ')}`);
      for (const [k, v] of lost) queueRaw(k, v);
      if (tries > 1) checkSoon(tries - 1);
    }, 1200);
    checkAt.unref?.();
  }
  function queueRaw(key, raw) {
    if (key.startsWith('hub.') && !CONDUCTOR_HUB) return; // the last door to Live: no Hub port passes, whoever asks
    const loc = locate(key, 0);
    const path = loc.path ?? String(loc.device ?? 0);
    const id = `${loc.track}|${path}`;
    if (!pending.has(id)) pending.set(id, { track: loc.track, path, sets: new Map() });
    pending.get(id).sets.set(loc.index, raw);
    if (!flushing) {
      flushing = true;
      queueMicrotask(flush);
    }
  }

  function move(key, value, { fresh = false } = {}) {
    if (key === 'tempo') return tempo(value);
    if (fresh) checkSoon();
    const loc = locate(key, value);
    if (!loc) return log(`[live] unknown key ${key}`);
    const kind = key.split('.')[0];
    if (kind === 'pitch' && !pitches) return; // the sounds are his alone (shared/drums.js CONDUCTOR_PITCH)
    if (kind === 'hub' && !CONDUCTOR_HUB) return; // his Hub ports stay as he programmed them
    if (NUDGED.has(kind)) {
      if (exact.has(key)) return void exact.set(key, value); // a nudge is under way: it lands on the newest value
      // The nudge exists because a write of the value Live already holds
      // changes nothing. A value that differs from Live's is a real change
      // by itself, so it goes out once (his CPU spikes at a switch,
      // 2026-12-12: 44 controls went out twice, 150 ms apart, and Chronology
      // worked out each pattern twice). Live's value unknown = nudge, as before.
      const held = seen.get(key);
      if (fresh && (held === undefined || Math.abs(held - loc.value) < 0.5)) {
        exact.set(key, value);
        setTimeout(() => {
          if (!exact.has(key)) return; // STOP came in between
          const v = exact.get(key);
          exact.delete(key);
          move(key, v);
        }, NUDGE_MS);
        loc.value = loc.value >= NUDGE ? loc.value - NUDGE : loc.value + NUDGE;
      }
    }
    if (pitchOut && key.startsWith('pitch.')) {
      if (fresh) pitchSent.delete(key); // a new groove: send the sound again (its 1, 0, value run is a real change too)
      if (pitchSent.get(key) === loc.value) return;
      pitchSent.set(key, loc.value);
      const [, part, lane] = key.split('.');
      return pitchOut(part, Number(lane), loc.value);
    }
    seen.set(key, loc.value); // Live holds it from now on, until a read says otherwise
    mine.set(key, loc.value); // the conductor's last value for this control (STOP takes back only these)
    queueRaw(key, loc.value);
  }

  async function flush() {
    const batch = pending;
    pending = new Map();
    flushing = false;
    for (const { track, path, sets } of batch.values()) {
      try {
        const t = await trackIndex(track);
        const locked = locks.get(`${track}|${path}`);
        const args = [t, path];
        for (const [i, v] of sets) if (!locked?.has(i)) args.push(i, f(v));
        if (args.length > 2) osc.send('/live/xcelon/nested/setmany', args);
      } catch (err) {
        tracks = null; // tracks may have moved: look them up again next time
        log(`[live] ${err.message}`);
      }
    }
  }

  // Every performer key's raw value, as Live has it now.
  async function readAll(only = () => true) {
    const groups = new Map(); // "track|path" -> { track, path, keys: [[key, index]] }
    for (const key of allKeys().filter(only)) {
      const loc = locate(key, 0);
      const path = loc.path ?? String(loc.device ?? 0);
      const id = `${loc.track}|${path}`;
      if (!groups.has(id)) groups.set(id, { track: loc.track, path, keys: [] });
      groups.get(id).keys.push([key, loc.index]);
    }
    const raw = {};
    for (const { track, path, keys } of groups.values()) {
      const t = await trackIndex(track);
      const need = new Set(keys.map(([, i]) => Math.floor(i / PAGE) * PAGE));
      const values = {};
      for (const start of need) {
        const answer = await osc.ask('/live/xcelon/nested/params', [t, path, start], 2000);
        if (!answer) throw new Error(`no answer reading ${track} ${path}`);
        for (const line of answer.slice(1)) {
          const [i, , v] = String(line).split('|');
          values[Number(i)] = Number(v);
        }
      }
      for (const [key, i] of keys) if (Number.isFinite(values[i])) raw[key] = values[i];
    }
    for (const [key, v] of Object.entries(raw)) if (!exact.has(key)) seen.set(key, v);
    return raw;
  }

  // Raw values -> the performer's home (his drum patterns and melodies).
  function homeFrom(raw) {
    const v = (key) => fromRaw(key, raw[key]);
    const home = { drums: {}, synths: {} };
    for (const p of DRUM_PARTS) {
      home.drums[p] = {
        clock: [1, 2, 3, 4].map((l) => v(`clock.${p}.${l}`)),
        fills: [1, 2, 3, 4].map((l) => v(`fills.${p}.${l}`)),
        swing: raw[`swing.${p}`] ?? 0,
        pitch: [1, 2, 3, 4].map((l) => (raw[`pitch.${p}.${l}`] === undefined ? null : v(`pitch.${p}.${l}`))),
      };
      if (home.drums[p].pitch.includes(null)) delete home.drums[p].pitch; // the performer falls back to its defaults
    }
    for (const s of SYNTH_PARTS) {
      home.synths[s] = [1, 2, 3, 4].map((q) => ({
        oct: v(`poly.${s}.${q}.oct`),
        shift: v(`poly.${s}.${q}.shift`),
        steps: v(`poly.${s}.${q}.steps`),
        dur: v(`poly.${s}.${q}.dur`),
        interval: v(`poly.${s}.${q}.interval`),
      }));
    }
    return home;
  }

  // Read his settings, keep them on disk, return the home. The file is only
  // written when it does not exist yet or `fresh` is set, so a second start
  // in the middle of a set does not save the performer's own moves as his.
  // have = the drum values just read (START): new controls missing from the
  // file are taken from there. START never waits for a second read (2026-12-22:
  // one new control made every START read all of Live, over 30 s of nothing).
  async function snapshot({ fresh = false, have = null } = {}) {
    let raw = null;
    if (!fresh) raw = await readFile(homeFile, 'utf8').then(JSON.parse).catch(() => null);
    // controls the performer did not touch when the file was saved: add them,
    // so restore() puts them back too
    const missing = raw ? allKeys().filter((k) => !(k in raw)) : [];
    const found = missing.filter((k) => Number.isFinite(have?.[k]));
    if (found.length) {
      for (const k of found) raw[k] = have[k];
      await saveFile(homeFile, JSON.stringify(raw, null, 1));
      log(`[live] added ${found.length} controls to your saved settings in ${homeFile}`);
    }
    if (!raw) {
      raw = await readAll();
      await saveFile(homeFile, JSON.stringify(raw, null, 1));
      log(`[live] saved your settings (${Object.keys(raw).length} controls) to ${homeFile}`);
    }
    return homeFrom(raw);
  }

  // Put his saved settings back: raw values straight to Live.
  // (given = the values read when START was pressed: STOP puts those back)
  async function restore(given = null) {
    const raw = given ?? JSON.parse(await readFile(homeFile, 'utf8'));
    const byGroup = new Map();
    for (const [key, value] of Object.entries(raw)) {
      if (!pitches && key.startsWith('pitch.')) continue;
      if (!CONDUCTOR_HUB && key.startsWith('hub.')) continue;
      if (key.startsWith('mute.')) onMute?.(key.split('.')[1], Number(key.split('.')[2]), Number(value) >= 0.5);
      const loc = locate(key, 0);
      if (!loc) continue;
      const path = loc.path ?? String(loc.device ?? 0);
      const id = `${loc.track}|${path}`;
      if (!byGroup.has(id)) byGroup.set(id, { track: loc.track, path, args: [] });
      if (locks.get(id)?.has(loc.index)) continue; // a macro holds it: Live would drop the rest of the message
      byGroup.get(id).args.push(loc.index, f(value));
    }
    for (const { track, path, args } of byGroup.values()) {
      if (args.length) osc.send('/live/xcelon/nested/setmany', [await trackIndex(track), path, ...args]);
    }
    log(`[live] put your settings back (${Object.keys(raw).length} controls)`);
  }

  // The drums as they are now (a Selfie preset he recalled), as musical
  // values: { 'fills.kick.1': 3, 'mute.snare.2': true, ... }.
  // No Polymath control, "polyport." neither: a set without Polymath never
  // answers for those, and one missing answer throws the whole read away and
  // holds every other question for 2 s (found 2026-12-23: this read had failed
  // each time, about 5 times a minute, while the conductor played).
  async function readDrums() {
    const raw = await readAll((k) => !k.startsWith('poly'));
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, fromRaw(k, v)]));
  }

  return { isLocked, move, snapshot, restore, takeBack, readAll, readDrums, ask: osc.ask, askMany: osc.askMany, send: osc.send, trackIndex };
}

export { TRACKS };
