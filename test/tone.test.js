import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneGrid, turnAt, plays, scaleFor, nextScale } from '../conductor/tone.js';
import { Conductor } from '../conductor/conductor.js';
import { Drummer } from '../conductor/drummer.js';
import { PROGRAMS, genreOf } from '../conductor/programs.js';
import { DRUM_PARTS } from '../shared/live.js';

const TICKS = 96;
const heard = (out) => DRUM_PARTS.flatMap((p) => [1, 2, 3, 4].map((l) => `${p}.${l}`)).filter((id) => out[`mute.${id}`] === false && out[`hub.${id}`] !== false);
const barOf = (id, colour, n = 9) => {
  const d = new Drummer({ seed: 3 });
  d.start(id);
  d.crowd = { colour };
  let r;
  for (let i = 0; i < n; i++) r = d.bar();
  return r;
};

test('Darker takes the drums away step by step: percussion, hats, clap; the kick stays; a break keeps a snare', () => {
  for (const prog of PROGRAMS) {
    const sets = [0, -1, -2, -3].map((c) => heard(barOf(prog.id, c).out));
    for (const s of sets) assert.ok(s.includes('kick.1'), `${prog.id}: the kick plays`);
    for (let i = 1; i < 4; i++) for (const id of sets[i]) assert.ok(id === 'kick.4' || sets[i - 1].includes(id), `${prog.id} step ${i}: ${id} came in`);
    assert.ok(!sets[2].some((id) => /cymbals|perc/.test(id)), `${prog.id}: no hats or percussion at step 2`);
    const snares = sets[3].filter((id) => id.startsWith('snare'));
    if (genreOf(prog.id)?.id === 'breaks') assert.ok(snares.length <= 1);
    else assert.deepEqual(snares, [], `${prog.id}: kick only`);
  }
  assert.deepEqual(heard(barOf('berlin', -3).out), ['kick.1', 'kick.4']);
  assert.deepEqual(heard(barOf('amen', -3).out).filter((x) => x.startsWith('snare')), ['snare.1']);
});

test('Brighter only adds a little', () => {
  for (const prog of PROGRAMS) {
    const [a, b] = [heard(barOf(prog.id, 0).out), heard(barOf(prog.id, 3).out)];
    for (const id of a) assert.ok(b.includes(id), `${prog.id}: ${id} left`);
    assert.ok(b.length - a.length <= 3, `${prog.id}: ${b.length - a.length} more lanes`);
  }
});

test('Darker mutes and never closes a Hub port: those are his', () => {
  for (const prog of PROGRAMS) for (const colour of [-1, -2, -3]) {
    const { out } = barOf(prog.id, colour);
    assert.ok(Object.entries(out).every(([k, v]) => !k.startsWith('hub.') || v === true), `${prog.id} at ${colour}`);
  }
});

test('a Drop comes back full in a dark room', () => {
  const d = new Drummer({ seed: 3 });
  d.start('berlin');
  d.crowd = { colour: -3 };
  for (let i = 0; i < 4; i++) d.bar();
  d.move('drop');
  let full = false;
  for (let i = 0; i < 20; i++) {
    const r = d.bar();
    if (r.act?.id === 'drop' && r.act.k >= 2 && heard(r.out).some((id) => id.startsWith('cymbals'))) full = true;
  }
  assert.ok(full);
});

test('the grids: neutral is untouched; darker is fewer and lower, brighter higher', () => {
  const masks = Array.from({ length: 32 }, (_, c) => ([0, 3, 6].includes(c % 8) ? 1 << ((c * 5) % 12) : 0));
  const g = { masks, gate: 100 };
  const rows = (ms) => ms.flatMap((m) => [...Array(12).keys()].filter((r) => m & (1 << r)));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const part of ['lead', 'cine', 'bass']) {
    assert.equal(toneGrid(part, g, 0), g);
    const [dark, light] = [toneGrid(part, g, -2), toneGrid(part, g, 2)];
    for (const x of [dark, light]) assert.ok(x.masks.length === 32 && x.masks.every((m) => m >= 0 && m < 4096) && x.gate >= 10 && x.gate <= 400);
    assert.ok(dark.masks.filter(Boolean).length < masks.filter(Boolean).length, `${part}: fewer`);
    assert.ok(mean(rows(dark.masks)) < mean(rows(masks)) && mean(rows(light.masks)) > mean(rows(masks)), part);
    assert.ok(dark.gate > g.gate, `${part}: longer`);
    for (let b = 0; b < 4; b++) assert.ok(dark.masks.slice(b * 8, b * 8 + 8).some(Boolean), `${part}: every bar still plays`);
  }
});

test('lead and cine take turns; a held pad may lie under the lead', () => {
  for (const t of [-2, -1, 0, 1, 2]) for (let n = 0; n < 64; n++) {
    const turn = turnAt(n, t);
    assert.ok(!(plays('lead', turn, 'counter') && plays('cine', turn, 'counter')), 'never two melodies');
    assert.ok(plays('bass', turn));
  }
  assert.equal(turnAt(0, 2), 'lead');
  assert.equal(plays('cine', 'lead', 'pad'), true);
});

test('the scale ladder', () => {
  assert.deepEqual([-2, -1, 0, 1, 2].map((t) => scaleFor('Minor', t)), ['Phrygian', 'Phrygian', 'Minor', 'Dorian', 'Major']);
  assert.equal(scaleFor('Phrygian', -2), 'Phrygian');
  assert.equal(scaleFor('Hirajoshi', 2), null, 'a scale off the ladder is left alone');
  assert.equal(nextScale('Phrygian', 'Major'), 'Minor');
});

test('in the conductor: votes move the scale one step per 8 bars; his key is home; STOP puts it back', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => m.type === 'scale' && sent.push(m.name), log: () => {} });
  let live = [9, 'Minor'];
  c.liveKey(...live);
  c.start();
  c.steer('groove berlin');
  let bar = 1;
  const play = (n) => {
    for (let i = 0; i < n; i++) {
      c.barLine(bar++);
      if (sent.length) live = [live[0], sent.at(-1)];
      c.liveKey(...live);
    }
  };
  play(4);
  c.addVotes({ lighter: 4 });
  play(4);
  assert.deepEqual(sent, [], 'not before the 8-bar line');
  play(1);
  assert.deepEqual(sent, ['Dorian']);
  play(8);
  assert.deepEqual(sent, ['Dorian', 'Major']);
  assert.equal(c.homeKey.name, 'Minor', 'our own change is not his');
  // his Keyfinder moves the set to another key: that key stays
  sent.length = 0;
  live = [2, 'Minor'];
  c.liveKey(...live);
  play(24);
  assert.deepEqual(sent, [], 'left alone while the room stands still');
  c.addVotes({ darker: 8 });
  play(16);
  assert.equal(sent.at(-1), 'Phrygian');
  c.stop();
  assert.equal(sent.at(-1), 'Minor', 'STOP: his scale comes back');
  assert.equal(TICKS, 96);
});
