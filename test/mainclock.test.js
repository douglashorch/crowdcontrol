// Main Clock always 1/32, and one shared Shift when a macro holds the lanes' own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toMainClock, fromMainClock } from '../conductor/mainclock.js';
import { programBar, knobsOf, outOf, knobsFromLive } from '../conductor/drummer.js';
import { PROGRAMS } from '../conductor/programs.js';
import { SPICES } from '../conductor/spices.js';
import { Conductor, seeded } from '../conductor/conductor.js';
import { BarClock } from '../conductor/clock.js';
import { locate, allKeys, fromRaw, DRUM_PARTS } from '../shared/live.js';
import { laneGrid, laneSteps } from '../shared/chronology.js';

const sounds = { kick: [0, 0, 0, 0], snare: [3, 0, 2, 1], cymbals: [1, 1, 0, 0], perc: [2, 0, 3, 0] };
// what a lane plays over `len` 32nds, as Chronology would, from the keys sent
const hits32 = (t, p, l, len = 32) => {
  const k = t[`main.${p}`] === '1/16' ? 2 : 1;
  const shift = t[`shift.${p}.${l}`] ?? t['shiftall.drums'];
  const g = laneGrid({ steps: t[`steps.${p}.${l}`] ?? laneSteps(p, l, t[`steps.${p}`]), fills: t[`fills.${p}.${l}`], shift, clock: t[`clock.${p}.${l}`] }, len / k);
  return k === 2 ? [...g].map((c) => `${c}.`).join('') : g;
};
const each = (fn) => {
  for (const prog of PROGRAMS) for (const base of [0, 2, 4]) for (let i = 0; i < 32; i++) fn(outOf(knobsOf(programBar(prog, { i, base, seed: 5 }).bar, sounds)), prog, `${prog.id} base ${base} bar ${i + 1}`);
};

test('main clock: every program counts in 1/32 and plays the very same pattern', () => {
  each((t, _, why) => {
    const { target: o, rests } = toMainClock(t);
    assert.deepEqual(rests, [], why);
    for (const p of DRUM_PARTS) {
      assert.equal(o[`main.${p}`], '1/32', why);
      for (let l = 1; l <= 4; l++) {
        const clock = o[`clock.${p}.${l}`];
        assert.ok(clock >= 1 && clock <= 16, why);
        if (!t[`mute.${p}.${l}`]) assert.equal(hits32(o, p, l), hits32(t, p, l), `${why} ${p}.${l}`);
      }
    }
  });
});

test('locked Shift: a lane plays its own pattern or rests, never a wrong one; the floor, the clap and the hats stay', () => {
  const known = new Set(allKeys());
  let lanes = 0;
  let resting = 0;
  each((t, prog, why) => {
    const { target: o, rests } = toMainClock(t, { locked: DRUM_PARTS });
    for (const key of Object.keys(o)) if (!/^steps\.\w+$/.test(key)) assert.ok(known.has(key) && locate(key, o[key]), `${why} ${key}`);
    for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) {
      assert.ok(!(`shift.${p}.${l}` in o), 'no write to a locked knob');
      if (t[`mute.${p}.${l}`]) continue;
      lanes++;
      if (o[`mute.${p}.${l}`]) resting++;
      else assert.equal(hits32(o, p, l), hits32(t, p, l), `${why} ${p}.${l}`);
    }
    for (const lane of ['kick.1', 'snare.2', 'cymbals.2']) assert.ok(!rests.includes(lane), `${why}: ${lane} plays`);
  });
  assert.ok(resting / lanes < 0.03, `few lanes rest (${resting} of ${lanes})`);
});

test('locked Shift: techno is four on the floor with the clap on 2 and 4', () => {
  const prog = PROGRAMS.find((p) => p.name === 'Dark melodic techno');
  const { target: o } = toMainClock(outOf(knobsOf(programBar(prog, { i: 4, base: 1, seed: 7 }).bar, sounds)), { locked: DRUM_PARTS });
  assert.equal(hits32(o, 'kick', 1), 'x.......x.......x.......x.......');
  assert.equal(hits32(o, 'snare', 2), '........x...............x.......');
  assert.equal(hits32(o, 'cymbals', 1), '....x.......x.......x.......x...');
});

test('only the triplet and quintuplet spices leave 1/32, and the odd cycles keep their pattern', () => {
  for (const s of SPICES) {
    const k = knobsOf(programBar(PROGRAMS[0], { i: 0, base: 2, seed: 1 }).bar, sounds);
    s.apply(k, { i: 0, b: 0 });
    const t = outOf(k);
    const { target: o } = toMainClock(t);
    for (const p of DRUM_PARTS) {
      const odd = { triplets: 'cymbals', quint: 'perc' }[s.id] === p;
      if (odd) assert.equal(o[`main.${p}`], t[`main.${p}`]);
      else {
        assert.equal(o[`main.${p}`], '1/32', `${s.id} ${p}`);
        for (let l = 1; l <= 4; l++) if (!t[`mute.${p}.${l}`]) assert.equal(hits32(o, p, l, t[`reset.${p}`] === 'bar' ? 32 : 224), hits32(t, p, l, t[`reset.${p}`] === 'bar' ? 32 : 224), `${s.id} ${p}.${l}`);
      }
    }
  }
});

test('Yours: a Selfie at 1/32 is read as the same groove, and goes out again as it was', () => {
  const v = {};
  for (const p of DRUM_PARTS) {
    Object.assign(v, { [`steps.${p}`]: 8, [`main.${p}`]: '1/32', [`reset.${p}`]: 'bar', [`trig.${p}`]: 100, [`swing.${p}`]: 0 });
    for (let l = 1; l <= 4; l++) Object.assign(v, { [`clock.${p}.${l}`]: 1, [`fills.${p}.${l}`]: 8, [`shift.${p}.${l}`]: 0, [`pitch.${p}.${l}`]: 0, [`mute.${p}.${l}`]: l > 1, [`hub.${p}.${l}`]: true });
  }
  v['clock.kick.1'] = 8; // every beat at 1/32
  const k = knobsFromLive(v);
  assert.deepEqual([k.kick.main, k.kick.lanes[1].clock], ['1/16', 4]);
  assert.equal(k.cymbals.main, '1/32', 'real 32nds stay 32nds');
  const { target: o } = toMainClock(outOf(k));
  assert.deepEqual([o['main.kick'], o['clock.kick.1'], o['clock.cymbals.1']], ['1/32', 8, 1]);
  assert.equal(fromMainClock(v)['main.snare'], '1/32');
});

test('the conductor sends 1/32 and, with the Shift locked, the one shared Shift', () => {
  const sent = [];
  const c = new Conductor({ rng: seeded(3), send: (m) => sent.push(m), log: () => {} });
  c.shiftLocked = () => DRUM_PARTS;
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < 40 * 96; t++) clock.handle([0xf8]);
  const keys = sent.filter((m) => m.type === 'live');
  assert.ok(keys.some((m) => m.key === 'shiftall.drums'));
  assert.ok(!keys.some((m) => /^shift\./.test(m.key)));
  assert.ok(!keys.some((m) => m.key === 'main.kick' && m.value !== '1/32'));
  assert.equal(fromRaw('shiftall.drums', locate('shiftall.drums', 3).value), 3);
});
