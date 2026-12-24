// His Crowd Melody Chronology (2026-12-23): the melodies' own clock, a rack
// named "Crowd Melody" on the CHRONOLOGY track. The conductor says which
// rhythm each lane plays (conductor/melodylanes.js); this turns the knobs.
//
// A knob that a rack macro drives is LOCKED in Live, so each control goes out
// where it can move: on the Chronology itself, or on the rack macro with the
// same name. The Hub letters are read from its Output Ports, never written.
// Trigger 100 and Swing 0 while it plays: one lost hit would put a melody one
// note out of place. STOP puts his own values back.
import { f } from './osc.js';
import { clockRaw, fillsRaw, trigRaw, resetRaw, resetIndex } from '../shared/live.js';

const NAME = /^crowd melody$/i;
const NUDGE_MS = 150;
const parse = (answer) => (answer ?? []).slice(1).map((r) => {
  const [i, name, v, , , state] = String(r).split('|');
  return { i: Number(i), name, v: Number(v), locked: state === 'LOCKED' };
});

export function melodyChrono({ live, track, log = console.log, onChange = () => {}, onLate = () => {} }) {
  let at = null; // { t, rack, dev, letters, ctl: { key: { path, index, raw } } }
  let home = null; // his values from START: key -> raw
  let playing = false;
  const sent = new Map(); // key -> raw
  const tries = new Map(); // key -> times in a row it did not stay

  async function read(paths) {
    const t = await live.trackIndex(track);
    const rack = parse(await live.ask('/live/xcelon/nested/params', [t, paths.rack, 0]));
    const dev = parse(await live.ask('/live/xcelon/nested/params', [t, paths.dev, 0]));
    if (!rack.length || !dev.length) return null;
    const ctl = {};
    const raws = { clock: clockRaw, fills: fillsRaw };
    const place = (key, name, viaMacro, last = false) => {
      const own = last ? dev.filter((p) => p.name === name).pop() : dev.find((p) => p.name === name); // two controls are called Reset: the interval is the last
      const macro = rack.find((p) => p.name === name);
      if (own && !own.locked) ctl[key] = { path: paths.dev, index: own.i, v: own.v, raw: key === 'reset' ? resetIndex : key.startsWith('clock') ? (n) => 16 - n : null };
      else if (macro && !macro.locked && viaMacro) ctl[key] = { path: paths.rack, index: macro.i, v: macro.v, raw: viaMacro };
    };
    for (const l of [1, 2, 3, 4]) {
      place(`clock.${l}`, `Clock ${l}`, raws.clock);
      place(`fills.${l}`, `Fills ${l}`, raws.fills);
      place(`steps.${l}`, `Steps ${l}`, null);
      place(`shift.${l}`, `Shift ${l}`, null);
      place(`mute.${l}`, `Mute ${l}`, null);
      place(`mode.${l}`, `Mode ${l}`, null);
    }
    place('trig', 'Trig Chance', trigRaw);
    place('reset', 'Reset', resetRaw, true);
    place('main', 'Main Clock', null);
    place('swing', 'Swing', null);
    const letters = [1, 2, 3, 4].map((l) => dev.find((p) => p.name === `Output Port ${l}`)?.v).map((v) => (v >= 1 && v <= 26 ? String.fromCharCode(64 + v) : null));
    return { t, ...paths, letters, ctl };
  }

  // Is it in the set? (again every 20 s: he may move it, or open another set)
  async function resolve() {
    try {
      const t = await live.trackIndex(track);
      const tree = await live.ask('/live/xcelon/nested/tree', [t]);
      if (!tree) return at; // Live is busy: as it was
      const rows = tree.map(String).map((l) => [l.slice(0, l.indexOf(' ')), l.slice(l.indexOf(' ') + 1)]);
      const rack = rows.find(([, n]) => NAME.test(n))?.[0];
      const dev = rack && rows.find(([p, n]) => p.startsWith(`${rack}/`) && /^chronology/i.test(n))?.[0];
      const was = at?.letters.join('');
      const now = dev ? await read({ rack, dev }) : null;
      if (dev && !now) return at;
      const missing = now ? ['clock.1', 'fills.1', 'steps.1', 'shift.1', 'mute.1', 'trig', 'reset', 'main'].filter((k) => !now.ctl[k]) : [];
      const ok = now && now.letters.every(Boolean) && new Set(now.letters).size === 4 && !missing.length;
      if (now && !ok && was !== undefined) log(`[melody clock] Crowd Melody Chronology found, but I cannot use it: ${missing.join(', ') || 'its lanes need four different Hub letters'}`);
      at = ok ? now : null;
      if (at?.letters.join('') !== was) {
        log(at ? `[melody clock] your Crowd Melody Chronology clocks the melodies: lanes ${at.letters.join(' ')}` : '[melody clock] no Crowd Melody Chronology: the melodies follow the drum lanes');
        onChange(at ? { letters: [...at.letters] } : null);
      }
    } catch {
      // Live is away: next time
    }
    return at;
  }

  // values: { key: musical value }
  function put(values, { nudge = false } = {}) {
    if (!at) return;
    const groups = new Map();
    const add = (map, key, raw) => {
      const c = at.ctl[key];
      if (!c) return;
      if (!map.has(c.path)) map.set(c.path, []);
      map.get(c.path).push(c.index, f(raw));
    };
    const off = new Map();
    for (const [key, value] of Object.entries(values)) {
      const c = at.ctl[key];
      if (!c) continue;
      const raw = c.raw ? c.raw(value) : value;
      sent.set(key, raw);
      add(groups, key, raw);
      if (nudge && c.path === at.rack) add(off, key, raw >= 0.3 ? raw - 0.3 : raw + 0.3); // a macro that already holds the value is not heard by Chronology (live-out.js)
    }
    const go = (map) => {
      for (const [path, args] of map) if (at) live.send('/live/xcelon/nested/setmany', [at.t, path, ...args]);
    };
    if (off.size) {
      go(off);
      setTimeout(() => playing && go(groups), NUDGE_MS);
    } else go(groups);
  }

  // START: remember his values, then a clock that never misses.
  async function start() {
    const now = at && (await read({ rack: at.rack, dev: at.dev }).catch(() => null));
    if (now) at = now;
    if (!at) return;
    if (!playing) home = Object.fromEntries(Object.entries(at.ctl).map(([k, c]) => [k, c.v]));
    playing = true;
    tries.clear();
    put({ main: 0, reset: 'bar', trig: 100, swing: 0, ...Object.fromEntries([1, 2, 3, 4].flatMap((l) => [[`mute.${l}`, 0], [`mode.${l}`, 0]])) }, { nudge: true });
    const late = Object.values(waiting);
    waiting = {};
    for (const m of late) lane(m);
    if (late.length) onLate(); // the melodies count again on the next bar
  }
  // One lane's rhythm: shift 0-7 is the knob's 1-8.
  let first = new Set();
  let waiting = {}; // lanes asked for while START still reads his values: they go out after it
  function lane(m) {
    if (!playing) return void (waiting[m.lane] = m);
    const { lane: l, steps, clock, fills, shift } = m;
    const nudge = !first.has(l);
    first.add(l);
    put({ [`steps.${l}`]: steps, [`clock.${l}`]: clock, [`fills.${l}`]: fills, [`shift.${l}`]: shift + 1 }, { nudge });
  }
  // STOP: his values from START.
  function stop() {
    waiting = {};
    if (!playing) return;
    playing = false;
    first = new Set();
    if (at && home) {
      const groups = new Map();
      for (const [key, raw] of Object.entries(home)) {
        const c = at.ctl[key];
        if (!c || !sent.has(key)) continue;
        if (!groups.has(c.path)) groups.set(c.path, []);
        groups.get(c.path).push(c.index, f(raw));
      }
      for (const [path, args] of groups) live.send('/live/xcelon/nested/setmany', [at.t, path, ...args]);
    }
    sent.clear();
    home = null;
  }
  // A Selfie recall turns these knobs too: put the rhythm back. True = it had moved.
  async function check() {
    if (!playing || !at) return false;
    const before = new Map(sent);
    const now = await read({ rack: at.rack, dev: at.dev }).catch(() => null);
    if (!now || !playing) return false;
    const off = [...before].filter(([k, v]) => sent.get(k) === v && now.ctl[k] && Math.abs(now.ctl[k].v - v) > 0.5);
    for (const k of [...tries.keys()]) if (!off.some(([x]) => x === k)) tries.delete(k);
    for (const [k] of off) tries.set(k, (tries.get(k) ?? 0) + 1);
    const lost = off.filter(([k]) => tries.get(k) <= 3); // something else holds it: no tug of war
    const gaveUp = off.filter(([k]) => tries.get(k) === 4);
    if (gaveUp.length) log(`[melody clock] ${gaveUp.map(([k]) => k).join(', ')} will not stay where I set it: left alone`);
    if (!lost.length) return false;
    const groups = new Map();
    for (const [k, v] of lost) {
      const c = now.ctl[k];
      if (!groups.has(c.path)) groups.set(c.path, []);
      groups.get(c.path).push(c.index, f(v));
    }
    for (const [path, args] of groups) live.send('/live/xcelon/nested/setmany', [now.t, path, ...args]);
    log(`[melody clock] ${lost.length} knobs had moved (a Selfie preset?), set again: ${lost.map(([k]) => k).join(', ')}`);
    return true;
  }
  return { resolve, start, lane, stop, check, get found() { return !!at; }, state: () => (at ? { letters: [...at.letters] } : null) };
}
