// The groove bar on the iPad (bridge/groovebar.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Drummer } from '../conductor/drummer.js';
import { grooveBar, COLORS, KIND, CELLS } from '../bridge/groovebar.js';
import { ONE_SHOTS } from '../conductor/moves.js';

const play = (prog, bars, move = null) => {
  const d = new Drummer({ seed: 11 });
  d.start(prog);
  for (let i = 0; i < bars; i++) d.bar();
  if (move) d.move(move);
  return d;
};
const bar = (d, extra = {}) => grooveBar({ lab: d.state(), launch: {}, hands: { on: true, now: 'Dark ride' }, music: { running: true }, ...extra }, { source: 'Live', bar: 45, beat: 3, playing: true });

test('groove bar: every kind of move has a colour, and every move button too', () => {
  for (const m of ONE_SHOTS) assert.ok(COLORS[KIND[m.id]], `${m.id} has a colour`);
  for (const k of ['small', 'big', 'away', 'answer', 'turn']) assert.ok(COLORS[KIND[k]], k);
  assert.notEqual(KIND.breakdown, KIND.drop);
  assert.notEqual(KIND.small, KIND.away);
});

test('groove bar: in a groove it shows the bar, the name, the knobs, and the next thing with its bars', () => {
  const d = play('berlin', 13);
  const g = bar(d);
  assert.deepEqual(g.sec, { text: 'GROOVE', color: 'g' });
  assert.equal(g.bar, '13 / 32');
  assert.equal(g.now, 'BERLIN WAREHOUSE TECHNO · LEVEL 2');
  assert.equal(g.knobs, 'KNOBS: Dark ride');
  assert.equal(g.status, 'LIVE 45.3');
  assert.deepEqual(g.next, { text: 'BIG FILL · 3 BARS', color: 'o' }); // berlin's one big fill is on bar 16
  // the track shows 16 bars at a time: bars 1-16, then 17-32
  assert.equal(g.cells.length, CELLS);
  assert.equal(CELLS, 16);
  assert.deepEqual(g.numbers, ['1', '5', '9', '13']);
  assert.ok(g.cells[12].now && !g.cells[12].past); // bar 13
  assert.ok(g.cells[3].past && !g.cells[14].past);
  assert.equal(g.cells[15].color, 'o'); // the big fill on bar 16
  assert.equal(g.cells.filter((c) => c.now).length, 1);
  // every bar has a colour: a plain bar is green, before and after it plays
  assert.ok(g.cells.every((c) => c.color));
  const plan = d.state().ahead;
  assert.equal(g.cells[plan.findIndex((e, n) => !e && n > 13 && n < 16)].color, 'g');
  // the second half of the cycle: bars 17-32, the turn at the end
  const late = bar(play('berlin', 27));
  assert.deepEqual(late.numbers, ['17', '21', '25', '29']);
  assert.equal(late.cells[15].color, 'r'); // the turn on bar 32
  assert.ok(late.cells[10].now);
});

test('groove bar: a pressed move is the next thing, and paints the bars where it plays in its colour', () => {
  const g = bar(play('nuskool', 21, 'breakdown'));
  assert.deepEqual(g.next, { text: 'BREAKDOWN · 4 BARS', color: 'b' });
  assert.deepEqual(g.numbers, ['17', '21', '25', '29']);
  for (let n = 8; n < 16; n++) assert.equal(g.cells[n].color, 'b', `bar ${n + 17}`); // bars 25-32: one blue block
  // while it plays, the big word is the move
  const d = play('nuskool', 21, 'breakdown');
  for (let i = 0; i < 5; i++) d.bar();
  const now = bar(d);
  assert.equal(now.sec.color, 'b');
  assert.match(now.sec.text, /^BREAKDOWN \d+\/12$/);
});

test('groove bar: a fill bar says so in its colour; the set, a queued groove and a stop show too', () => {
  const d = play('berlin', 16);
  assert.deepEqual(bar(d).sec, { text: 'BIG FILL', color: 'o' });
  const hold = bar(d, { launch: { next: { name: 'Minimal', bar: 49 } } });
  assert.deepEqual(hold.next, { text: 'MINIMAL · BAR 49', color: 'g' });
  const set = grooveBar({ lab: null, launch: {}, music: { running: true, section: 'break', bar: 3, of: 16, dropIn: 14 } }, null);
  assert.deepEqual(set.sec, { text: 'BREAKDOWN', color: 'b' });
  assert.equal(set.bar, '3 / 16');
  assert.deepEqual(set.next, { text: 'DROP · 14 BARS', color: 'r' });
  assert.ok(set.cells.every((c) => c.color === 'b')); // 16 bars of breakdown, all in its colour
  assert.equal(set.cells.filter((c) => c.past).length, 2);
  const off = grooveBar({ lab: null, launch: {}, music: { running: false } }, null);
  assert.equal(off.sec.text, 'STOPPED');
  assert.ok(off.cells.every((c) => !c.color && !c.now));
});

test('groove bar: the set rolls on: each section is a block as long as its bars, the page turns every 16 bars', () => {
  // bar 21 of the set: an intro of 16 bars is over, bar 5 of an 8-bar breakdown plays, a drop follows
  const trail = [...Array.from({ length: 16 }, (_, k) => ({ section: 'intro', k })), ...Array.from({ length: 5 }, (_, k) => ({ section: 'break', k }))].slice(-16);
  const g = grooveBar({ lab: null, launch: {}, music: { running: true, section: 'break', bar: 5, of: 8, dropIn: 4, played: 21, trail, next: { section: 'drop', len: 16 } } }, null);
  // the page shows the set's bars 17-32: 8 bars of breakdown (blue), then 8 of the drop (red)
  // (a drop is 4 bars of impact, then peak level)
  assert.equal(g.cells.map((c) => c.color).join(''), 'bbbbbbbbrrrrkkkk');
  assert.equal(g.cells.findIndex((c) => c.now), 4);
  assert.equal(g.cells.filter((c) => c.past).length, 4);
  assert.deepEqual(g.numbers, ['1', '5', '1', '5']); // each section counts its own bars
  assert.deepEqual(g.next, { text: 'DROP · 4 BARS', color: 'r' });
  // four bars earlier (bar 1 of the breakdown, the 17th bar): the same page, it did not jump
  const g2 = grooveBar({ lab: null, launch: {}, music: { running: true, section: 'break', bar: 1, of: 8, dropIn: 8, played: 17, trail: trail.slice(0, 12), next: { section: 'drop', len: 16 } } }, null);
  assert.equal(g2.cells.map((c) => c.color).join(''), 'bbbbbbbbrrrrkkkk');
  assert.equal(g2.cells.findIndex((c) => c.now), 0);
  // one bar before that: the end of the intro's page, all green and played
  const g3 = grooveBar({ lab: null, launch: {}, music: { running: true, section: 'intro', bar: 16, of: 16, dropIn: null, played: 16, trail: trail.slice(0, 11), next: { section: 'build', len: 16 } } }, null);
  assert.equal(g3.cells.map((c) => c.color).join(''), 'gggggggggggggggg');
  assert.equal(g3.cells.findIndex((c) => c.now), 15);
  assert.deepEqual(g3.next, { text: 'BUILD · NEXT BAR', color: 'o' });
  // a build is 8 bars of groove, then 8 bars that rise: not 16 bars in the fill colour
  const g4 = grooveBar({ lab: null, launch: {}, music: { running: true, section: 'build', bar: 3, of: 16, dropIn: null, played: 19, trail: [], next: { section: 'groove', len: 16 } } }, null);
  assert.equal(g4.cells.map((c) => c.color).join(''), 'ggggggggoooooooo');
  assert.deepEqual(g4.sec, { text: 'BUILD', color: 'g' });
});
