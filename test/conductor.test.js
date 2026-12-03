import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BarClock } from '../conductor/clock.js';
import { Conductor, seeded } from '../conductor/conductor.js';
import { render, diff, home, steer, LAYERS } from '../conductor/form.js';
import { synthCC } from '../shared/synths.js';
import { muteCC, fillsCC } from '../shared/drums.js';

// Run a conductor on a simulated Live clock for `bars` bars.
function play(bars, { seed = 1, at = {} } = {}) {
  const sent = [];
  const logs = [];
  const c = new Conductor({ rng: seeded(seed), send: (m) => sent.push({ ...m, bar: clock.position().bar, inBar: clock.position().inBar }), log: (l) => logs.push(l) });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < bars * 96; t++) {
    clock.handle([0xf8]);
    const p = clock.position();
    if (p.inBar === 0 && at[p.bar]) at[p.bar](c);
  }
  return { sent, logs, c };
}

test('the clock counts bars and beats from Live pulses', () => {
  const c = new BarClock();
  c.handle([0xfa]);
  for (let i = 0; i < 96 * 2 + 24 + 1; i++) c.handle([0xf8]);
  assert.deepEqual([c.position().bar, c.position().beat], [3, 2]);
  c.handle([0xf2, 32, 0]); // song position: 32 sixteenths = bar 3
  assert.equal(c.position().bar, 3);
});

test('energy layers only add lanes as energy rises', () => {
  for (let e = 1; e < LAYERS.length; e++) {
    for (const [part, lanes] of Object.entries(LAYERS[e - 1])) {
      for (const l of lanes) assert.ok(LAYERS[e][part]?.includes(l), `energy ${e} keeps ${part} ${l}`);
    }
  }
});

test('every move the form makes is a real control', () => {
  for (const scene of [home(), { ...home(), energy: 5, mode: 'melodic', tone: 2, busy: 3, chapter: 3 }, { ...home(), breakdown: true, tone: -2, mode: 'techno' }]) {
    for (const m of diff(render(scene), {})) {
      if (m.type === 'drum') assert.ok(muteCC(m.part, m.lane, m.mute), m.key);
      else assert.ok(synthCC(m.part, m.control, m.value), `${m.key}=${m.value}`);
    }
  }
});

test('diff sends only what changed', () => {
  const a = render(home());
  assert.equal(diff(a, a).length, 0);
  const b = render({ ...home(), energy: 2 });
  assert.deepEqual(diff(b, a).map((m) => m.key).sort(), ['cymbals.2', 'snare.1']);
});

test('changes land on the last pulse before a bar line, phrases every 8 bars', () => {
  const { sent, logs } = play(64);
  // first plan goes out at once on bar 1; later ones on pulse 95 of the bar before
  for (const m of sent.filter((m) => m.bar > 1)) assert.equal(m.inBar, 95);
  const phraseBars = logs.filter((l) => l.startsWith('bar ')).map((l) => Number(l.split(' ')[1]));
  assert.deepEqual(phraseBars, [1, 9, 17, 25, 33, 41, 49, 57, 65]);
});

test('a long run keeps moving: no phrase without a change, energy in range', () => {
  const { c } = play(8 * 64, { seed: 7 });
  const h = c.history;
  assert.ok(h.every((x) => x.scene.energy >= 0 && x.scene.energy <= 5));
  assert.equal(h.filter((x) => x.moves === 0).length, 0, 'every phrase changes something');
  assert.ok(new Set(h.map((x) => x.scene.chapter)).size >= 2, 'chapters advance');
});

test('"drop" gives a breakdown with a snare roll, then the drop at full energy', () => {
  const { c, sent } = play(40, { at: { 3: (c) => c.steer('hit me with a drop') } });
  const h = c.history.filter((x) => !x.why.startsWith('steer'));
  const brk = h.find((x) => x.bar === 9);
  const drop = h.find((x) => x.bar === 17);
  assert.ok(brk.scene.breakdown, 'bar 9 is a breakdown');
  assert.equal(drop.why.split(' ')[0], 'drop');
  assert.ok(drop.scene.energy >= 4);
  const rolls = sent.filter((m) => m.type === 'fills' && m.bar >= 12 && m.bar <= 16).map((m) => m.fills);
  assert.deepEqual(rolls, [40, 70, 100, 127, 121]);
  for (const m of sent.filter((m) => m.type === 'fills')) assert.ok(fillsCC(m.part, m.lane, m.fills));
});

test('steering words', () => {
  assert.equal(steer(home(), 'make it darker').scene.tone, -1);
  assert.equal(steer(home(), "let's move towards techno").scene.mode, 'techno');
  assert.equal(steer(home(), 'more melodic, like Deadmau5').scene.mode, 'melodic');
  assert.equal(steer(home(), 'more melodic, like Deadmau5').scene.bias, 0, '"more" alone is not "fuller"');
  assert.equal(steer(home(), 'fuller').scene.bias, 1);
  assert.equal(steer(home(), 'banana').flags.understood, false);
});

test('votes nudge the song one step, scaled by the Crowd amount', () => {
  // amount 1: a room all pressing Darker during bars 1-8 makes it one step darker at bar 9
  const full = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ darker: 5 }); } } });
  assert.equal(full.c.scene.tone, -1);
  assert.equal(full.c.lastCrowd.button, 'darker');
  assert.equal(full.c.lastCrowd.bar, 9);
  assert.deepEqual(full.c.crowdMacros().colour, 0.4);

  // amount 0.25: four phrases of the same votes for one step
  const at = {};
  for (const bar of [3, 11, 19, 27]) at[bar] = (k) => { k.amount = 0.25; k.addVotes({ darker: 5 }); };
  const quarter = play(40, { at });
  assert.equal(quarter.c.lastCrowd.bar, 33, 'the step lands on the 4th phrase line');
  assert.equal(quarter.c.scene.tone, -1);

  // a split room pulls nowhere; amount 0 ignores votes
  const split = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ darker: 3, lighter: 3 }); } } });
  assert.equal(split.c.lastCrowd, null);
  const zero = play(17, { at: { 3: (k) => { k.amount = 0; k.addVotes({ darker: 9 }); } } });
  assert.equal(zero.c.lastCrowd, null);

  // already at the darkest: Darker votes change nothing more
  const edge = play(17, { at: { 3: (k) => { k.amount = 1; k.scene.tone = -2; k.addVotes({ darker: 5 }); } } });
  assert.equal(edge.c.scene.tone, -2);

  // each pair is a pair of opposites that touch only their own control
  const busy = play(17, { at: { 3: (k) => { k.amount = 1; k.scene.busy = 2; k.addVotes({ simpler: 4 }); } } });
  assert.equal(busy.c.lastCrowd.button, 'simpler');
  assert.equal(busy.c.crowdSteps.complexity, -1);
  const pull = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ intense: 3, calmer: 3 }); } } });
  assert.equal(pull.c.lastCrowd, null, 'Calmer and More intense cancel');
  // Space and Texture move only their macros
  const vast = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ vast: 4 }); } } });
  assert.equal(vast.c.lastCrowd.button, 'vast');
  assert.equal(vast.c.crowdMacros().space, 0.6);
});

test('the phones see where the song is and when the drop lands', () => {
  const { c } = play(12, { at: { 10: (k) => k.steer('drop') } });
  const m = c.music();
  assert.equal(m.running, true);
  assert.equal(m.dropIn, 25 - c.bar, 'next phrase starts bar 17, its 8 bars are the roll, drop on 25');
  const after = play(40, { at: { 10: (k) => k.steer('drop') } });
  assert.equal(after.c.music().dropIn, null, 'cleared once the drop lands');
  assert.equal(after.c.section, 'drop');
});
