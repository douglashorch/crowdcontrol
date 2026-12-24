// The drummer's note craft (conductor/craft.js): fewer fills per genre,
// take-aways and answer bars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROGRAMS } from '../conductor/programs.js';
import { programBar, CYCLE } from '../conductor/drummer.js';
import { ROW_PROGRAMS } from '../conductor/sounds.js';
import { craftOf, craftPlan, fillAt, takeAway, answerFor, AWAYS, ANSWERS, GENRE_CRAFT } from '../conductor/craft.js';

const rows = PROGRAMS.filter((p) => ROW_PROGRAMS.includes(p.id));
const count = (prog, opts = {}, cycles = 40) => {
  const n = { small: 0, big: 0, away: 0, answer: 0, turn: 0 };
  for (let i = 0; i < cycles * CYCLE; i++) for (const x of programBar(prog, { i, base: 2, seed: 11, ...opts }).notes) {
    if (x === 'small fill') n.small++;
    if (x === 'big fill') n.big++;
    if (x.startsWith('take-away:')) n.away++;
    if (x.startsWith('answer:')) n.answer++;
    if (x.startsWith('turn:')) n.turn++;
  }
  for (const k of Object.keys(n)) n[k] /= cycles;
  return n;
};
const by = (id) => PROGRAMS.find((p) => p.id === id);

test('craft: every variation on the rows has a craft, and every cycle still ends on the turn', () => {
  assert.equal(rows.length, 24);
  for (const prog of rows) {
    const c = craftOf(prog);
    assert.ok(GENRE_CRAFT[prog.genre], `${prog.id}: genre ${prog.genre}`);
    for (const k of c.aways) assert.ok(AWAYS[k], `${prog.id}: take-away ${k}`);
    for (const k of c.answer) assert.ok(ANSWERS[k], `${prog.id}: answer ${k}`);
    assert.equal(count(prog, {}, 8).turn, 1, `${prog.id}: one turn per cycle`);
  }
});

test('craft: the genre sets how often the drummer fills: techno and melodic seldom, house more, the breaks most', () => {
  const fills = (id) => { const n = count(by(id)); return n.small + n.big; };
  // before the craft every program played 4 small and 3 big fills per cycle
  assert.ok(fills('berlin') < 3, `berlin ${fills('berlin')}`);
  assert.ok(fills('afterlife') < 3.5, `afterlife ${fills('afterlife')}`);
  assert.ok(fills('classic') > fills('berlin'), 'house fills more than techno');
  assert.ok(fills('nuskool') > fills('classic'), 'the breaks fill more than house');
  // the variation leans it: minimal and hypnotic play no big fill at all
  assert.equal(count(by('minimal')).big, 0);
  assert.equal(count(by('hypnotic')).big, 0);
  assert.ok(count(by('hardhouse')).big > count(by('deep')).big);
});

test('craft: techno marks its lines by taking away, not by adding', () => {
  const n = count(by('berlin'));
  assert.ok(n.away > n.small + n.big, `berlin: ${n.away} take-aways, ${n.small + n.big} fills`);
  assert.ok(count(by('nuskool')).away < 1, 'the breaks almost never take away');
});

test('craft: a take-away never touches the floor or a snare', () => {
  for (const prog of rows) {
    for (let i = 0; i < 8 * CYCLE; i++) {
      const r = programBar(prog, { i, base: 2, seed: 11 });
      if (!r.notes.some((x) => x.startsWith('take-away:'))) continue;
      if (prog.floor === 'four') assert.ok(r.bar.hear.has('kick.1'), `${prog.id} bar ${i + 1}: the floor stays`);
      assert.equal(r.b % 4, 3, `${prog.id}: a take-away sits on a 4th bar`);
    }
  }
  for (const a of Object.values(AWAYS)) for (const l of a.lanes) assert.ok(!/^kick\.1$|^snare\./.test(l));
});

test('craft: an answer bar is bar 2 of a phrase, one hit on a lane that was silent, the same answer through the cycle', () => {
  let seen = 0;
  for (const prog of rows) {
    for (let c = 0; c < 6; c++) {
      const names = new Set();
      for (let b = 0; b < CYCLE; b++) {
        const r = programBar(prog, { i: c * CYCLE + b, base: 2, seed: 11 });
        const a = r.notes.find((x) => x.startsWith('answer:'));
        if (!a) continue;
        seen++;
        assert.equal(b % 4, 1, `${prog.id}: answers sit on bar 2 of 4`);
        names.add(a);
      }
      assert.ok(names.size <= 3, `${prog.id} cycle ${c}: ${[...names].join(' / ')}`);
    }
  }
  assert.ok(seen > 100);
  // an answer never takes a lane that already plays
  const plan = craftPlan(by('berlin'), 0, 1);
  const hear = new Set(['kick.1', 'kick.3', 'snare.3', 'snare.4', 'cymbals.1', 'perc.4']);
  const a = answerFor(plan, hear);
  if (a && !a.drop) assert.ok(!hear.has(`${a.part}.${a.lane}`));
});

test('craft: the room leans it: Busier fills more, Simpler fills less; a forced fill and a plain bar pass the craft by', () => {
  const prog = by('classic');
  const f = (busy) => { const n = count(prog, { busy }); return n.small + n.big; };
  assert.ok(f(2) > f(0) && f(0) > f(-2), `${f(-2)} < ${f(0)} < ${f(2)}`);
  assert.ok(programBar(prog, { i: 5, base: 2, seed: 11, force: { fill: 'big' } }).notes.includes('big fill'));
  for (let i = 0; i < CYCLE; i++) {
    const r = programBar(prog, { i, base: 2, seed: 11, force: { plain: true } });
    assert.ok(!r.notes.some((x) => /fill|take-away|answer:|turn:/.test(x)), `plain bar ${i + 1}`);
  }
  // fillAt: only 4th bars, bar 32 is the turn
  const plan = craftPlan(prog, 0, 3);
  for (let b = 0; b < 31; b++) if (b % 4 !== 3) assert.equal(fillAt(plan, b), null);
  assert.equal(fillAt(plan, 31), 'turn');
  assert.ok(takeAway(plan, 3, new Set(['kick.1', 'cymbals.1', 'perc.1'])));
});
