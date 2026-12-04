import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Conductor, seeded } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { PolyPlayer, cellsOf, laneHits, pickLanes, PARTS } from '../conductor/polyplayer.js';
import { gridMessages, oscMessage } from '../bridge/polywrite.js';
import { locate, allKeys } from '../shared/live.js';

// A small bank shaped like sets/poly-bank.json.
const idea = (name, dark, base) => ({
  name,
  dark,
  from: [name],
  moods: [],
  mode: 'min',
  seqs: [[[base]], [[base], [base + 2], []], [[base + 4], [base + 2, base + 4]], [[base], [base + 1], [base + 2], [base + 3]]],
});
const BANK = Object.fromEntries(PARTS.map((p) => [p, [idea(`${p} a`, 0, 0), idea(`${p} b`, 3, 1), idea(`${p} c`, 5, 2)]]));

test('rows become grid cells counted from 1; rests stay empty', () => {
  assert.deepEqual(cellsOf([[0], [], [2, 4], [11], [12]]), [[1, 1], [3, 3], [3, 5], [4, 12]]);
});

test('lanes: hits per bar from the drum knobs, and the closest lane per sequencer', () => {
  const knobs = { 'main.kick': '1/16', 'fills.kick.1': 2, 'clock.kick.1': 1, 'fills.kick.2': 8, 'clock.kick.2': 2, 'main.cymbals': '1/16', 'fills.cymbals.1': 8, 'clock.cymbals.1': 1 };
  assert.deepEqual(laneHits(knobs), { Z: 4, Y: 8, R: 16 });
  assert.deepEqual(pickLanes('lead', laneHits(knobs)), ['Y', 'Y', 'Y', 'Y'], 'the lead: one steady lane');
  assert.deepEqual(pickLanes('bass', laneHits(knobs)), ['Z', 'Y', 'Y', 'Z']);
  assert.equal(pickLanes('lead', {}), null);
  assert.deepEqual(laneHits({ ...knobs, 'mute.kick.2': true }), { Z: 4, R: 16 }, 'a muted lane clocks nothing');
});

test('the player writes all twelve grids at first, then only when it changes an idea', () => {
  const p = new PolyPlayer({ bank: BANK, rng: seeded(2) });
  p.on = true;
  const first = p.bar({ plays: { lead: 2, cine: 1, bass: 4 }, k: 0, every: 4 });
  assert.equal(first.grids.length, 12);
  assert.equal(first.target['poly.lead.2.out'], true, 'the lead plays one sequencer: the riff');
  assert.equal(first.target['poly.lead.1.out'], false);
  assert.equal(first.target['poly.lead.3.out'], false);
  assert.equal(first.target['poly.lead.2.oct'], -12, 'the lead sits an octave down');
  assert.equal(first.target['poly.lead.2.trig'], 85);
  assert.equal(first.target['poly.bass.1.trig'], 100);
  assert.ok(first.target['poly.bass.4.trig'] < first.target['poly.bass.2.trig'], 'upper layers fire less often');
  assert.equal(first.target['poly.bass.4.out'], true);
  assert.equal(first.target['poly.lead.2.steps'], 3);
  assert.equal(first.target['poly.lead.2.clk2'], true);
  assert.equal(first.target['poly.lead.2.clk1'], false);
  let written = 0;
  for (let k = 1; k < 64; k++) written += p.bar({ plays: { lead: 4, cine: 4, bass: 4 }, k: k % 32, every: 4 }).grids.length;
  assert.ok(written < 4 * 16, 'grids are not rewritten every bar');
  const fresh = p.bar({ plays: {}, k: 0, fresh: true });
  assert.deepEqual(fresh.grids.map((g) => g.part), ['cine', 'cine', 'cine', 'cine'], 'a new groove: the cine first');
  assert.deepEqual(p.bar({ plays: {}, k: 1 }).grids, [], 'nothing in between');
  assert.deepEqual(p.bar({ plays: {}, k: 4 }).grids.map((g) => g.part)[0], 'bass', 'then the bass on the next 4-bar line');
  assert.equal(p.bar({ plays: {}, k: 8 }).grids[0].part, 'lead', 'then the lead');
  assert.deepEqual(p.state().waiting, {});
});

test('every key the player moves is a real Polymath control', () => {
  const p = new PolyPlayer({ bank: BANK, rng: seeded(4) });
  p.on = true;
  const known = new Set(allKeys());
  const knobs = { 'fills.kick.1': 4, 'fills.perc.2': 8 };
  for (let k = 0; k < 40; k++) {
    for (const [key, value] of Object.entries(p.bar({ plays: { lead: 4, cine: 4, bass: 4 }, k, every: 2 }, knobs).target)) {
      assert.ok(known.has(key), key);
      assert.ok(locate(key, value), key);
    }
  }
});

test('PolyWrite messages: the first time clear and set; after that only the cells that differ', () => {
  const m = gridMessages('068', 2, [[1, 3], [4, 5]]);
  assert.deepEqual(m, [
    ['/to', ['068II_to_note_grid']],
    ['/msg', ['clear']],
    ['/msg', ['setcell', 1, 3, 1]],
    ['/msg', ['setcell', 4, 5, 1]],
  ]);
  const before = new Set(['1,3', '4,5']);
  assert.deepEqual(gridMessages('068', 2, [[1, 3], [6, 2]], before), [
    ['/to', ['068II_to_note_grid']],
    ['/msg', ['setcell', 4, 5, 0]],
    ['/msg', ['setcell', 6, 2, 1]],
  ]);
  assert.deepEqual(gridMessages('068', 2, [[4, 5], [1, 3]], before), [], 'nothing changes: nothing sent');
  assert.equal(oscMessage('/msg', ['setcell', 16, 1, 1]).toString('hex'), '2f6d736700000000' + '2c73696969000000' + Buffer.from('setcell\0').toString('hex') + '000000100000000100000001');
});

test('in the conductor: "polymath on" stops the melody notes and writes grids instead', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), rng: seeded(5) });
  c.poly.bank = BANK;
  c.start();
  c.steer(`groove ${PROGRAMS[0].id}`);
  c.steer('polymath on');
  for (let b = 1; b <= 40; b++) {
    c.barLine(b);
    c.started = true;
  }
  assert.equal(c.melody.on, false);
  assert.ok(sent.some((m) => m.type === 'grid'));
  assert.equal(sent.filter((m) => m.type === 'note').length, 0);
  assert.ok(sent.some((m) => m.type === 'live' && m.key.startsWith('polyport.')), 'the player picks clock lanes');
  assert.ok(sent.some((m) => m.type === 'live' && /^poly\.\w+\.\d\.out$/.test(m.key) && m.value === true), 'some sequencers play');
  assert.equal(c.state().poly.on, true);
  c.steer('polymath off');
  assert.equal(c.poly.on, false);
});

test('without a phrase bank, "polymath on" says so and changes nothing', () => {
  const logs = [];
  const c = new Conductor({ send: () => {}, log: (l) => logs.push(l), rng: seeded(6) });
  c.steer('polymath on');
  assert.equal(c.poly.on, false);
  assert.ok(logs.some((l) => /no phrase bank/.test(l)));
});

test('when the drummer mutes a lane in use, the part moves to a running lane', () => {
  const p = new PolyPlayer({ bank: BANK, rng: seeded(7) });
  p.on = true;
  const knobs = { 'fills.kick.1': 2, 'fills.kick.2': 4, 'fills.cymbals.1': 8 };
  p.bar({ plays: { lead: 4, cine: 4, bass: 4 }, k: 0 }, knobs);
  assert.ok(p.parts.bass.lanes.includes('Y'));
  const r = p.bar({ plays: { lead: 4, cine: 4, bass: 4 }, k: 1 }, { ...knobs, 'mute.kick.2': true });
  assert.ok(!p.parts.bass.lanes.includes('Y'));
  assert.match(r.note, /went quiet/);
});

test('"new melody" waits for the next 4-bar line, then turns the parts over one by one', () => {
  const p = new PolyPlayer({ bank: BANK, rng: seeded(8) });
  p.on = true;
  p.bar({ plays: {}, k: 0 });
  const was = { ...Object.fromEntries(PARTS.map((x) => [x, p.parts[x].idea.name])) };
  p.renew();
  assert.deepEqual(p.bar({ plays: {}, k: 5 }).grids, [], 'mid-phrase: nothing yet');
  assert.equal(Object.keys(p.state().waiting).length, 3);
  const swaps = [];
  for (let k = 6; k <= 16; k++) for (const g of p.bar({ plays: {}, k }).grids) if (!swaps.includes(g.part)) swaps.push(g.part);
  assert.deepEqual(swaps, ['cine', 'bass', 'lead']);
  for (const x of PARTS) assert.notEqual(p.parts[x].idea.name, was[x]);
});

test('the lead never plays two sequencers at once, and never rotates or inverts', () => {
  const p = new PolyPlayer({ bank: BANK, rng: seeded(9) });
  p.on = true;
  for (let k = 0; k < 200; k++) {
    const t = p.bar({ plays: { lead: 4, cine: 2, bass: 2 }, k, every: 1 }).target;
    assert.equal([1, 2, 3, 4].filter((q) => t[`poly.lead.${q}.out`]).length, 1);
    for (let q = 1; q <= 4; q++) {
      assert.equal(t[`poly.lead.${q}.shift`], 1);
      assert.equal(t[`poly.lead.${q}.morph`], 0);
    }
  }
});
