import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Conductor } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { MelodyLanes, RHYTHMS, columns } from '../conductor/melodylanes.js';
import { writeKeys, isFull } from '../conductor/keyswriter.js';
import { sceneAt } from '../conductor/tone.js';
import { writeAcid } from '../conductor/acidwriter.js';
import { CALM } from '../conductor/moods.js';
import { laneGrid } from '../shared/chronology.js';
import { melodyChrono } from '../bridge/melody-chrono.js';

const BANK = JSON.parse(readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
const hitsOf = (k) => [...laneGrid(k, 32)].flatMap((c, i) => (c === 'x' ? [i] : []));

test('the pulses are the ones their names say, and all of them hit the downbeat', () => {
  assert.deepEqual(RHYTHMS.quarters.hits, [0, 8, 16, 24]);
  assert.deepEqual(RHYTHMS.eighths.hits, [0, 4, 8, 12, 16, 20, 24, 28]);
  assert.deepEqual(RHYTHMS['three-three-two'].hits, [0, 6, 12, 16, 22, 28]);
  assert.equal(RHYTHMS.sixteenths.hits.length, 16);
  assert.equal(RHYTHMS['five of eight'].hits.length, 10);
  assert.equal(RHYTHMS['dotted eighths'].hits.length, 6);
  for (const r of Object.values(RHYTHMS)) assert.equal(r.hits[0], 0);
});

test('a part takes another pulse on a 16-bar line, one part at a time; the lanes hold still', () => {
  const l = new MelodyLanes();
  const bass = new Array(32).fill(0);
  assert.equal(l.bar(1, { moods: CALM, bass, kind: 'counter', songs: 1 }).set.length, 4);
  assert.deepEqual(l.at, { bass: 1, sub: 1, lead: 2, acid: 3, keys: 4, cine: 2, amb: 1, fx: 1 });
  const at = {};
  for (let b = 2; b <= 65; b++) {
    const r = l.bar(b, { moods: { ...CALM, motion: 2 }, bass, kind: 'counter', songs: 1 });
    assert.equal(r.set.length, 0);
    if (r.notes.length) at[b] = r.notes;
  }
  assert.deepEqual(at, { 17: ['bass in offbeats'], 33: ['lead in five of eight'], 49: ['acid in five of eight'], 65: ['keys in eighths'] });
  const next = l.bar(66, { moods: CALM, bass, kind: 'pad', songs: 2 });
  assert.deepEqual(next.set.map((x) => x.name), ['dotted eighths']); // a new melody, a new broken rhythm
  assert.deepEqual(l.at, { bass: 1, sub: 1, lead: 4, acid: 3, keys: 2, cine: 1, amb: 1, fx: 1 });
});

test('held chords and an offbeat bass sound the same on any pulse that carries them', () => {
  const chords = [5, 0, 0, 0, 9, 0, 0, 0];
  for (const name of ['quarters', 'eighths', 'sixteenths']) {
    const { hits } = RHYTHMS[name];
    const at = (cols) => cols.flatMap((m, i) => (m ? [[hits[i], m]] : []));
    assert.deepEqual(at(columns('cine', chords, hits, { held: [0, 16] })), [[0, 5], [16, 9]]);
    assert.deepEqual(at(columns('cine', chords, hits, { held: [0] })), [[0, 5]]);
  }
  const { hits } = RHYTHMS.eighths;
  assert.deepEqual(columns('bass', [1, 0, 2, 0, 3, 0, 4, 0], hits, { late: true }), [0, 1, 0, 2, 0, 3, 0, 4]);
});

test('the acid is one riff said twice with a turn at its end', () => {
  for (let i = 0; i < 30; i++) {
    let s = i * 7919 + 1;
    const a = writeAcid(() => ((s = (s * 16807) % 2147483647) / 2147483647));
    assert.equal(a.masks.length, 32);
    assert.deepEqual(a.masks.slice(0, 8), a.masks.slice(16, 24));
    assert.deepEqual(a.masks.map(Boolean).slice(0, 16), a.masks.map(Boolean).slice(16));
  }
});

// The whole way: conductor -> devices that count the lanes' hits, as built.
function play({ bars, prog, mood = () => ({}), late = 0, evolve = false, has = { acid: true, sub: true } }) {
  const dev = {};
  const lanes = {};
  const heard = [];
  const shown = [];
  const lane = [];
  const queue = [];
  let tick = 0;
  const c = new Conductor({
    send: (m) => {
      if (m.type === 'melody') {
        const d = (dev[m.part] ??= { count: 5, steps: 32, masks: [], clock: 0 });
        d.masks = m.masks;
        if (m.part !== 'acid' || has.acid) shown.push({ part: m.part, tick, n: m.masks.filter(Boolean).length });
        if (m.steps) d.steps = m.steps;
        if (m.clock) d.clock = m.clock;
        if (m.clock) assert.ok(m.rest ? m.clock === 1 : m.clock >= 7 && m.clock <= 10, `${m.part}: J, I, H or G, or A at rest`);
      } else if (m.type === 'melodyLane') queue.push({ at: tick + late, m });
      else if (m.type === 'melodyClock') assert.fail('a drum lane took a melody');
    },
  });
  c.scaler.bank = BANK;
  c.steer('scaler on');
  c.steer('device lead');
  c.setMelodyClock(['J', 'I', 'H', 'G']);
  c.scaler.has = has;
  if (evolve) c.scaler.setEvolve(true);
  c.start();
  c.performer.drummer.start(prog);
  const want = {}; // bar -> part -> what should sound
  for (tick = 0; tick < bars * 96; tick++) {
    const bar = Math.floor(tick / 96) + 1;
    const inBar = tick % 96;
    if (inBar === 0) Object.assign(c.crowdSteps, mood(bar));
    c.onTick({ tick, bar, inBar, beat: 1 + Math.floor(inBar / 24) });
    if (inBar === 50 && c.scaler.music()) want[bar] = Object.fromEntries(Object.entries(c.scaler.ownMusic(c.lanes, bar)).map(([p, m]) => {
      const { hits } = RHYTHMS[c.lanes.now[c.lanes.at[p]]];
      return [p, m.rest ? [] : m.cols(bar, hits).map((mask, i) => [hits[i], mask])]; // a resting part keeps its notes and does not play
    }));
    while (queue.length && queue[0].at <= tick) {
      const { m } = queue.shift();
      lanes[m.lane] = hitsOf(m);
      lane.push({ bar, lane: m.lane, name: m.name });
    }
    if (tick % 3) continue;
    for (const [part, d] of Object.entries(dev)) {
      if (d.clock === 1) continue; // resting
      const l = 11 - d.clock; // J I H G = lanes 1-4
      if (!lanes[l]?.includes(inBar / 3)) continue;
      const mask = d.masks[d.count % d.steps];
      d.count = (d.count + 1) % d.steps;
      heard.push({ part, bar, at: inBar / 3, mask });
    }
  }
  // bars where a part did not say what it should
  const wrong = Object.entries(want).flatMap(([bar, parts]) => Object.entries(parts).filter(([p, w]) => JSON.stringify(w) !== JSON.stringify(heard.filter((h) => h.part === p && h.bar === Number(bar)).map((h) => [h.at, h.mask]))).map(([p]) => `${bar} ${p}`));
  return { c, heard, lane, dev, wrong, shown };
}

const programs = PROGRAMS.map((p) => p.id);
test('every part keeps its place on its own lane, through every groove', () => {
  const mood = (bar) => (bar < 14 ? {} : bar < 34 ? { complexity: 3, energy: 2, colour: -2 } : { complexity: -2, space: 3, energy: -3, colour: 2 });
  for (const prog of programs) assert.deepEqual(play({ bars: 72, prog, mood }).wrong.filter((x) => !x.startsWith('1 ')), [], prog);
});

test('a knob that lands late costs at most one bar: the count is set again', () => {
  const mood = (bar) => (bar > 8 ? { complexity: 3 } : {});
  const { lane, wrong } = play({ bars: 72, prog: programs[0], mood, late: 9 });
  const changes = new Set(lane.map((l) => l.bar));
  assert.ok(lane.length >= 4);
  assert.deepEqual(wrong.filter((x) => !changes.has(Number(x.split(' ')[0]))), []);
});

test('saw, acid and cine take turns; without an acid device nobody waits for it', () => {
  const { heard } = play({ bars: 64, prog: programs[0] });
  const sounds = (part, bar) => heard.some((h) => h.part === part && h.bar === bar && h.mask);
  for (let b = 10; b <= 64; b++) assert.ok(!(sounds('lead', b) && sounds('acid', b)), `bar ${b}`);
  assert.ok(heard.some((h) => h.part === 'acid' && h.mask));
  const none = play({ bars: 64, prog: programs[0], has: { acid: false, sub: false } });
  assert.ok(!none.dev.acid);
});

test('drum mutes and fills do not touch the melody lanes', () => {
  const calm = play({ bars: 32, prog: programs[0] });
  const dark = play({ bars: 32, prog: programs[0], mood: () => ({ colour: -3 }) });
  assert.deepEqual(calm.lane.filter((l) => l.bar > 2), dark.lane.filter((l) => l.bar > 2));
});

// --- his Chronology, as Live answers -------------------------------------------
function fakeLive({ letters = [10, 9, 8, 7] } = {}) {
  const row = (i, name, v, state = 'on') => [i, { i, name, v, state }];
  const rack = new Map([row(6, 'Reset', 7), row(8, 'Trig Chance', 122), ...[1, 2, 3, 4].flatMap((l) => [row(8 + l, `Clock ${l}`, 119), row(12 + l, `Fills ${l}`, 0)])]);
  const dev = new Map([
    ...[1, 2, 3, 4].flatMap((l) => [row(l, `Clock ${l}`, 14, 'LOCKED'), row(4 + l, `Fills ${l}`, 1, 'LOCKED'), row(10 + l, `Mode ${l}`, 0), row(14 + l, `Mute ${l}`, l % 2 ? 0 : 1), row(19 + l, `Output Port ${l}`, letters[l - 1]), row(31 + l, `Shift ${l}`, 4), row(35 + l, `Steps ${l}`, 5)]),
    row(10, 'Main Clock', 0), row(31, 'Reset', 0), row(41, 'Reset', 1, 'LOCKED'), row(42, 'Swing', 16), row(43, 'Trig Chance', 96, 'LOCKED'),
  ]);
  const at = { '0/0/4': rack, '0/0/4/0/0': dev };
  return {
    at, rack, dev,
    trackIndex: async () => 1,
    ask: async (a, [, p]) => (a.endsWith('tree') ? ['0 DRM', '0/0/3 PERC', '0/0/3/0/0 Chronology', '0/0/4 Crowd Melody', '0/0/4/0/0 Chronology'] : [1, ...[...at[p].values()].map((x) => `${x.i}|${x.name}|${x.v}|0|127|${x.state}|`)]),
    send(a, [, p, ...rest]) {
      for (let k = 0; k < rest.length; k += 2) {
        const x = at[p]?.get(rest[k]);
        assert.ok(x && x.state !== 'LOCKED', `${p} ${rest[k]} can be moved`);
        assert.ok(!/Output Port|Pitch/.test(x.name));
        x.v = Number(rest[k + 1]);
      }
    },
  };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('the Chronology: found, set to never miss, a Selfie put right, his values back on STOP', async () => {
  const live = fakeLive();
  const before = JSON.stringify([[...live.rack.values()], [...live.dev.values()]].map((l) => l.map((x) => [x.name, Number(x.v)])));
  let told = null;
  const ch = melodyChrono({ live, track: 'CHRONOLOGY', log() {}, onChange: (x) => (told = x) });
  await ch.resolve();
  assert.deepEqual(told, { letters: ['J', 'I', 'H', 'G'] });
  await ch.start();
  ch.lane({ lane: 3, steps: 8, clock: 2, fills: 5, shift: 6 });
  await wait(200);
  assert.equal(Number(live.rack.get(8).v), 127);
  assert.equal(Number(live.dev.get(42).v), 0);
  assert.equal(Number(live.dev.get(16).v), 0); // lane 2 sounds
  assert.equal(Number(live.rack.get(11).v), 119);
  assert.equal(Number(live.rack.get(15).v), 73);
  assert.equal(Number(live.dev.get(34).v), 7);
  assert.equal(await ch.check(), false);
  live.dev.get(38).v = 5;
  assert.equal(await ch.check(), true);
  assert.equal(Number(live.dev.get(38).v), 8);
  ch.stop();
  assert.equal(JSON.stringify([[...live.rack.values()], [...live.dev.values()]].map((l) => l.map((x) => [x.name, Number(x.v)]))), before);
});

test('two lanes on one Hub letter: it is not used', async () => {
  let told = 'none';
  const ch = melodyChrono({ live: fakeLive({ letters: [10, 10, 8, 7] }), track: 'CHRONOLOGY', log() {}, onChange: (x) => (told = x) });
  await ch.resolve();
  assert.equal(told, 'none');
  assert.equal(ch.found, false);
});

test('no grid is ever emptied or cut to one note while the conductor plays', () => {
  for (const prog of programs) {
    const { shown } = play({ bars: 40, prog });
    const full = {};
    for (const s of shown) full[s.part] = Math.max(full[s.part] ?? 0, s.n);
    assert.equal(Object.keys(full).length, 5);
    for (const s of shown) assert.ok(s.n >= Math.min(2, full[s.part]) && s.n >= full[s.part] * 0.4, `${prog} ${s.part} tick ${s.tick}: ${s.n} of ${full[s.part]}`);
  }
});

test('START still reading his values: a rhythm waits for it, and STOP brings his values back', async () => {
  const live = fakeLive();
  let late = 0;
  const ch = melodyChrono({ live, track: 'CHRONOLOGY', log() {}, onLate: () => (late += 1) });
  await ch.resolve();
  const going = ch.start();
  ch.lane({ lane: 1, steps: 8, clock: 1, fills: 1, shift: 0 });
  assert.equal(Number(live.rack.get(9).v), 119);
  await going;
  await wait(200);
  assert.equal(Number(live.rack.get(9).v), 127);
  assert.equal(late, 1);
  ch.stop();
  assert.equal(Number(live.rack.get(9).v), 119);
});

test('no other way to a device either: only the letters of his Chronology go out', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => m.clock && sent.push(m.clock) });
  c.setMelodyClock(['J', 'I', 'H', 'G']);
  for (const part of ['lead', 'cine', 'bass']) for (const clock of [1, 18, 26]) {
    c.send({ type: 'melody', part, masks: [], clock });
    c.send({ type: 'melodyClock', part, clock });
  }
  assert.ok(sent.length === 18 && sent.every((x) => x >= 7 && x <= 10));
});

test('across melodies the pulses move around: no synth is tied to one letter', () => {
  const used = {};
  const l = new MelodyLanes();
  for (let songs = 1; songs <= 12; songs++) for (const motion of [0, 2]) {
    l.reset();
    l.bar(1, { moods: { ...CALM, motion }, bass: new Array(32).fill(0), kind: songs % 2 ? 'pad' : 'answer', songs });
    for (const [p, n] of Object.entries(l.at)) (used[p] ??= new Set()).add(n);
  }
  for (const p of ['bass', 'lead', 'acid', 'cine']) assert.ok(used[p].size >= 2, p);
});

// --- keys, pads, ambience and effects (his new tracks, 2026-12-23) ----------------
const ALL = { acid: true, sub: true, keys: true, amb: true, fx: true, muted: [] };
const sounds = (r, part, bar) => r.heard.some((h) => h.part === part && h.bar === bar && h.mask);
const VOICES = ['lead', 'acid', 'keys'];
const range = (n) => [...Array(n).keys()].map((i) => i + 1);
const moody = (bar) => (bar < 14 ? {} : bar < 34 ? { complexity: 3, energy: 2, colour: -2 } : { complexity: -2, space: 3, energy: -3, colour: 2 });
const runs = programs.map((prog) => ({ prog, calm: play({ bars: 88, prog, has: ALL }), wild: play({ bars: 72, prog, has: ALL, mood: moody, evolve: true }) }));

test('eight devices, every groove, calm and moody: every part says what is written, on its beat', () => {
  for (const { prog, calm, wild } of runs) for (const r of [calm, wild]) assert.deepEqual(r.wrong.filter((x) => !x.startsWith('1 ')), [], prog);
});

test('never three of saw, acid and keys; each scene keeps a voice from the last; all three get heard', () => {
  for (const { prog, calm, wild } of runs) {
    for (const r of [calm, wild]) for (const b of range(72)) assert.ok(VOICES.filter((v) => sounds(r, v, b)).length <= 2, `${prog} bar ${b}`);
    for (const v of VOICES) assert.ok(range(88).some((b) => sounds(calm, v, b)), `${prog} ${v}`);
  }
  for (const t of [-2, -1, 0, 1, 2]) {
    const scenes = range(12).map((n) => sceneAt((n - 1) * 8, t, 8, VOICES).split('+'));
    scenes.slice(1).forEach((s, i) => assert.ok(s[0] === 'none' || scenes[i][0] === 'none' || s.some((v) => scenes[i].includes(v)) || t < 0, `${t}: ${scenes[i]} > ${s}`));
  }
});

test('two voices do not strike together, but for the downbeat', () => {
  for (const { prog, calm } of runs) for (const b of range(88)) {
    const at = (p) => new Set(calm.heard.filter((h) => h.part === p && h.bar === b && h.mask).map((h) => h.at));
    const [lead, acid, keys] = VOICES.map(at);
    if (keys.size > 1 && lead.size && !isFull(calm.c.scaler.now.lead)) for (const x of keys) assert.ok(!lead.has(x), `${prog} bar ${b} at ${x}`);
    for (const x of acid) if (x) assert.ok(!keys.has(x), `${prog} bar ${b}: acid on the keys at ${x}`);
  }
});

test('the keys lie on top: rows 6 to 12', () => {
  for (let i = 1; i < 400; i++) {
    let x = i * 7919;
    const rng = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const lead = new Array(32).fill(0).map(() => (rng() < 0.35 ? 1 : 0));
    const k = writeKeys(rng, { roots: [0, 5, 3, 4].map((r) => (r + i) % 7), leadMasks: lead });
    assert.ok(k.masks.filter(Boolean).length >= 4, 'a line, not a stray note');
    k.masks.forEach((m, c) => m && assert.ok(m >= 32 && (!lead[c] || lead.slice(c - (c % 8), c - (c % 8) + 8).every(Boolean))));
  }
});

test('pads, ambience and effects are sparse, and they are there', () => {
  for (const { prog, calm } of runs) {
    const n = (p) => calm.heard.filter((h) => h.part === p && h.mask && h.bar > 1).length;
    assert.ok(n('cine') >= 6 && n('cine') <= 48, `${prog} pads ${n('cine')}`);
    assert.ok(n('amb') >= 10 && n('amb') <= 24, `${prog} ambience ${n('amb')}`);
    assert.ok(n('fx') >= 4 && n('fx') <= 7, `${prog} effects ${n('fx')}`);
    for (const h of calm.heard.filter((x) => x.part === 'fx' && x.mask && x.bar > 1)) assert.equal((h.bar - 1) % 16 + h.at, 0);
  }
});

test('no new grid is ever emptied; a muted track gets no scene of its own', () => {
  for (const { prog, calm, wild } of runs) for (const r of [calm, wild]) for (const s of r.shown) assert.ok(s.n >= 1, `${prog} ${s.part} tick ${s.tick}`);
  for (const t of [-2, -1, 0, 1, 2]) for (const n of range(12)) assert.ok(!sceneAt(n * 8, t, 8, ['lead', 'keys']).includes('acid'));
  assert.equal(sceneAt(0, 0, 8, []), 'none');
});
