import test from 'node:test';
import assert from 'node:assert/strict';
import { gesturePlan, gesturesAt, planWords, HANDS, RIDES, ACCENTS } from '../conductor/gestures.js';
import { DRUM_FX as F } from '../conductor/band.js';
import { PROGRAMS } from '../conductor/programs.js';
import { Conductor } from '../conductor/conductor.js';

const SEEDS = [1, 2, 3, 77, 12345];
const drums = (g) => g?.fx.DRUMS ?? {};

test('hands: only macros 1-8 of the drums\' own Crowd FX rack, every pull in range', () => {
  for (const prog of Object.keys(HANDS)) {
    assert.ok(PROGRAMS.some((p) => p.id === prog), prog);
    for (const seed of SEEDS) for (let cycle = 0; cycle < 6; cycle++) for (let b = 0; b < 32; b++) for (const frac of [0, 0.3, 0.76, 0.9, 0.99]) {
      const g = gesturesAt(prog, { b, frac, cycle, seed });
      if (!g) continue;
      assert.deepEqual(Object.keys(g.fx), ['DRUMS']);
      for (const [m, p] of Object.entries(g.fx.DRUMS)) {
        assert.ok(Number(m) >= 1 && Number(m) <= 8, `macro ${m}`);
        assert.ok(p.amt > 0 && p.amt <= 1 && p.to >= 0 && p.to <= 127);
      }
    }
  }
  assert.equal(gesturesAt('yours', { b: 7, frac: 0.9 }), null, 'a program with no hands rests');
});

test('hands: a cycle played again is the same; another cycle is another plan', () => {
  const a = JSON.stringify(gesturePlan('berlin', 3, 42));
  assert.equal(JSON.stringify(gesturePlan('berlin', 3, 42)), a);
  const plans = new Set([0, 1, 2, 3, 4, 5, 6, 7].map((c) => JSON.stringify(gesturePlan('berlin', c, 42))));
  assert.ok(plans.size >= 6, 'cycles differ');
});

test('hands: a ride grows to the end of its block and is gone on the downbeat', () => {
  let rides = 0;
  for (const seed of SEEDS) for (let cycle = 0; cycle < 8; cycle++) {
    const plan = gesturePlan('berlin', cycle, seed);
    let before = null;
    for (const r of plan.rides) {
      rides += 1;
      assert.equal((r.start + r.len) % 8, 0, 'ends on an 8-bar line');
      if (before && before.start + before.len + 8 === r.start + r.len) assert.notEqual(r.id, before.id, 'never the same ride in two blocks in a row');
      before = r;
      const macro = F[Object.keys(RIDES[r.id].at(1))[0]];
      const amt = (b, frac) => drums(gesturesAt('berlin', { b, frac, cycle, seed }))[macro]?.amt ?? 0;
      const end = r.start + r.len - 1;
      assert.ok(amt(end, 0.99) > 0.45, `${r.id} is deep in its last bar`);
      assert.ok(amt(end, 0.99) > amt(r.start, 0.5), `${r.id} grows`);
      // the bar after: the ride is gone, unless the same kind starts again right there
      const [nb, nc] = end + 1 < 32 ? [end + 1, cycle] : [0, cycle + 1];
      const again = gesturePlan('berlin', nc, seed).rides.some((x) => x.id === r.id && x.start === nb);
      if (!again) assert.ok(!(gesturesAt('berlin', { b: nb, frac: 0, cycle: nc, seed })?.names ?? []).includes(RIDES[r.id].name), `${r.id} snaps back`);
    }
    // no Filter lift into the turn (the kick is out there)
    assert.ok(!plan.rides.some((r) => r.id === 'lift' && r.start + r.len === 32));
  }
  assert.ok(rides > 60, 'most blocks have a ride');
});

test('hands: the echo throw is the last beat only and rings out over half the next bar', () => {
  const at = (u) => ACCENTS.throw.at(u).throw?.amt ?? 0;
  assert.equal(at(0.5), 0);
  assert.equal(at(0.76), 0.9);
  assert.ok(at(1.25) > 0.4 && at(1.25) < 0.5);
  assert.equal(at(1.6), 0);
});

test('hands: every cycle ends on the turn: a throw, then the first kick in the room, dry again a bar later', () => {
  for (const seed of SEEDS) {
    assert.equal(gesturePlan('berlin', 2, seed).accents[31].id, 'turn');
    assert.ok(drums(gesturesAt('berlin', { b: 31, frac: 0.8, cycle: 2, seed }))[F.throw].amt > 0.8);
    const first = drums(gesturesAt('berlin', { b: 0, frac: 0, cycle: 3, seed }));
    assert.ok(Math.abs(first[F.room].amt - 0.6) < 1e-9 && first[F.room].to === 127, 'the room on the first kick');
    const later = drums(gesturesAt('berlin', { b: 0, frac: 0.9, cycle: 3, seed }));
    assert.ok(later[F.room].amt < 0.1, 'drying up');
    assert.equal(drums(gesturesAt('berlin', { b: 1, frac: 0, cycle: 3, seed }))[F.room], undefined);
  }
});

test('hands: the room steers them: energy = how deep, complexity = how often', () => {
  const seed = 9;
  const amtAt = (energy) => drums(gesturesAt('berlin', { b: 31, frac: 0.8, cycle: 1, seed, crowd: { energy } }))[F.throw].amt;
  assert.ok(amtAt(-3) < amtAt(0) && amtAt(0) <= amtAt(3));
  const count = (complexity) => {
    let n = 0;
    for (let c = 0; c < 40; c++) {
      const p = gesturePlan('berlin', c, seed, { complexity });
      n += p.rides.length + Object.keys(p.accents).length;
    }
    return n;
  };
  assert.ok(count(-3) < count(0) && count(0) < count(3));
  assert.ok(planWords('berlin', 0, seed).every((w) => /^bars? \d/.test(w)));
});

// --- in the conductor ---------------------------------------------------------

function playing(prog = 'berlin') {
  const c = new Conductor({ send: () => {}, log: () => {} });
  c.running = true;
  const d = c.performer.drummer;
  d.start(prog);
  return { c, d };
}

test('hands: the conductor plays them on Live\'s clock, a little ahead; a one-shot, HOLD and "hands off" rest them', () => {
  const { c, d } = playing();
  // find a bar with a throw on its last beat
  let cycle = 0;
  let bar = -1;
  for (; cycle < 20 && bar < 0; cycle++) {
    const p = gesturePlan('berlin', cycle, d.seed);
    bar = Number(Object.entries(p.accents).find(([, a]) => a.id === 'throw' && a.depth === 1)?.[0] ?? -1);
    if (bar >= 0) break;
  }
  assert.ok(bar >= 0);
  d.last = { b: bar, cycle, level: 2, act: null };
  c.nowBar = 10;
  c.lastTick = 9 * 96 + 80; // bar 10, pulse 80 of 96: the last beat
  assert.ok(c.fxPulls().DRUMS[F.throw].amt > 0.8, 'the throw plays');
  assert.match(c.state().hands.now, /Echo throw/);
  c.lastTick = 9 * 96 + 40;
  assert.equal(c.fxPulls()?.DRUMS?.[F.throw], undefined, 'not before the last beat');
  // the next bar is worked out 6 pulses early: until the line is near, the bar before still plays
  d.last = { b: (bar + 1) % 32, cycle, level: 2, act: null };
  c.nowBar = 11;
  c.lastTick = 9 * 96 + 91;
  assert.ok(c.fxPulls().DRUMS[F.throw].amt > 0.8, 'still the last beat of the bar before');
  c.lastTick = 9 * 96 + 95; // within the look-ahead: the new bar starts (the tail)
  assert.ok(c.fxPulls().DRUMS[F.throw].amt > 0.8);
  // a one-shot takes the macros
  c.lastTick = 9 * 96 + 80;
  c.nowBar = 10;
  d.last = { b: bar, cycle, level: 2, act: { id: 'breakdown', k: 2, len: 12, n: 0 } };
  c.now = { act: d.last.act };
  assert.equal(c.fxPulls().DRUMS[F.throw], undefined);
  assert.ok(c.fxPulls().DRUMS[F.sweep], 'the breakdown\'s own pulls');
  c.now = { act: null };
  d.last = { b: bar, cycle, level: 2, act: null };
  d.hold = d.last;
  assert.equal(c.fxPulls(), null, 'HOLD rests the hands');
  d.hold = null;
  assert.ok(c.steer('hands off').understood);
  assert.equal(c.fxPulls(), null);
  assert.equal(c.state().hands.on, false);
  c.steer('hands on');
  assert.ok(c.fxPulls().DRUMS[F.throw]);
  // a program with no hands yet
  const other = playing('psy');
  other.d.last = { b: 7, cycle: 1, level: 2, act: null };
  other.c.nowBar = 10;
  other.c.lastTick = 9 * 96 + 80;
  assert.equal(other.c.fxPulls(), null);
});

// --- the interpreter: the room's wish, not the room's hand ---------------------

import { wish, restLean, flicksAt } from '../conductor/gestures.js';
import { soundAt } from '../conductor/sounds.js';
import { crowdFx } from '../bridge/crowd-fx.js';
import { BUTTONS } from '../shared/buttons.js';

test('interpreter: the room\'s wish picks the gestures (darker = dark rides and sinks, lighter = lifts, grittier = drive)', () => {
  const share = (crowd, ids) => {
    let hit = 0;
    let all = 0;
    for (let c = 0; c < 200; c++) for (const r of gesturePlan('berlin', c, 5, crowd).rides) {
      all += 1;
      if (ids.includes(r.id)) hit += 1;
    }
    return hit / all;
  };
  assert.ok(share({ colour: -3 }, ['dark', 'sink']) > share({}, ['dark', 'sink']) + 0.05);
  assert.ok(share({ colour: 3 }, ['lift']) > share({}, ['lift']) + 0.03); // a lift never plays twice in a row or into the turn, so its share tops out lower
  assert.ok(share({ texture: 3 }, ['drive']) > share({}, ['drive']) + 0.15);
  assert.ok(share({ energy: 3 }, ['pump', 'drive']) > share({}, ['pump', 'drive']) + 0.1);
  const throws = (crowd) => {
    let n = 0;
    for (let c = 0; c < 200; c++) n += Object.values(gesturePlan('berlin', c, 5, crowd).accents).filter((a) => a.id === 'throw').length;
    return n;
  };
  assert.ok(throws({ space: -3 }) < throws({}) && throws({}) < throws({ space: 3 }), 'vaster = more echo throws');
  assert.equal(wish().dark, 1);
});

test('interpreter: the sound rests a little the room\'s way, inside safe limits, and only for a program with hands', () => {
  const base = soundAt('berlin', 0);
  assert.deepEqual(restLean('berlin', base, {}), base, 'a neutral room changes nothing');
  assert.deepEqual(restLean('psy', { [F.sweep]: 64 }, { colour: -3 }), { [F.sweep]: 64 }, 'no hands: untouched');
  const dark = restLean('berlin', base, { colour: -3 });
  assert.ok(dark[F.sweep] < base[F.sweep] && dark[F.sweep] >= 44, 'darker: a little low-pass, never far');
  assert.ok(dark[F.smooth] > base[F.smooth]);
  for (const mood of ['colour', 'energy', 'complexity', 'space', 'texture']) for (const n of [-3, 3]) for (const b of [0, 31]) {
    const s = restLean('berlin', soundAt('berlin', b), { [mood]: n });
    assert.ok(s[F.sweep] >= 44 && s[F.sweep] <= 84, 'the filter stays near clean');
    assert.ok(s[F.room] <= 45, 'the long room stays low');
    assert.ok(s[F.stutter] <= 10, 'the stutter stays rare');
    for (const v of Object.values(s)) assert.ok(v >= 0 && v <= 127);
  }
});

test('interpreter: a tap is answered at once, full for half a bar, gone after one', () => {
  const amt = (age) => flicksAt({ texture: { dir: 1, age } })?.pulls[F.grit]?.amt ?? 0;
  assert.equal(amt(0), 0.45);
  assert.equal(amt(0.4), 0.45);
  assert.ok(amt(0.75) > 0.2 && amt(0.75) < 0.25);
  assert.equal(amt(1), 0);
  assert.equal(flicksAt({ colour: { dir: -1, age: 0.1 } }).pulls[F.sweep].to, 0, 'Darker pulls toward the low-pass');
  assert.match(flicksAt({ space: { dir: 1, age: 0 } }).names[0], /Bigger/);
  assert.equal(flicksAt({}), null);
});

test('interpreter: in the conductor a tap flicks now, and the lasting change waits for the 8-bar line', () => {
  const { c, d } = playing();
  d.last = { b: 1, cycle: 0, level: 2, act: null }; // cycle 1 bar 2: find a quiet spot below
  c.nowBar = 2;
  c.lastTick = 96 + 10;
  const grittier = BUTTONS.find((b) => b.id === 'grittier');
  const before = c.fxStyle();
  c.addVotes({ grittier: 1 });
  assert.ok(c.fxPulls().DRUMS[F.grit].amt >= 0.45, 'the tap is heard at once');
  assert.match(c.state().hands.now, /the room: Dirtier/);
  assert.deepEqual(c.fxStyle(), before, 'the resting sound has not moved yet');
  assert.deepEqual(c.fxInterpreted(), ['BASS SYNTH', 'LOW', 'SAWWAVE', 'ACID SYNTH', 'KEYS', 'CINEMATICS', 'DRUMS']);
  c.crowdTurn(9); // the 8-bar line: the music takes the room's steps
  assert.ok(c.fxStyle().DRUMS[F.grit] > before.DRUMS[F.grit], 'now the sound rests grittier');
  c.lastTick = 96 + 10 + 96; // a bar later the flick is gone
  const later = c.fxPulls()?.DRUMS?.[F.grit];
  assert.ok(!later || later.to !== 127 || later.amt < 0.45);
  assert.ok(grittier.dir === 1);
  c.steer('hands off');
  assert.equal(c.fxInterpreted(), null, 'hands off: the room turns the macros directly again');
  const other = playing('psy');
  assert.equal(other.c.fxInterpreted(), null, 'a program with no hands keeps the direct line');
});

test('interpreter: the bridge takes the room\'s hand off an interpreted track, without a jump, and gives it back', async () => {
  const sent = [];
  let t = 0;
  const cfg = { tracks: [{ track: 'DRUMS', device: 'DRUM', macros: [{ macro: 15, mood: 'space', home: 0, reach: 1.667 }] }] };
  const live = { send: (addr, args) => sent.push(args), trackIndex: async () => 0, ask: async (addr, ids) => {
    if (addr.endsWith('devices/name')) return [...ids, 'DRUM Group Rack V1'];
    if (addr.endsWith('class_name')) return [...ids, 'DrumGroupDevice'];
    if (addr.endsWith('parameters/name')) return [...ids, ...Array.from({ length: 17 }, (_, i) => `Macro ${i}`)];
    if (addr.endsWith('parameters/max')) return [...ids, ...Array(17).fill(127)];
    return null;
  } };
  const st = { taken: null };
  const fx = crowdFx({ live, config: cfg, out: () => ({ space: 0.8 }), style: () => ({ DRUMS: { 15: 20 } }), interpreted: () => st.taken, log: () => {}, now: () => t });
  const last = () => sent[sent.length - 1][3].valueOf();
  await fx.resolveAll();
  fx.tick();
  assert.equal(last(), 127, 'direct: 4 taps Vaster take the room all the way');
  st.taken = ['DRUMS'];
  t += 1000;
  fx.tick();
  assert.ok(last() < 127 && last() > 20, 'the room\'s push fades out');
  t += 5000;
  fx.tick();
  assert.equal(last(), 20, 'interpreted: the macro rests on the sound; the room does not turn it');
  st.taken = null;
  t += 10000;
  fx.tick();
  assert.equal(last(), 127, 'and back');
});

// --- genre -> variation -> moves ------------------------------------------------

import { ROW_PROGRAMS } from '../conductor/sounds.js';
import { GENRES } from '../conductor/programs.js';

test('hands: every variation on the rows has its own moves, from its genre\'s vocabulary', () => {
  for (const g of GENRES) {
    const seen = new Set();
    for (const id of g.programs) {
      const h = HANDS[id];
      assert.ok(h, `${id} has hands`);
      assert.equal(h.genre, g.id, `${id} is ${g.id}`);
      for (const r of [...h.rides, ...h.last]) assert.ok(RIDES[r], `${id}: ride ${r}`);
      for (const a of [...h.phrase, h.small, h.turn]) assert.ok(a === null || ACCENTS[a], `${id}: accent ${a}`);
      assert.ok(h.last.length >= 2, `${id}: the last block has a choice`);
      assert.ok(!h.last.some((r) => ['lift', 'hold', 'chop', 'telephone'].includes(r)), `${id}: nothing that thins the lows into the turn`);
      seen.add(JSON.stringify([h.rides, h.last, h.phrase, h.small, h.turn, h.rest]));
    }
    assert.equal(seen.size, g.programs.length, `${g.id}: every variation differs`);
  }
  assert.equal(Object.keys(HANDS).length, ROW_PROGRAMS.length);
  // the genres differ in how a cycle turns and how a phrase ends
  assert.equal(HANDS.afterlife.turn, 'turnroom');
  assert.equal(HANDS.nuskool.turn, 'turnstutter');
  assert.ok(!HANDS.afterlife.phrase.includes('stutter'), 'melodic techno does not stutter');
  assert.ok(HANDS.classic.rides.includes('djclose'), 'house has the DJ filter');
  assert.ok(HANDS.amen.rides.includes('telephone'), 'breaks have the telephone');
});

test('hands: every gesture of every variation stays on macros 1-8 and in range, through whole cycles and any room', () => {
  const rooms = [{}, { colour: -3, energy: 3, space: 3 }, { colour: 3, texture: 3, complexity: 3 }, { energy: -3, space: -3, complexity: -3, texture: -3 }];
  for (const prog of ROW_PROGRAMS) for (const crowd of rooms) for (let cycle = 0; cycle < 3; cycle++) {
    assert.equal(gesturePlan(prog, cycle, 3, crowd).accents[31].id, HANDS[prog].turn);
    for (let b = 0; b < 32; b++) for (const frac of [0, 0.13, 0.5, 0.76, 0.9, 0.99]) {
      const g = gesturesAt(prog, { b, frac, cycle, seed: 3, crowd });
      if (!g) continue;
      for (const [m, p] of Object.entries(g.fx.DRUMS)) assert.ok(Number(m) >= 1 && Number(m) <= 8 && p.amt > 0 && p.amt <= 1 && p.to >= 0 && p.to <= 127, `${prog} macro ${m}`);
    }
    const s = restLean(prog, soundAt(prog, 31), crowd);
    for (const v of Object.values(s)) assert.ok(v >= 0 && v <= 127);
  }
});

test('hands: the new shapes: the opening closes then opens, the chops cut on beats 2 and 4, the hold is held, the telephone is a band', () => {
  const sweep = (id, u) => RIDES[id].at(u).sweep?.amt ?? 0;
  assert.ok(sweep('opening', 0.125) > sweep('opening', 0.01) && sweep('opening', 0.125) > sweep('opening', 0.6) && sweep('opening', 0.99) < 0.02);
  assert.deepEqual([0.05, 0.2, 0.3, 0.45, 0.55, 0.7, 0.8, 0.95].map((u) => sweep('chop', u) > 0), [false, true, false, true, false, true, false, true]);
  assert.equal(sweep('hold', 0.1), 0.5);
  assert.equal(sweep('hold', 0.9), 0.5);
  assert.equal(RIDES.hold.at(0.5).sweep.to, 127);
  const tel = RIDES.telephone.at(0.5);
  assert.ok(tel.sweep.to === 127 && tel.smooth.to === 127, 'no lows and no top');
  assert.ok(Math.abs((RIDES.shimmer.at(0.5).calm.amt) - 0.7) < 1e-9 && RIDES.shimmer.at(1).calm.amt < 0.01, 'the shimmer comes back by itself');
  const rt = (u) => ACCENTS.roomthrow.at(u).room?.amt ?? 0;
  assert.deepEqual([rt(0.5), rt(0.8), rt(1.6)], [0, 0.6, 0]);
});
