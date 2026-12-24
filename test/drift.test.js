// The percussion runs over the bar lines and comes home (conductor/drift.js),
// heard through a model of Chronology that counts pulses like the patch does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Conductor, seeded } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { pattern } from '../shared/chronology.js';

const TPB = 96;
// Chronology: one pulse counter per drum; a lane steps when counter % clock
// is 0; Reset Bar restarts counter and lanes on the downbeat. Knobs arrive
// `late` ticks after they were sent.
function rig({ late = 4, seed = 3, program = 'minimal' } = {}) {
  const knobs = {};
  const wait = [];
  let now = 0;
  const c = new Conductor({
    rng: seeded(seed),
    send: (m) => {
      if (m.type === 'live') wait.push([now + late, m.key, m.value]);
      if (m.type === 'drumMute') wait.push([now, m.key, m.mute]);
    },
  });
  c.start();
  c.performer.steer(`groove ${program}`);
  const count = {};
  const idx = {};
  const heard = []; // bar -> { 'perc.3': 'x.....x...' }
  const run = (bars, hook = () => {}) => {
    const end = now + bars * TPB;
    for (; now < end; now++) {
      hook(now, c);
      c.onTick({ tick: now, bar: Math.floor(now / TPB) + 1, beat: 1 + (Math.floor(now / 24) % 4), pulse: now % 24, inBar: now % TPB });
      for (let i = 0; i < wait.length; ) wait[i][0] <= now ? (([, k, v]) => (knobs[k] = v))(wait.splice(i, 1)[0]) : i++;
      if (now % 3) continue;
      const bar = Math.floor(now / TPB);
      heard[bar] ??= {};
      for (const p of ['kick', 'snare', 'cymbals', 'perc']) {
        if (now % TPB === 0 && knobs[`reset.${p}`] === 'bar') { count[p] = 0; for (let l = 1; l <= 4; l++) idx[`${p}.${l}`] = 0; }
        const n = (count[p] ??= 0);
        for (let l = 1; l <= 4; l++) {
          const id = `${p}.${l}`;
          const v = (what) => knobs[`${what}.${id}`];
          let hit = false;
          if (n % (v('clock') ?? 1) === 0) {
            const steps = v('steps') ?? 8;
            const i = (idx[id] ??= 0) % steps;
            hit = pattern(steps, Math.min(v('fills') ?? 1, steps))[(i - ((v('shift') ?? 0) % steps) + steps) % steps];
            idx[id] = i + 1;
          }
          heard[bar][id] = (heard[bar][id] ?? '') + (hit ? 'x' : '.');
        }
        count[p] = n + 1;
      }
    }
  };
  return { c, run, heard, knobs };
}
const every = (n, from, len = 32) => Array.from({ length: len }, (_, i) => ((from + i) % n === 0 ? 'x' : '.')).join('');
const FLOOR = every(8, 0);

test('Minimal: hand drum and clave drift 15 bars, come home without a jump, and again after 16', () => {
  for (const late of [0, 4, 14, 40]) { // 14 ticks = 280 ms at 128: the knobs of bar 1 then miss their own downbeat
    const { run, heard } = rig({ late });
    run(66);
    const from = 1;
    for (let b = from; b < 64; b++) {
      const at = (b < 16 ? b - 1 : b % 16) * 32; // the lead-in is bar 0, the drift starts on bar 1; then every 16 bars
      assert.equal(heard[b]['perc.3'], every(6, at), `late ${late}: clave, bar ${b}`);
      assert.equal(heard[b]['perc.2'], Array.from({ length: 32 }, (_, i) => ([0, 6].includes((at + i) % 10) ? 'x' : '.')).join(''), `late ${late}: hand drum, bar ${b}`);
    }
    assert.equal(heard[15]['perc.3'] === heard[1]['perc.3'], false);
    assert.equal(heard[16]['perc.3'], heard[1]['perc.3']);
    assert.equal(heard[31]['perc.3'], heard[16]['perc.3'], 'the 16th bar is bar 1 again: the return repeats, it does not jump');
    if (late < 6) for (let b = 1; b < 64; b++) assert.equal(heard[b]['kick.1'], FLOOR, `the kick stays on the beat, bar ${b}`);
  }
});

test('leaving a drift: the next groove starts with every drum back on Reset Bar', () => {
  const { c, run, heard, knobs } = rig();
  run(22, (now) => now === 9 * TPB + 30 && c.performer.steer('groove berlin'));
  for (const p of ['kick', 'snare', 'cymbals', 'perc']) assert.equal(knobs[`reset.${p}`], 'bar');
  for (let b = 11; b < 21; b++) assert.equal(heard[b]['kick.1'], FLOOR, `bar ${b}`);
});

test('a stop and start, or a jump, starts the drift again on a bar line', () => {
  const { c, run, heard } = rig();
  run(5);
  c.resume({ tick: 5 * TPB, bar: 6 });
  assert.equal(c.drift.held, null);
  run(6);
  assert.equal(heard[8]['perc.3'].length, 32);
  assert.ok(c.drift.held);
});

test('no drift where a macro holds the knobs; no melody takes its clock from a drifting lane', () => {
  const a = rig();
  a.c.canDrift = () => false;
  a.run(8);
  assert.equal(a.knobs['reset.perc'], 'bar');
  const b = rig();
  b.run(8);
  assert.deepEqual([...b.c.scaler.drifting].sort(), ['L', 'M']);
  assert.ok(!['L', 'M'].includes(b.c.scaler.deviceClock(b.c.scaler.lastKnobs)));
});

test('every drift plan is home by its last bar, with 3s and 5s only where 15 bars bring them back', () => {
  for (const p of PROGRAMS.filter((x) => x.drift)) for (const [l, L] of Object.entries(p.drift.lanes)) assert.equal(((p.drift.bars - 1) * 32) % (L.steps * L.clock) === 0 || L.fills === L.steps && ((p.drift.bars - 1) * 32) % L.clock === 0, true, `${p.id} lane ${l}`);
});

test('HOLD and FREEZE: the drift still comes home every 16 bars', () => {
  for (const hold of [(c) => c.performer.steer('groove hold'), (c) => (c.frozen = c.now)]) {
    const { c, run, heard } = rig();
    run(60, (now) => now === 5 * TPB + 30 && hold(c));
    for (let b = 1; b < 60; b++) assert.equal(heard[b]['perc.3'], every(6, (b < 16 ? b - 1 : b % 16) * 32), `bar ${b}`);
  }
});
