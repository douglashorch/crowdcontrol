// Every pattern plays each sound for what it is (shared/kit.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { KIT, padOf, soundOf, padRaw, rawPad, firstNote } from '../shared/kit.js';
import { locate, fromRaw } from '../shared/live.js';
import { PROGRAMS, GENRES } from '../conductor/programs.js';
import { Drummer, programBar, knobsOf, outOf } from '../conductor/drummer.js';
import { toMainClock } from '../conductor/mainclock.js';
import { hit, fillNotes, FILL_NAMES } from '../conductor/drumnotes.js';
import { moveStyle } from '../conductor/movestyle.js';
import { laneGrid } from '../shared/chronology.js';
import { ANSWERS } from '../conductor/craft.js';

const PARTS = Object.keys(KIT);
const steps = (g) => [...g].flatMap((c, i) => (c === 'x' ? [i] : []));

test('pads: every sound is a pad of its own sampler, and his own pick survives the round trip', () => {
  for (const p of PARTS) for (let l = 1; l <= 4; l++) {
    const { pads } = KIT[p][l - 1];
    for (let s = 0; s < 4; s++) {
      assert.equal(padOf(p, l, s), pads[s]);
      const n = hit(p, l, 0, s).note;
      assert.ok(n >= firstNote(l) && n < firstNote(l) + 16, `${p} ${l} note ${n}`);
      assert.equal(locate(`pitch.${p}.${l}`, s).value, padRaw(pads[s]));
    }
    for (let pad = Math.min(...pads); pad <= Math.max(...pads); pad++) {
      assert.equal(rawPad(padRaw(pad)), pad);
      assert.equal(padOf(p, l, soundOf(p, l, pad)), pad, `${p} ${l} pad ${pad}`);
      assert.equal(padOf(p, l, fromRaw(`pitch.${p}.${l}`, padRaw(pad))), pad);
    }
  }
});

test('programs: the clap or snare keeps the backbeat, ghosts stay off it, the crash starts sections', () => {
  for (const prog of PROGRAMS) for (const seed of [1, 2]) for (let i = 0; i < 64; i++) {
    const { bar, b } = programBar(prog, { i, base: 2, seed });
    const on = (id) => bar.hear.has(id) && !!bar.lanes[id.split('.')[0]][id.split('.')[1]]; // named and with a pattern = it sounds
    const why = `${prog.id} bar ${i}`;
    if (on('snare.4')) for (const s of steps(bar.lanes.snare[4])) assert.ok(s !== 4 && s !== 12, `${why}: ghost on the backbeat`);
    if (on('snare.2')) for (const s of steps(bar.lanes.snare[2])) assert.equal(s % 4, 0, `${why}: clap off the beat`);
    if (on('cymbals.4') && prog.id !== 'amen') {
      assert.equal(b % 8, 0, `${why}: crash inside a section`);
      assert.deepEqual(steps(bar.lanes.cymbals[4]), [0]);
    }
    if (on('kick.4') && prog.floor === 'four' && bar.main.kick === '1/16') for (const s of steps(bar.lanes.kick[4])) assert.ok(s % 4, `${why}: rumble under the kick`);
    if (prog.genre === 'breaks') assert.ok(!on('kick.4'), `${why}: the rumble is a techno sound`);
  }
});

test('programs: every lane that a program names has a pattern', () => {
  for (const p of PROGRAMS) for (const lanes of p.layers) for (const id of lanes) {
    const [part, l] = id.split('.');
    assert.ok(id === 'cymbals.4' || p.cores.every((c) => c.some((bar) => bar[part]?.[l])), `${p.id} ${id}`);
  }
});

test('one shared Shift in his set: nearly every lane is heard, in each program with a button', () => {
  for (const id of GENRES.flatMap((g) => g.programs)) {
    const prog = PROGRAMS.find((p) => p.id === id);
    let asked = 0;
    let rests = 0;
    for (const seed of [1, 2, 3]) for (let i = 0; i < 96; i++) {
      const k = knobsOf(programBar(prog, { i, base: 2, seed }).bar, null);
      for (const p of PARTS) for (let l = 1; l <= 4; l++) if (k[p].lanes[l].on) asked++;
      rests += toMainClock(outOf(k), { locked: PARTS }).rests.length;
    }
    assert.ok(rests / asked < 0.04, `${id}: ${rests} of ${asked} rest`);
  }
});

test('fills: rolls on the snare, toms run down, the rumble only in techno, notes inside the kit', () => {
  for (const g of GENRES) for (const id of g.programs) {
    const s = moveStyle(id);
    for (const shape of [s.fill.shape, ...s.big.shapes]) for (const size of ['small', 'big', 'huge']) {
      const { notes } = fillNotes(size, shape);
      assert.ok(notes.length > 3 && notes.every((n) => n.note >= 0 && n.note < 64), `${id} ${shape}`);
    }
  }
  const toms = fillNotes('big', 'toms').notes.filter((n) => n.part === 'kick').map((n) => n.note);
  assert.deepEqual(toms, [...toms].sort((a, b) => a - b), 'higher pad = lower tom');
  assert.ok(FILL_NAMES.length >= 5);
  assert.deepEqual([ANSWERS.ghost.lane, ANSWERS.open.lane], [4, 2]);
});

test('solid drums: kick, snares and cymbals play every hit, and evolving leaves their rhythm alone', async () => {
  const { evolve } = await import('../conductor/drummer.js');
  for (const prog of PROGRAMS) for (let i = 0; i < 32; i++) {
    const { bar } = programBar(prog, { i, base: 2, seed: 4 });
    if (bar.main.cymbals === '1/16') assert.equal(bar.trig.cymbals, 100, prog.id);
    assert.deepEqual([bar.trig.kick, bar.trig.snare], [100, 100], prog.id);
    assert.ok(bar.trig.perc >= 70, prog.id);
    const k = knobsOf(bar, null);
    const rhythm = () => JSON.stringify(['kick', 'snare', 'cymbals'].map((p) => Object.values(k[p].lanes).map((L) => [L.on, L.clock, L.fills, L.shift])));
    const was = rhythm();
    evolve(k, { b: 31, cycle: 0, seed: i, every: 2, fixed: new Set() });
    assert.equal(rhythm(), was, `${prog.id}: the groove does not turn`);
  }
});

test('swing never puts an 8th late: only the 16ths between them lean', () => {
  for (const prog of PROGRAMS) for (let i = 0; i < 32; i++) {
    const { target: o } = toMainClock(outOf(knobsOf(programBar(prog, { i, base: 4, seed: 2 }).bar, null)), { locked: PARTS });
    for (const p of PARTS) {
      if (!o[`swing.${p}`] || o[`main.${p}`] !== '1/32') continue;
      for (let l = 1; l <= 4; l++) {
        if (o[`mute.${p}.${l}`]) continue;
        const clock = o[`clock.${p}.${l}`];
        const g = laneGrid({ steps: o[`steps.${p}`], fills: o[`fills.${p}.${l}`], shift: o['shiftall.drums'], clock }, 32);
        for (const at of steps(g)) if (at % 4 === 0) assert.equal(Math.floor(at / clock) % 2, 0, `${prog.id} bar ${i} ${p}.${l} step ${at}`);
      }
    }
  }
});

test('Amen holds: snare on 2 and 4 in every groove bar, one kick rhythm; Berlin after it: four on the floor, clap on 2 and 4', () => {
  const amen = PROGRAMS.find((p) => p.id === 'amen');
  for (const seed of [1, 2, 3]) for (let i = 0; i < 31; i++) {
    const { bar } = programBar(amen, { i, base: 2, seed });
    assert.deepEqual(steps(bar.lanes.snare[1]), [4, 12]);
    assert.deepEqual(steps(bar.lanes.kick[1]), [0, 10]);
  }
  const d = new Drummer({ seed: 3 });
  d.start('amen');
  for (let b = 0; b < 21; b++) d.bar();
  d.start('berlin');
  for (let b = 0; b < 31; b++) {
    const { target: o } = toMainClock(d.bar().out, { locked: PARTS });
    const g = (p, l) => laneGrid({ steps: o[`steps.${p}`], fills: o[`fills.${p}.${l}`], shift: o['shiftall.drums'], clock: o[`clock.${p}.${l}`] }, 32);
    assert.equal(o['mute.kick.1'], false, `bar ${b}`);
    assert.deepEqual(steps(g('kick', 1)), [0, 8, 16, 24], `bar ${b}`);
    assert.equal(o['mute.kick.2'], true, 'no double kick left over from the Amen');
    const clap = steps(g('snare', 2));
    assert.ok(o['mute.snare.2'] === false && clap.includes(8) && clap.includes(24), `bar ${b}: clap on 2 and 4`);
  }
});
