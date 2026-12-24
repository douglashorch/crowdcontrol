// Every track has its own (2026-12-23): sets/crowd-fx.json names the track, the
// rack and the macros.
// The crowd's effects live in one rack per track, named "Crowd FX...", and the
// bridge turns that rack's OWN front macros (his ruling 2026-12-23: "contained
// and controlled completely inside the crowd FX rack for each instance"). The
// rack may stand on the track or sit inside another rack (DRUMS, LOW,
// SAWWAVE): it is found by name either way, and no macro of the rack around
// it is read or turned. Every tick the bridge turns each crowd macro to where
// its mood is (the shaper's output: influence, freeze and glide already in
// it), 0-127, so the knob in Live shows how far the crowd has pushed it. Which
// macro follows which mood is in sets/crowd-fx.json.
//
// Over AbletonOSC (no MIDI mapping needed): the track by name, the rack = the
// first device whose name starts with the config's "device" (no such rack:
// nothing is sent, the log says so), the macro = the rack's parameter of that
// number (0 is Device On). A macro that a rack around it still drives is
// LOCKED in Live: it is left alone and the log names it. A value goes out only
// when it changes. The track and rack are looked up again every 20 s (he may
// move devices). Every listed macro is turned whatever it is called, and only
// the listed ones.
//
// The handoff (his ruling 2026-12-10): the crowd nudges, he takes it further.
//   - His hand wins: a macro value the bridge did not send is his hand. The
//     bridge leaves that macro alone until it has been still for HOLD_BARS,
//     then carries on from his setting (the crowd moves it from there: his
//     offset stays, until "crowd fx home").
//   - The sound (conductor/sounds.js): each drum variation sets its own
//     place for every macro and moves it block by block through the cycle.
//     That place glides (STYLE_RATE) and is where the crowd starts from: 4
//     taps take the macro all the way to its end from there.
//   - The moves (conductor/band.js) pull the crowd macros on the drums' bars
//     (a build opens the filters, a breakdown filters parts out); when the
//     move ends each macro goes back to the room (plus his offset).
import { f } from './osc.js';
import { pull } from '../conductor/band.js';

export const HOLD_BARS = 8;
const RECENT_MS = 2500; // a read that matches a value sent this recently is the bridge's own
const SEND_MS = 120; // at most one send per macro this often (a sweep glides)
const DIRECT_S = 3; // seconds for the room's direct push to fade out (or back in) when the interpreter takes a track
const SNAP = 20; // a jump at least this big goes out at once (a gesture snapping back on the downbeat)
export const STYLE_RATE = 30; // the sound glides at most this far per second (0-127): a new variation eases in over a few seconds

const RACK_CLASSES = ['InstrumentGroupDevice', 'AudioEffectGroupDevice', 'MidiEffectGroupDevice', 'DrumGroupDevice'];
// The five categories (his ruling 2026-12-10) and the room's mood each one
// follows (the shaper's ids). The old mood ids still work.
const CATEGORY = { tone: 'colour', intensity: 'energy', space: 'space', motion: 'complexity', grit: 'texture' };
const MOODS = ['colour', 'energy', 'complexity', 'space', 'texture'];
const moodOf = (m) => (m.mood === undefined || m.mood === null ? null : CATEGORY[m.mood] ?? (MOODS.includes(m.mood) ? m.mood : undefined));

// AbletonOSC answers with the ids it was asked about first: drop them.
const tail = (answer, ids) => (answer ? answer.slice(ids) : null);

// One line of /live/xcelon/nested/params: "index|name|value|min|max|on or LOCKED|shown"
// (a name may hold a "|", so the fields are counted from both ends).
function line(text) {
  const m = String(text).match(/^(\d+)\|(.*)\|([^|]*)\|([^|]*)\|([^|]*)\|(on|LOCKED)\|/);
  return m && { index: Number(m[1]), name: m[2], value: Number(m[3]), max: Number(m[5]), locked: m[6] === 'LOCKED' };
}

// load() = the config again (sets/crowd-fx.json): read on every lookup, so
// an edit lands within 20 s without a restart.
export function crowdFx({ live, config = null, load = null, out, moves = () => null, style = () => null, interpreted = () => null, log = console.log, now = () => Date.now() }) {
  const build = (cfg) =>
    (cfg?.tracks ?? []).map((t) => ({
      track: t.track,
      device: t.device ?? null,
      // a macro follows a category's mood, or (no mood) rests at home for the moves
      macros: (t.macros ?? []).filter((m) => moodOf(m) !== undefined && m.macro >= 1 && m.macro <= 16).map((m) => ({ ...m, follows: moodOf(m), home: Number.isFinite(m.home) ? m.home : 64, reach: Number.isFinite(m.reach) ? m.reach : 1 })),
      found: null, // { t, d, deviceName, names: {macro: name}, max: {macro: max} }
      error: '',
    }));
  let cfgText = JSON.stringify(config ?? load?.() ?? null);
  let tracks = build(JSON.parse(cfgText));
  const sent = new Map(); // "track|macro" -> value
  const hand = new Map(); // "track|macro" -> { offset, bar, seen }: his hand
  const recent = new Map(); // "track|macro" -> [{ v, at }]: values sent lately
  const sentAt = new Map(); // "track|macro" -> time of the last send
  let bar = null;
  let moving = null; // the move's pulls this tick
  const styleNow = new Map(); // "track|macro" -> where the sound has it now (gliding)
  let styledAt = null; // time of the last glide step
  // The interpreter (his ruling 2026-12-12: the crowd does not touch the
  // knobs directly): on the tracks interpreted() names, the room's moods no
  // longer move the macros; the conductor plays the room's wish instead
  // (conductor/gestures.js). share = how much of the room's direct push is
  // left, 1 -> 0 over DIRECT_S seconds, so the handover never jumps.
  const share = new Map(); // track -> 0..1
  function reload() {
    if (!load) return;
    const got = load();
    if (!got) return; // missing or half-saved: keep what we have
    const text = JSON.stringify(got);
    if (text === cfgText) return;
    cfgText = text;
    tracks = build(JSON.parse(text));
    sent.clear();
    sentAt.clear();
    log('[crowd fx] sets/crowd-fx.json changed: read again');
  }

  // The rack is found: when it moved, everything goes out again.
  function settle(tr, was) {
    const fd = tr.found;
    if (!was || was.t !== fd.t || was.d !== fd.d || was.path !== fd.path) {
      for (const m of tr.macros) {
        sent.delete(`${tr.track}|${m.macro}`);
        sentAt.delete(`${tr.track}|${m.macro}`);
      }
      log(`[crowd fx] ${tr.track}: ${fd.deviceName}${fd.path ? ` (inside ${fd.inside})` : ''}, macros ${tr.macros.map((m) => `${m.macro} ${fd.names[m.macro] ?? '?'} <- ${m.mood ?? 'the moves'}`).join(', ')}`);
    }
    const locked = tr.macros.filter((m) => fd.locked?.has(m.macro)).map((m) => m.macro);
    const error = locked.length ? `macro ${locked.join(', ')} of ${fd.deviceName} is still driven by ${fd.inside}: unmap it there` : '';
    if (error && tr.error !== error) log(`[crowd fx] ${tr.track}: ${error}`);
    tr.error = error;
  }

  // The rack sits inside another rack: found by name in the track's tree
  // ("0/0/6 Crowd FX" = device 0, chain 0, device 6).
  async function resolveInside(tr, t, want) {
    const all = ((await live.ask('/live/xcelon/nested/tree', [t])) ?? []).map((x) => String(x).match(/^(\d+(?:\/\d+)*) (.*)$/)).filter(Boolean);
    const hit = all.find(([, path, name]) => path.includes('/') && name.toLowerCase().startsWith(want));
    if (!hit) throw new Error(`no "${tr.device}" rack on ${tr.track} yet`);
    const path = hit[1];
    const answer = await live.ask('/live/xcelon/nested/params', [t, path, 0]);
    const params = new Map((answer ?? []).map(line).filter(Boolean).map((p) => [p.index, p]));
    if (!params.size) throw new Error('Live did not answer');
    const was = tr.found;
    tr.found = {
      t,
      path,
      inside: all.find(([, p]) => p === path.split('/').slice(0, -2).join('/'))?.[2] ?? 'the rack around it',
      deviceName: hit[2],
      names: Object.fromEntries(tr.macros.map((m) => [m.macro, params.get(m.macro)?.name ?? null])),
      max: Object.fromEntries(tr.macros.map((m) => [m.macro, params.get(m.macro)?.max || 127])),
      locked: new Set(tr.macros.filter((m) => params.get(m.macro)?.locked).map((m) => m.macro)),
    };
    settle(tr, was);
  }

  async function resolve(tr) {
    try {
      const t = await live.trackIndex(tr.track);
      const names = tail(await live.ask('/live/track/get/devices/name', [t]), 1);
      const classes = tail(await live.ask('/live/track/get/devices/class_name', [t]), 1);
      if (!names || !classes) throw new Error('Live did not answer');
      let d;
      if (tr.device) {
        const want = tr.device.toLowerCase();
        d = names.findIndex((n) => String(n).toLowerCase().startsWith(want));
        if (d < 0) return await resolveInside(tr, t, want);
      } else {
        d = classes.findIndex((c) => RACK_CLASSES.includes(String(c)));
        if (d < 0) throw new Error(`no rack on "${tr.track}"`);
      }
      const pnames = tail(await live.ask('/live/device/get/parameters/name', [t, d]), 2);
      const pmax = tail(await live.ask('/live/device/get/parameters/max', [t, d]), 2);
      if (!pnames) throw new Error('Live did not answer');
      const was = tr.found;
      tr.found = {
        t,
        d,
        deviceName: String(names[d]),
        names: Object.fromEntries(tr.macros.map((m) => [m.macro, pnames[m.macro] === undefined ? null : String(pnames[m.macro])])),
        max: Object.fromEntries(tr.macros.map((m) => [m.macro, Number(pmax?.[m.macro] ?? 127) || 127])),
      };
      settle(tr, was);
    } catch (err) {
      if (tr.error !== err.message) log(`[crowd fx] ${tr.track}: ${err.message}`);
      tr.error = err.message;
      tr.found = null;
    }
  }

  // Where the room has a macro, 0-127: home, moved by its category's mood
  // (0.5 = neutral = home; reach 1 = the room can take it all the way).
  // The home is the sound's place for it when a variation plays (sounds.js).
  const roomOf = (m, key = null) => {
    const home = (key && styleNow.get(key)) ?? m.home;
    if (!m.follows) return home;
    const v = Math.max(0, Math.min(1, out()[m.follows] ?? 0.5));
    const x = (m.invert ? 1 - v : v) - 0.5;
    const room = x >= 0 ? home + (127 - home) * x * 2 * m.reach : home + home * x * 2 * m.reach;
    const k = key ? share.get(key.slice(0, key.lastIndexOf('|'))) ?? 1 : 1;
    return home + (Math.max(0, Math.min(127, room)) - home) * k;
  };
  const held = (h) => h && h.bar !== null && bar !== null && bar - h.bar < HOLD_BARS;
  // The value a macro should have now: the room, plus his offset, pulled by the move.
  const valueOf = (tr, m) => {
    const key = `${tr.track}|${m.macro}`;
    const base = roomOf(m, key) + (hand.get(key)?.offset ?? 0);
    const v = pull(Math.max(0, Math.min(127, base)), moving?.[tr.track]?.[m.macro]);
    return Math.round(Math.max(0, Math.min(127, v)));
  };

  // info: { bar } = Live's bar (for his hand's 8 still bars).
  function tick(info = {}) {
    if (info.bar !== undefined && info.bar !== null) bar = info.bar;
    moving = moves() ?? null;
    const t = now();
    // the sound glides toward where the variation wants each macro
    const want = style() ?? null;
    const taken = new Set(interpreted() ?? []);
    const fade = styledAt === null ? Infinity : Math.max(0, t - styledAt) / 1000 / DIRECT_S;
    for (const tr of tracks) {
      const to = taken.has(tr.track) ? 0 : 1;
      const was = share.get(tr.track) ?? 1;
      share.set(tr.track, Math.abs(to - was) <= fade ? to : was + Math.sign(to - was) * fade);
    }
    const step = styledAt === null ? Infinity : (STYLE_RATE * Math.max(0, t - styledAt)) / 1000;
    styledAt = t;
    for (const tr of tracks)
      for (const m of tr.macros) {
        const key = `${tr.track}|${m.macro}`;
        const to = want?.[tr.track]?.[m.macro];
        const from = styleNow.get(key) ?? m.home;
        const target = Number.isFinite(to) ? to : m.home;
        const next = Math.abs(target - from) <= step ? target : from + Math.sign(target - from) * step;
        if (next === m.home && !Number.isFinite(to)) styleNow.delete(key);
        else styleNow.set(key, next);
      }
    for (const tr of tracks) {
      const fd = tr.found;
      if (!fd) continue;
      for (const m of tr.macros) {
        if (fd.names[m.macro] === null || fd.locked?.has(m.macro)) continue; // no such macro, or the rack around it drives it
        const key = `${tr.track}|${m.macro}`;
        if (held(hand.get(key))) continue; // his hand: leave it
        const v = valueOf(tr, m);
        if (sent.get(key) === v) continue;
        if (t - (sentAt.get(key) ?? -Infinity) < SEND_MS && Math.abs(v - (sent.get(key) ?? v)) < SNAP) continue;
        if (sent.has(key)) recent.set(key, [...(recent.get(key) ?? []).filter((r) => t - r.at < RECENT_MS), { v: sent.get(key), at: t }]);
        sent.set(key, v);
        sentAt.set(key, t);
        const x = f((v / 127) * fd.max[m.macro]);
        if (fd.path) live.send('/live/xcelon/nested/setmany', [fd.t, fd.path, m.macro, x]);
        else live.send('/live/device/set/parameter/value', [fd.t, fd.d, m.macro, x]);
      }
    }
  }

  // A macro's value as Live has it (0-127): his hand if the bridge did not send it.
  function seen(track, macro, v) {
    const tr = tracks.find((x) => x.track === track);
    const m = tr?.macros.find((x) => x.macro === macro);
    if (!m || !Number.isFinite(v)) return;
    const key = `${track}|${macro}`;
    if (!sent.has(key)) return; // nothing sent yet: nothing to tell apart
    const t = now();
    const mine = [sent.get(key), ...(recent.get(key) ?? []).filter((r) => t - r.at < RECENT_MS).map((r) => r.v)];
    if (mine.some((x) => Math.abs(v - x) < 1.5)) return;
    // his hand: from here the crowd moves it from where he put it
    hand.set(key, { offset: v - roomOf(m, key), bar: bar ?? 0, seen: v });
    sent.set(key, Math.round(v));
    recent.delete(key);
    log(`[crowd fx] ${track} macro ${macro}: your hand (${Math.round(v)}); the crowd waits ${HOLD_BARS} still bars, then moves it from there`);
  }

  // Read every crowd macro from Live (once a second): his hand?
  async function poll() {
    for (const tr of tracks) {
      const fd = tr.found;
      if (!fd) continue;
      let vals;
      if (fd.path) {
        vals = [];
        for (const p of ((await live.ask('/live/xcelon/nested/params', [fd.t, fd.path, 0])) ?? []).map(line)) if (p) vals[p.index] = p.value;
      } else vals = tail(await live.ask('/live/device/get/parameters/value', [fd.t, fd.d]), 2);
      if (!vals) continue;
      for (const m of tr.macros) {
        if (fd.names[m.macro] === null || fd.locked?.has(m.macro) || vals[m.macro] === undefined) continue;
        seen(tr.track, m.macro, (Number(vals[m.macro]) / fd.max[m.macro]) * 127);
      }
    }
  }

  // "crowd fx home": forget his offsets (the macros follow the room again).
  function home() {
    const n = hand.size;
    hand.clear();
    return n;
  }

  let busy = false;
  async function resolveAll() {
    if (busy) return;
    busy = true;
    try {
      reload();
      for (const tr of tracks) await resolve(tr);
    } finally {
      busy = false;
    }
  }

  const state = () =>
    tracks.map((tr) => ({
      track: tr.track,
      device: tr.found?.deviceName ?? null,
      error: tr.error || null,
      macros: tr.macros.map((m) => {
        const name = tr.found?.names[m.macro] ?? null;
        const turning = !!tr.found && name !== null && !tr.found.locked?.has(m.macro);
        const key = `${tr.track}|${m.macro}`;
        const h = hand.get(key);
        const who = held(h) ? 'you' : moving?.[tr.track]?.[m.macro] ? 'move' : 'crowd';
        return { macro: m.macro, name, category: m.name ?? null, mood: m.mood ?? null, does: m.does ?? '', turning, value: sent.get(key) ?? null, sound: styleNow.has(key) ? Math.round(styleNow.get(key)) : null, who, offset: h ? Math.round(h.offset) : 0 };
      }),
    }));

  return { tick, poll, seen, home, resolveAll, state, get tracks() { return tracks; } };
}
