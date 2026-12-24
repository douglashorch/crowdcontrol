import test from 'node:test';
import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { Conductor } from '../conductor/conductor.js';
import { LAYERS, LAST, WayOut, drumOf, awake } from '../conductor/layers.js';
import { crowdTrigger } from '../bridge/crowd-trigger.js';
import { DRUM_PARTS } from '../shared/live.js';

const TPB = 96;
// Plays `bars` bars pulse by pulse from bar 9; returns the messages of each bar (a bar's own lead-in counts to it).
function play(layered, bars = 8, groove = 'groove berlin') {
  let out = [];
  const c = new Conductor({ log() {}, send: (m) => out.push(m) });
  c.layered = layered;
  c.start();
  c.steer(groove);
  c.start();
  const rows = [];
  const on = [];
  for (let t = 8 * TPB; t < (8 + bars) * TPB; t++) {
    const inBar = t % TPB;
    if (inBar === TPB - c.leadTicks) { rows.push(out); out = []; }
    c.onTick({ tick: t, inBar, bar: Math.floor(t / TPB) + 1 });
    if (inBar === 10 || inBar === 60) on.push(c.awakeParts());
  }
  rows.push(out);
  return { c, rows, on };
}
const drumsIn = (row) => new Set(row.filter((m) => m.type === 'live' || m.type === 'drumMute').map((m) => drumOf(m.key)).filter(Boolean));

test('START in layers: one drum track a bar, kick first; without layers all four at once', () => {
  const { rows } = play(true);
  const first = DRUM_PARTS.map((p) => rows.findIndex((r) => drumsIn(r).has(p)));
  assert.deepEqual(Object.fromEntries(DRUM_PARTS.map((p, i) => [p, first[i]])), { kick: 0, snare: 1, cymbals: 2, perc: 3 });
  const before = play(false).rows;
  assert.equal(drumsIn(before[0]).size, 4);
  const knobs = (r) => r.filter((m) => m.type === 'live' && !m.key.startsWith('poly')).length; // the bridge's player leaves the Polymath knobs alone
  const most = Math.max(...rows.slice(0, 5).map(knobs));
  assert.ok(most <= knobs(before[0]) / 2, `the biggest bar: ${most} knobs, it was ${knobs(before[0])}`);
});

test('START in layers: after the last layer Live holds exactly what it held without layers', () => {
  for (const g of ['groove berlin', 'groove minimal', 'groove amen']) {
    const held = (layered) => {
      const h = {};
      for (const m of play(layered, 7, g).rows.flat()) if (m.type === 'live') h[m.key] = m.value; else if (m.type === 'drumMute') h[m.key] = m.mute;
      return h;
    };
    assert.deepEqual(held(true), held(false), g);
  }
});

test('START in layers: a part that comes in sends its knobs as a new groove (Live really takes them)', () => {
  const { rows } = play(true);
  const snare = rows[1].filter((m) => m.type === 'live' && drumOf(m.key) === 'snare');
  assert.ok(snare.length > 5 && snare.every((m) => m.fresh));
});

test('START in layers: no melody grid leaves before its bar, each device is on half a bar before that', () => {
  const { c, on } = play(true, 6);
  assert.deepEqual([...on[0]], [], 'the first beats: only the kick');
  assert.deepEqual([...on[1]].sort(), ['bass', 'sub']);
  assert.deepEqual([...on[2]].sort(), ['bass', 'sub'], 'the next pair waits for the middle of the bar');
  assert.equal(on.at(-1), null, 'then all of them');
  const got = [];
  const d = new Conductor({ log() {}, send: (m) => m.type === 'melody' && got.push(m.part) });
  d.layered = true;
  d.start();
  d.barLine(1);
  got.length = 0;
  for (const part of ['bass', 'fx']) d.send({ type: 'melody', part, masks: [1], clock: 10 });
  assert.deepEqual(got, [], 'held back');
  d.barLine(2);
  d.playNotes(TPB);
  assert.ok(!got.includes('fx'));
  got.length = 0;
  d.send({ type: 'melody', part: 'bass', masks: [1], clock: 10 });
  d.send({ type: 'melody', part: 'fx', masks: [1], clock: 10 });
  assert.deepEqual(got, ['bass']);
  for (let b = 3; b <= 5; b++) { d.barLine(b); d.playNotes((b - 1) * TPB); }
  assert.equal(d.layer, LAST);
  assert.deepEqual(d.kept, {}, 'nothing left waiting');
  assert.ok(c.layer === LAST);
});

test('START in layers, his own melody clock: every part counts from the bar line it comes in on', () => {
  const got = [];
  let tick = 0;
  const c = new Conductor({ log() {}, send: (m) => m.type === 'melody' && got.push({ ...m, bar: Math.floor((tick + 6) / TPB) }) });
  c.layered = true;
  c.setMelodyClock(['J', 'I', 'H', 'G']);
  c.scaler.leadTo = 'device';
  c.scaler.has = { acid: true, sub: true, keys: true, amb: true, fx: true };
  c.start();
  for (tick = 0; tick < 7 * TPB; tick++) c.onTick({ tick, inBar: tick % TPB, bar: Math.floor(tick / TPB) + 1 });
  for (const [i, l] of LAYERS.entries()) for (const p of l.melody) {
    const mine = got.filter((m) => m.part === p);
    if (mine.length) assert.ok(mine[0].bar >= i + 1 && (mine[0].steps === 1 || mine[0].rest), `${p} starts with a count of its own in bar ${mine[0].bar + 1}`);
  }
});

test('STOP in layers: the melodies on the half bar, the drums on the bar line, the kick last, all out in 4 bars', () => {
  const seen = [];
  let now = 0;
  let done = null;
  const w = new WayOut({ step: (s, last) => seen.push([now, s.drum ?? s.melody.join('+'), last]), done: () => (done = now) });
  now = 30;
  w.begin();
  assert.equal(seen.length, 1, 'the first goes at once');
  for (now = 31; now < 6 * TPB; now++) w.tick({ inBar: now % TPB });
  assert.deepEqual(seen.map((s) => s[1]), ['amb+fx', 'perc', 'keys+cine', 'cymbals', 'lead+acid', 'snare', 'bass+sub', 'kick']);
  assert.deepEqual(seen.map((s) => s[2]).filter(Boolean).length, 1);
  assert.ok(done - 30 <= 4 * TPB, `${done - 30} pulses`);
  assert.equal(w.active, false);
});

test('STOP with the song standing still still ends; START or the Host off cuts it short', async () => {
  const seen = [];
  const w = new WayOut({ step: (s) => seen.push(s), playing: () => false, idleMs: 5 });
  w.begin();
  for (let i = 0; i < 200 && w.active; i++) await new Promise((r) => setTimeout(r, 10)); // a busy Mac is slower
  assert.equal(seen.length, 8);
  w.begin();
  assert.equal(w.cancel(), true);
  assert.equal(w.cancel(), false);
  const n = seen.length;
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(seen.length, n, 'no step after that');
});

test('the melody devices go on and off in the same turns; his own switch still counts', async () => {
  const lamp = { 1: 1, 2: 1, 3: 0 }; // bass, keys, fx (fx: off by his own hand)
  const part = { 1: 2, 2: 5, 3: 7 };
  const live = {
    trackIndex: async (n) => ({ A: 1, B: 2, C: 3 })[n],
    ask: async (a, [t]) => a.endsWith('/tree') ? [t, '0 Crowd Melody'] : a.endsWith('/params') ? ['x', `0|Device On|${lamp[t]}|0|1|on|`, `6|Part|${part[t]}|0|7|on|`, '11|Trigger|80|0|100|on|'] : null,
    send: (a, [t, , i, v]) => { if (i === 0) lamp[t] = v; },
  };
  const tr = crowdTrigger({ live, tracks: ['A', 'B', 'C'], log() {} });
  await tr.resolve();
  const on = () => [lamp[1], lamp[2], lamp[3]];
  tr.tick({ playing: true, awake: null });
  tr.tick({ playing: true, leaving: true, awake: new Set(['bass', 'lead']) });
  assert.deepEqual(on(), [1, 0, 0]);
  await tr.resolve();
  assert.deepEqual(on(), [1, 0, 0], 'the 20 s look does not wake it again');
  tr.tick({ playing: false });
  assert.deepEqual(on(), [0, 0, 0]);
  tr.tick({ playing: true, awake: awake(0, false) });
  assert.deepEqual(on(), [0, 0, 0]);
  tr.tick({ playing: true, awake: awake(0, true) });
  assert.deepEqual(on(), [1, 0, 0]);
  tr.tick({ playing: true, awake: null });
  assert.deepEqual(on(), [1, 1, 0]);
});

test('STOP gives back one drum track at a time, and the last step takes what Live was too busy for', async () => {
  const { oscMessage } = await import('../bridge/polywrite.js');
  const { TRACKS, locate } = await import('../shared/live.js');
  const names = [...new Set(Object.values(TRACKS))];
  const P = dgram.Socket.prototype;
  const real = { send: P.send, bind: P.bind };
  const { decode } = await import('../bridge/osc.js');
  const held = {}; // "t|path|i" -> value
  const sets = [];
  let deaf = null; // a track that does not answer
  P.bind = function (...a) { const cb = a.at(-1); if (typeof cb === 'function') queueMicrotask(cb); return this; };
  P.send = function (buf) {
    const m = decode(Buffer.from(buf));
    const say = (args) => queueMicrotask(() => this.emit('message', oscMessage(m.address, args), {}));
    if (m.address === '/live/song/get/track_names') say(names);
    if (m.address === '/live/xcelon/nested/params' && names[m.args[0]] !== deaf) say(['x', ...Array.from({ length: 200 }, (_, i) => i).filter((i) => i >= m.args[2]).map((i) => `${i}|n|${held[`${m.args[0]}|${m.args[1]}|${i}`] ?? 0}`)]);
    if (m.address === '/live/xcelon/nested/setmany') {
      const [t, path, ...rest] = m.args;
      for (let i = 0; i < rest.length; i += 2) { held[`${t}|${path}|${rest[i]}`] = rest[i + 1]; sets.push(`${names[t]}|${path}`); }
    }
  };
  try {
    const { liveOut } = await import('../bridge/live-out.js');
    const live = liveOut({ log() {}, homeFile: '/nowhere' });
    const place = (p) => { const l = locate(`swing.${p}`, 0); return `${l.track}|${l.path ?? l.device ?? 0}`; };
    const keys = DRUM_PARTS.map((p) => `swing.${p}`);
    const before = Object.fromEntries(keys.map((k) => [k, 0]));
    for (const k of keys) live.move(k, 40);
    await new Promise((r) => setTimeout(r, 30));
    sets.length = 0;
    await live.takeBack(before, (k) => drumOf(k) === 'perc');
    assert.deepEqual([...new Set(sets)], [place('perc')]);
    deaf = locate('swing.cymbals', 0).track;
    await assert.rejects(live.takeBack(before, (k) => drumOf(k) === 'cymbals'));
    deaf = null;
    sets.length = 0;
    await live.takeBack(before);
    assert.deepEqual([...new Set(sets)].sort(), ['kick', 'snare', 'cymbals'].map(place).sort());
  } finally {
    Object.assign(P, real);
  }
});
