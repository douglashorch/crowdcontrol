import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, PART_RIDES, PART_ACCENTS, bandHands, partPlan, partsAt, partRest, partFlicksAt } from '../conductor/bandhands.js';
import { gesturePlan } from '../conductor/gestures.js';
import { PART_FX as FX, RACK_FX, TRACKS } from '../conductor/band.js';
import { ROW_PROGRAMS } from '../conductor/sounds.js';
import { GENRES } from '../conductor/programs.js';
import { Conductor } from '../conductor/conductor.js';

const LOW = { LOW: 1, SAWWAVE: 1, 'BASS SYNTH': 1, 'ACID SYNTH': 1, KEYS: 1, CINEMATICS: 1 }; // the lowest crowd macro of each rack
const HIGH = { LOW: 7, SAWWAVE: 7, 'BASS SYNTH': 7, 'ACID SYNTH': 7, KEYS: 7, CINEMATICS: 7 };
const ROOMS = [{}, { colour: -3, energy: 3, space: 3 }, { colour: 3, texture: 3, complexity: 3 }, { energy: -3, space: -3, complexity: -3, texture: -3 }];
const inRange = (fx, what) => {
  for (const [track, pulls] of Object.entries(fx)) {
    assert.ok(LOW[track], `${what}: ${track} is a part`);
    for (const [m, p] of Object.entries(pulls)) assert.ok(Number(m) >= LOW[track] && Number(m) <= HIGH[track] && p.amt > 0 && p.amt <= 1 && p.to >= 0 && p.to <= 127, `${what}: ${track} macro ${m}`);
  }
};

test('band hands: every variation has moves for every part, from its genre, and each differs', () => {
  for (const g of GENRES) {
    const seen = new Set();
    for (const id of g.programs) {
      const h = bandHands(id);
      assert.equal(h.genre, g.id);
      for (const part of PARTS) {
        assert.ok(h[part].length >= 2, `${id} ${part}`);
        for (const r of h[part]) assert.ok(PART_RIDES[r] && Object.keys(PART_RIDES[r].at(0.5)).every((m) => FX[part][m] !== undefined), `${id} ${part} ${r}`);
        for (const a of h.phrase[part]) assert.ok(a === null || PART_ACCENTS[a]);
      }
      seen.add(JSON.stringify([h.bass, h.lead, h.cine, h.rest]));
    }
    assert.equal(seen.size, g.programs.length, `${g.id}: every variation differs`);
  }
  assert.equal(bandHands('yours'), null);
});

test('band hands: only the crowd\'s macros (each rack its own numbers), in range, any room, whole cycles', () => {
  for (const prog of ROW_PROGRAMS) for (const crowd of ROOMS) for (let cycle = 0; cycle < 3; cycle++) for (let b = 0; b < 32; b++) for (const frac of [0, 0.3, 0.6, 0.8, 0.99]) {
    const g = partsAt(prog, { b, frac, cycle, seed: 9, crowd });
    if (g) inRange(g.fx, prog);
  }
  assert.equal(JSON.stringify(partPlan('deep', 4, 9)), JSON.stringify(partPlan('deep', 4, 9)), 'a cycle played again is the same');
});

test('band hands: the parts work with the drums: one filter at a time, at most three parts ride and never a whole group, rides end on the 8-bar line', () => {
  const colour = ['close', 'open', 'thin'];
  const drumFilter = ['dark', 'sink', 'lift', 'opening', 'djclose', 'hold', 'chop', 'telephone'];
  let rides = 0;
  for (const prog of ROW_PROGRAMS) for (const crowd of ROOMS) for (let cycle = 0; cycle < 12; cycle++) {
    const plan = partPlan(prog, cycle, 5, crowd);
    const drums = gesturePlan(prog, cycle, 5, crowd);
    for (let block = 0; block < 4; block++) {
      const here = PARTS.flatMap((p) => plan[p].rides.filter((r) => Math.floor(r.start / 8) === block).map((r) => ({ p, ...r })));
      rides += here.length;
      assert.ok(here.length <= 3, 'room for the others to rest');
      assert.ok(here.filter((r) => ['bass', 'low'].includes(r.p)).length <= 1, 'one of the two basses stays plain');
      assert.ok(here.filter((r) => ['lead', 'acid', 'keys'].includes(r.p)).length <= 2, 'one of the leads stays plain');
      for (const r of here) assert.equal((r.start + r.len) % 8, 0);
      const filters = here.filter((r) => colour.includes(r.id)).length;
      const drumRide = drums.rides.find((r) => Math.floor(r.start / 8) === block)?.id;
      assert.ok(filters <= (drumFilter.includes(drumRide) ? 0 : 1), `${prog}: one filter at a time`);
      if (block === 3) assert.ok(!here.some((r) => r.id === 'thin'), 'nothing thins out into the turn');
    }
    for (const p of PARTS) for (let i = 1; i < plan[p].rides.length; i++) {
      const [a, b] = [plan[p].rides[i - 1], plan[p].rides[i]];
      if (Math.floor(b.start / 8) - Math.floor(a.start / 8) === 1) assert.notEqual(a.id, b.id, 'not the same ride twice in a row');
    }
  }
  assert.ok(rides > 2000, 'the parts do ride');
});

test('band hands: a ride grows and is gone on the downbeat; the room\'s wish picks the rides', () => {
  const amt = (id, u) => Object.values(PART_RIDES[id].at(u))[0].amt;
  for (const id of ['veil', 'close', 'thin', 'growl', 'duck', 'wobble', 'echo']) assert.ok(amt(id, 0.95) > amt(id, 0.5) && amt(id, 0.5) > amt(id, 0.05), id);
  assert.ok(amt('shimmer', 1) < 0.01 && amt('open', 0.999) < 0.01, 'these two come back by themselves');
  const share = (crowd, ids) => {
    let hit = 0;
    let all = 0;
    for (const prog of ['classic', 'afterlife', 'nuskool', 'berlin']) for (let c = 0; c < 150; c++) for (const p of PARTS) for (const r of partPlan(prog, c, 5, crowd)[p].rides) {
      all += 1;
      if (ids.includes(r.id)) hit += 1;
    }
    return hit / all;
  };
  assert.ok(share({ space: 3 }, ['echo']) > share({}, ['echo']) + 0.04, 'vaster = more echo rides');
  assert.ok(share({ energy: 3 }, ['duck', 'growl']) > share({}, ['duck', 'growl']) + 0.04, 'more intense = more pump and growl');
  assert.ok(share({ complexity: 3 }, ['wobble']) > share({}, ['wobble']) + 0.04, 'busier = more wobble');
  assert.ok(share({ colour: -3 }, ['veil', 'close', 'open']) > share({}, ['veil', 'close', 'open']) + 0.02, 'darker = more closing');
});

test('band hands: the parts rest a little the room\'s way, inside limits; the bass least', () => {
  assert.equal(partRest('berlin', {}), null, 'a neutral room: every part rests clean');
  assert.equal(partRest('yours', { colour: 3 }), null);
  for (const prog of ['berlin', 'deep']) for (const mood of ['colour', 'energy', 'complexity', 'space', 'texture']) for (const n of [-3, -1, 1, 3]) {
    const s = partRest(prog, { [mood]: n }) ?? {};
    for (const [track, macros] of Object.entries(s)) {
      const part = Object.keys(TRACKS).find((k) => TRACKS[k] === track);
      for (const [m, v] of Object.entries(macros)) {
        assert.ok(Number(m) >= LOW[track] && Number(m) <= HIGH[track]);
        if (Number(m) === FX[part].colour) assert.ok(v >= 44 && v <= 84, 'the filter stays near clean');
        else assert.ok(v >= 0 && v <= 60);
      }
    }
  }
  const dark = partRest('berlin', { colour: -3 });
  assert.ok(dark['SAWWAVE'][RACK_FX.colour] >= 54, 'the filter leans half as far as before (2026-12-22)');
  assert.equal(dark['BASS SYNTH'][RACK_FX.colour], undefined, 'darker puts no filter on the bass');
  assert.ok(dark['BASS SYNTH'][RACK_FX.grit] > 20, 'but drive');
  const vast = partRest('berlin', { space: 3 });
  assert.ok(vast['BASS SYNTH'][RACK_FX.space] <= 20 && vast['SAWWAVE'][RACK_FX.space] > 20);
  assert.ok(partRest('berlin', { energy: -3 })['SAWWAVE'][RACK_FX.calm] > 0, 'the saw has an Energy Calm of its own now');
});

test('band hands: a tap is answered at once on every part, and gone after a bar', () => {
  const now = partFlicksAt({ texture: { dir: 1, age: 0.1 } });
  for (const part of PARTS) assert.equal(now[TRACKS[part]][FX[part].grit].amt, 0.45);
  inRange(now, 'flick');
  assert.equal(partFlicksAt({ texture: { dir: 1, age: 1 } }), null);
  const dark = partFlicksAt({ colour: { dir: -1, age: 0 } });
  assert.ok(dark['BASS SYNTH'][RACK_FX.grit].amt > 0 && !dark['BASS SYNTH'][RACK_FX.colour], 'the bass answers Darker with drive, not a filter');
  assert.ok(dark['SAWWAVE'][RACK_FX.colour].amt > 0.1);
  assert.deepEqual(Object.keys(partFlicksAt({ energy: { dir: -1, age: 0 } })).sort(), ['ACID SYNTH', 'BASS SYNTH', 'CINEMATICS', 'KEYS', 'LOW', 'SAWWAVE'], 'every part has a Calm');
});

test('band hands: in the conductor the parts are interpreted with the drums, flick on a tap, lean on the 8-bar line, and rest on "hands off"', () => {
  const c = new Conductor({ send: () => {}, log: () => {} });
  c.running = true;
  const d = c.performer.drummer;
  d.start('afterlife');
  d.last = { b: 1, cycle: 0, level: 2, act: null };
  c.nowBar = 2;
  c.lastTick = 96 + 10;
  assert.deepEqual(c.fxInterpreted(), Object.values(TRACKS));
  assert.deepEqual(Object.keys(c.fxStyle()), ['DRUMS'], 'a neutral room: the parts rest clean');
  c.addVotes({ vast: 1 });
  const pulls = c.fxPulls();
  assert.ok(pulls['SAWWAVE'][RACK_FX.space].amt >= 0.5 && pulls['CINEMATICS'][RACK_FX.space].amt >= 0.5, 'the tap is heard on the parts at once');
  assert.deepEqual(Object.keys(c.fxStyle()), ['DRUMS'], 'the resting sound waits for the line');
  c.crowdTurn(9);
  assert.ok(c.fxStyle()['SAWWAVE'][RACK_FX.space] > 0, 'now the lead rests with a little echo');
  // a ride of a part reaches the bridge under the part's track
  let found = null;
  for (let cycle = 0; cycle < 30 && !found; cycle++) {
    const r = partPlan('afterlife', cycle, d.seed, c.settled).lead.rides.find((x) => x.id === 'echo');
    if (r) found = { cycle, b: r.start + r.len - 1 };
  }
  assert.ok(found);
  c.flicks = {};
  d.last = { b: found.b, cycle: found.cycle, level: 2, act: null };
  c.nowBar = 50;
  c.lastTick = 49 * 96 + 80;
  assert.ok(c.fxPulls()['SAWWAVE'][RACK_FX.space].amt > 0.4);
  assert.match(c.state().hands.now, /Saw echo ride/);
  c.steer('hands off');
  assert.equal(c.fxPulls(), null);
  assert.equal(c.fxInterpreted(), null);
  assert.deepEqual(Object.keys(c.fxStyle()), ['DRUMS']);
});

test('band hands: every synth track moves by itself, and a muted one takes no ride from the others (2026-12-23)', () => {
  const alone = Object.fromEntries(PARTS.map((p) => [p, 0]));
  const rides = Object.fromEntries(PARTS.map((p) => [p, 0]));
  let withAcid = 0;
  let without = 0;
  for (const prog of ROW_PROGRAMS) for (let cycle = 0; cycle < 20; cycle++) {
    const plan = partPlan(prog, cycle, 5);
    const muted = partPlan(prog, cycle, 5, null, ['acid']);
    assert.equal(muted.acid.rides.length, 0);
    withAcid += plan.lead.rides.length + plan.keys.rides.length;
    without += muted.lead.rides.length + muted.keys.rides.length;
    for (let block = 0; block < 4; block++) {
      const here = PARTS.filter((p) => plan[p].rides.some((r) => Math.floor(r.start / 8) === block));
      for (const p of here) rides[p] += 1;
      if (here.length === 1) alone[here[0]] += 1;
    }
  }
  for (const p of PARTS) assert.ok(rides[p] > 100 && alone[p] > 0, `${p}: ${rides[p]} rides, ${alone[p]} alone`);
  assert.ok(without > withAcid, 'the saw and the keys get the room');
});

test('band hands: the conductor leaves muted tracks out; CINEMATICS only when all three parts are muted', () => {
  const c = new Conductor({ send: () => {}, log: () => {} });
  c.running = true;
  const d = c.performer.drummer;
  d.start('afterlife');
  const namesOver = (muted) => {
    c.scaler.has = { ...c.scaler.has, muted };
    const seen = new Set();
    for (let cycle = 0; cycle < 12; cycle++) for (let b = 0; b < 32; b++) {
      d.last = { b, cycle, level: 2, act: null };
      c.nowBar = 2;
      c.lastTick = 96 + 80;
      for (const n of c.hands()?.names ?? []) if (/ride|open|close|wobble|growl|pump|veil|shimmer|thin/.test(n)) seen.add(n.split(' ')[0]);
    }
    return seen;
  };
  assert.ok(['Saw', 'Acid', 'Keys', 'Cinematics', 'Low'].every((n) => namesOver([]).has(n)));
  assert.ok(!namesOver(['acid', 'sub']).has('Acid') && !namesOver(['acid', 'sub']).has('Low'));
  assert.ok(namesOver(['cine', 'amb']).has('Cinematics') && !namesOver(['cine', 'amb', 'fx']).has('Cinematics'));
});
