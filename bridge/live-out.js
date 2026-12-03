// The performer's moves -> Live, over AbletonOSC's nested commands. Also
// reads the artist's own settings before the performer starts (the "home"
// the set comes back to) and can put them back afterwards.
import { readFile, writeFile } from 'node:fs/promises';
import { openOsc, f } from './osc.js';
import { locate, allKeys, fromRaw, DRUM_PARTS, SYNTH_PARTS, TRACKS } from '../shared/live.js';

const PAGE = 60; // parameters per nested/params answer

export function liveOut({ log = console.log, homeFile }) {
  const osc = openOsc();
  let tracks = null; // name -> index
  let pending = new Map(); // "track|path" -> { track, path, sets: Map(index -> value) }
  let flushing = false;

  async function trackIndex(name) {
    if (!tracks) {
      const names = await osc.ask('/live/song/get/track_names');
      if (!names) throw new Error('Live did not answer on OSC port 11000 (is AbletonOSC loaded?)');
      tracks = {};
      names.forEach((n, i) => {
        if (!(n in tracks)) tracks[n] = i;
      });
    }
    if (!(name in tracks)) throw new Error(`no track named "${name}" in the open set`);
    return tracks[name];
  }

  // Moves made in the same moment go out as one setmany per device.
  function move(key, value) {
    const loc = locate(key, value);
    if (!loc) return log(`[live] unknown key ${key}`);
    const path = loc.path ?? String(loc.device ?? 0);
    const id = `${loc.track}|${path}`;
    if (!pending.has(id)) pending.set(id, { track: loc.track, path, sets: new Map() });
    pending.get(id).sets.set(loc.index, loc.value);
    if (!flushing) {
      flushing = true;
      queueMicrotask(flush);
    }
  }

  async function flush() {
    const batch = pending;
    pending = new Map();
    flushing = false;
    for (const { track, path, sets } of batch.values()) {
      try {
        const t = await trackIndex(track);
        const args = [t, path];
        for (const [i, v] of sets) args.push(i, f(v));
        osc.send('/live/xcelon/nested/setmany', args);
      } catch (err) {
        tracks = null; // tracks may have moved: look them up again next time
        log(`[live] ${err.message}`);
      }
    }
  }

  // Every performer key's raw value, as Live has it now.
  async function readAll() {
    const groups = new Map(); // "track|path" -> { track, path, keys: [[key, index]] }
    for (const key of allKeys()) {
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
      };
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
  async function snapshot({ fresh = false } = {}) {
    let raw = null;
    if (!fresh) raw = await readFile(homeFile, 'utf8').then(JSON.parse).catch(() => null);
    if (!raw) {
      raw = await readAll();
      await writeFile(homeFile, JSON.stringify(raw, null, 1));
      log(`[live] saved your settings (${Object.keys(raw).length} controls) to ${homeFile}`);
    }
    return homeFrom(raw);
  }

  // Put his saved settings back: raw values straight to Live.
  async function restore() {
    const raw = JSON.parse(await readFile(homeFile, 'utf8'));
    const byGroup = new Map();
    for (const [key, value] of Object.entries(raw)) {
      const loc = locate(key, 0);
      if (!loc) continue;
      const path = loc.path ?? String(loc.device ?? 0);
      const id = `${loc.track}|${path}`;
      if (!byGroup.has(id)) byGroup.set(id, { track: loc.track, path, args: [] });
      byGroup.get(id).args.push(loc.index, f(value));
    }
    for (const { track, path, args } of byGroup.values()) {
      osc.send('/live/xcelon/nested/setmany', [await trackIndex(track), path, ...args]);
    }
    log(`[live] put your settings back (${Object.keys(raw).length} controls)`);
  }

  return { move, snapshot, restore, readAll };
}

export { TRACKS };
