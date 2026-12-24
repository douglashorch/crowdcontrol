import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Performer } from '../conductor/performer.js';
import { seeded } from '../conductor/conductor.js';
import { STYLE, STYLES, drumTarget } from '../conductor/grooves.js';
import { locate, allKeys } from '../shared/live.js';
import { compileDrum, laneGrid, laneSteps, pattern } from '../shared/chronology.js';

// What one lane plays in a bar, on the exact Chronology model
// (shared/chronology.js), from the settings the performer sends.
const PULSES = { '1/16': 16, '1/32': 32 };
function grid(t, part, lane) {
  const length = PULSES[t[`main.${part}`]];
  return laneGrid({ steps: laneSteps(part, lane, t[`steps.${part}`]), fills: t[`fills.${part}.${lane}`], shift: t[`shift.${part}.${lane}`], clock: t[`clock.${part}.${lane}`] }, length);
}
const at = (g) => [...g].flatMap((c, i) => (c === 'x' ? [i] : []));

function run(bars, { seed = 1, before, every } = {}) {
  const p = new Performer({ rng: seeded(seed) });
  before?.(p);
  const out = [];
  for (let i = 0; i < bars; i++) {
    every?.(p, i);
    out.push(p.bar());
  }
  return out;
}
const heard = (t, lane) => t[`hub.${lane}`] === true;

test('the model matches what Chronology plays (read from its patch)', () => {
  assert.deepEqual(pattern(8, 2), [true, false, false, false, true, false, false, false]);
  assert.deepEqual(pattern(8, 3).map((x) => (x ? 'x' : '.')).join(''), 'x..x..x.');
  assert.equal(laneGrid({ steps: 8, fills: 2, shift: 2, clock: 1 }), '..x...x...x...x.'); // Shift 3 on the knob
  assert.equal(laneGrid({ steps: 8, fills: 1, shift: 0, clock: 4 }), 'x...............'); // one hit every 32 pulses
  assert.equal(laneSteps('cymbals', 2, 8), 8); // the V4 rack: all four lanes follow Steps
  assert.equal(laneSteps('cymbals', 3, 8), 8);
});

test('every kit, fill, drop and roll compiles to Chronology settings exactly', () => {
  for (const s of STYLES) {
    const st = STYLE[s];
    for (const [p, lanes] of Object.entries(st.kit)) assert.equal(compileDrum(p, lanes).misses, 0, `${s} ${p} kit`);
    for (const [p, lanes] of Object.entries(st.fill.grids)) {
      // the fill's lanes plus the style's kit lanes the fill leaves on
      const used = new Set([...st.layers.flat(), ...Object.values(st.extras).flat(), ...st.fill.on]);
      const kept = Object.fromEntries(Object.entries(st.kit[p]).filter(([l]) => used.has(`${p}.${l}`) && !st.fill.off.includes(`${p}.${l}`)));
      assert.equal(compileDrum(p, { ...kept, ...lanes }).misses, 0, `${s} ${p} fill`);
    }
  }
});

test('every bar plays the grids it means to, in every style, energy, complexity and move', () => {
  const sounds = { kick: [0, 0, 0, 0], snare: [3, 0, 2, 1], cymbals: [1, 1, 0, 0], perc: [2, 0, 3, 0] };
  const bars = [['groove', 1, 99, false], ['groove', 7, 99, true], ['drop', 0, 99, false], ['break', 4, 4, false], ['break', 5, 3, false], ['break', 6, 2, false], ['break', 7, 1, false]];
  let n = 0;
  for (const style of STYLES) for (let energy = 0; energy <= 5; energy++) for (let C = 0; C <= 4; C++) for (let move = 0; move < 8; move++) {
    const percTurns = [0, 1, 2, 3].map((i) => (move + i * 3) % 8);
    for (const [section, k, rollBars, fill] of bars) {
      const { out, grids } = drumTarget({ style, drums: 'full', section, k, energy, C, rollBars, fill, spice: null, sounds, percTurns });
      for (const [lane, want] of Object.entries(grids)) {
        const [p, l] = lane.split('.');
        assert.equal(grid(out, p, +l), want, `${style} e${energy} C${C} move ${move} ${section} ${k} ${lane}`);
        n++;
      }
    }
  }
  assert.ok(n > 10000, `${n} lanes checked`);
});

test('techno, house and progressive: kick on every beat, clap on 2 and 4', () => {
  let checked = 0;
  for (const word of ['techno', 'house', 'progressive']) {
    for (const r of run(200, { seed: 3, before: (p) => p.steer(word) })) {
      const t = r.target;
      if (r.info.style !== word || r.info.drums !== 'full' || /fill|roll|drop:/.test(r.note)) continue;
      if (heard(t, 'kick.1')) {
        assert.deepEqual(at(grid(t, 'kick', 1)), [0, 4, 8, 12], `${word} kick bar ${r.k}`);
        checked++;
      }
      if (heard(t, 'snare.2')) assert.deepEqual(at(grid(t, 'snare', 2)), [4, 12], `${word} clap bar ${r.k}`);
    }
  }
  assert.ok(checked > 100, `checked ${checked} bars`);
});

test('the drop bar: kick on every beat, the long 808 and the crash once on the downbeat, no snare', () => {
  const bars = run(400, { seed: 2 });
  const drops = bars.filter((r) => r.section === 'drop' && r.k === 0);
  assert.ok(drops.length >= 2);
  for (const r of drops) {
    const t = r.target;
    assert.deepEqual(at(grid(t, 'kick', 1)), [0, 4, 8, 12]);
    assert.deepEqual(at(grid(t, 'kick', 2)), [0]);
    assert.deepEqual(at(grid(t, 'cymbals', 4)), [0]);
    for (const lane of ['kick.1', 'kick.2', 'cymbals.4']) assert.ok(heard(t, lane), lane);
    for (let l = 1; l <= 4; l++) assert.equal(heard(t, `snare.${l}`), false, `no snare ${l} on the drop bar`);
    assert.equal(t['main.snare'], '1/16');
  }
});

test('the roll climbs in the 4 bars before a drop and stops at the drop', () => {
  const bars = run(400, { seed: 2 });
  const drops = bars.map((r, i) => (r.section === 'drop' && r.k === 0 ? i : -1)).filter((i) => i > 4);
  assert.ok(drops.length >= 2, 'at least two drops');
  const want = [[0, 4, 8, 12], [0, 2, 4, 6, 8, 10, 12, 14], [...Array(16).keys()], [...Array(32).keys()]];
  for (const d of drops) {
    for (let b = 0; b < 4; b++) {
      const t = bars[d - 4 + b].target;
      assert.ok(heard(t, 'snare.1'), `roll heard ${4 - b} bars before the drop`);
      assert.deepEqual(at(grid(t, 'snare', 1)), want[b], `roll ${4 - b} bars before the drop`);
    }
    const last = bars[d - 1].target;
    for (let l = 1; l <= 4; l++) assert.equal(heard(last, `kick.${l}`), false, 'no kick in the last roll bar');
    // the drop drops into the hard bar; the roll is gone
    assert.equal(heard(bars[d].target, 'snare.1'), false);
  }
});

test('breaks: no four on the floor except the drop bar, a two-bar kick, and the style starts on a 4-bar line', () => {
  const bars = run(96, { every: (p, i) => i === 21 && p.steer('breakbeat') });
  const switched = bars.findIndex((r) => r.info.style === 'breaks');
  assert.ok(switched > 21 && switched <= 26);
  assert.equal(bars[switched].k % 4, 0);
  assert.ok(!bars.slice(21, 30).some((r) => r.section === 'break'), 'no breakdown forced');
  let two = 0;
  for (const r of bars.slice(switched)) {
    const t = r.target;
    if (r.info.drums !== 'full' || /drop:/.test(r.note)) continue;
    const kicks = new Set([1, 2, 3, 4].filter((l) => heard(t, `kick.${l}`)).flatMap((l) => at(grid(t, 'kick', l))));
    assert.ok(![0, 4, 8, 12].every((i) => kicks.has(i)), `bar ${r.k}: four on the floor in breaks`);
    if (heard(t, 'kick.2') !== heard(t, 'kick.3')) two++;
  }
  assert.ok(two > 10, 'the two-bar kick alternates');
});

test('"auto" lets the style move again', () => {
  const p = new Performer({ rng: seeded(1) });
  p.steer('house');
  assert.equal(p.s.styleLock, true);
  p.steer('auto');
  assert.equal(p.s.styleLock, false);
});

test('cymbal and percussion sounds change over the set; the kick and the clap keep theirs', () => {
  const bars = run(400, { seed: 4 });
  const seen = (key) => new Set(bars.map((r) => r.target[key]));
  assert.ok([1, 3].some((l) => seen(`pitch.cymbals.${l}`).size > 1), 'cymbals switch');
  assert.ok([1, 2, 3, 4].some((l) => seen(`pitch.perc.${l}`).size > 1), 'percussion switches');
  assert.ok([1, 2, 3, 4].some((l) => seen(`shift.perc.${l}`).size > 1), 'percussion turns');
  for (const l of [1, 3, 4]) assert.equal(seen(`pitch.kick.${l}`).size, 1);
  assert.deepEqual([...seen('pitch.kick.2')].sort(), [1, 3], 'the long kick is a full second on the drop only');
  assert.equal(seen('pitch.snare.2').size, 1);
});

test('the Chronology controls reach the right knobs with the right values', () => {
  const known = new Set(allKeys());
  for (const k of ['steps.kick.1', 'shift.cymbals.2', 'trig.perc', 'reset.snare', 'main.snare', 'pitch.perc.3']) assert.ok(known.has(k), k);
  // each lane's own Steps too, and Reset on each drum's rack (his unmapping, 2026-12-22)
  assert.deepEqual(locate('steps.cymbals.3', 5), { track: 'CHRONOLOGY', path: '0/0/2/0/0', index: 38, value: 5 });
  assert.equal(locate('steps.cymbals', 8), null);
  assert.deepEqual(locate('reset.perc', 'bar'), { track: 'CHRONOLOGY', path: '0/0/3', index: 6, value: 7 });
  assert.equal(locate('reset.perc', 'none').value, 0);
  // each lane's own Shift, on the Chronology (1-8, 1 = none)
  assert.deepEqual(locate('shift.snare.2', 2), { track: 'CHRONOLOGY', path: '0/0/1/0/0', index: 33, value: 3 });
  assert.equal(locate('shift.kick.1', 0).value, 1);
  assert.equal(locate('shift.kick', 0), null); // no more one Shift per drum
  assert.equal(locate('trig.kick', 100).value, 127);
  assert.equal(locate('reset.perc', 'bar').value, 7); // Bar
  assert.equal(locate('reset.perc', 5).value, 49); // 5 beats
  assert.deepEqual(locate('main.snare', '1/32'), { track: 'CHRONOLOGY', path: '0/0/1/0/0', index: 10, value: 0 });
  assert.equal(locate('main.snare', '1/16').value, 3);
  assert.deepEqual(locate('pitch.cymbals.4', 3), { track: 'CHRONOLOGY', path: '0/0/2', index: 4, value: 127 });
  assert.equal(locate('clock.kick.4', 16).value, 0); // / 16
});

test('trigger chance: the kick never gambles, the drop and the crash land, the build fills in', () => {
  const bars = run(600, { seed: 5 });
  for (const r of bars) assert.equal(r.target['trig.kick'], 100, `kick at bar ${r.k}`);
  const drops = bars.map((r, i) => (r.section === 'drop' && r.k === 0 ? i : -1)).filter((i) => i > 4);
  assert.ok(drops.length >= 2);
  for (const d of drops) {
    for (const p of ['kick', 'snare', 'cymbals', 'perc']) assert.equal(bars[d].target[`trig.${p}`], 100, `${p} on the drop bar`);
    // the 4 bars before the drop: the hats never thin out as the roll climbs
    const rise = [0, 1, 2, 3].map((b) => bars[d - 4 + b].target['trig.cymbals']);
    for (let b = 1; b < 4; b++) assert.ok(rise[b] >= rise[b - 1], `hats rise into the drop: ${rise}`);
    assert.equal(rise[3], 100);
  }
  for (const r of bars) if (r.target['hub.cymbals.4'] && r.k === 0) assert.equal(r.target['trig.cymbals'], 100, 'the crash lands');
});

test('trigger chance: the hats and percussion breathe at low energy and lock in at the peak', () => {
  const sounds = { kick: [0, 0, 0, 0], snare: [3, 0, 2, 1], cymbals: [1, 1, 0, 0], perc: [2, 0, 3, 0] };
  for (const style of STYLES) {
    const at = (energy, drums = 'full') => drumTarget({ style, drums, section: 'groove', k: 5, energy, C: 0, rollBars: 99, fill: false, spice: null, sounds, percTurns: [0, 0, 0, 0] }).out;
    for (const p of ['cymbals', 'perc']) {
      assert.ok(at(1)[`trig.${p}`] < at(5)[`trig.${p}`], `${style} ${p}`);
      assert.ok(at(3, 'tops')[`trig.${p}`] < at(3)[`trig.${p}`], `${style} ${p} thins in a breakdown`);
    }
  }
});

test('breaks: the snare gambles on ghost notes with the backbeat doubled', () => {
  const sounds = { kick: [0, 0, 0, 0], snare: [3, 0, 2, 1], cymbals: [1, 1, 0, 0], perc: [2, 0, 3, 0] };
  const g = { style: 'breaks', drums: 'full', section: 'groove', k: 5, energy: 3, C: 2, rollBars: 99, fill: false, spice: null, sounds, percTurns: [0, 0, 0, 0] };
  const { out, grids } = drumTarget(g);
  assert.equal(out['trig.snare'], 85);
  assert.deepEqual(at(grids['snare.1']), [4, 12]);
  assert.deepEqual(at(grids['snare.2']), [4, 12]);
  assert.equal(grids['snare.4'], '.x.x..x..x.x..x.');
  // not on a fill, and never in the other styles
  assert.equal(drumTarget({ ...g, fill: true }).out['trig.snare'], 100);
  for (const style of ['techno', 'house', 'progressive']) assert.equal(drumTarget({ ...g, style, energy: 5, C: 4 }).out['trig.snare'], 100);
});
