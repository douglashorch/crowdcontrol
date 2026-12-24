import test from 'node:test';
import assert from 'node:assert/strict';
import { Conductor } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { CONDUCTOR_HUB, handsOffHub } from '../shared/live.js';

const play = (setup, bars) => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), log: () => {} });
  c.start();
  setup(c);
  for (let bar = 1; bar <= bars; bar++) for (let t = 0; t < c.ticksPerBar; t++) c.onTick({ bar, inBar: t, tick: (bar - 1) * c.ticksPerBar + t });
  return sent;
};
const isHub = (m) => String(m.key ?? '').startsWith('hub.');

test('his Hub ports are never sent: every groove, dark rooms, and the set without a groove', () => {
  assert.equal(CONDUCTOR_HUB, false);
  for (const id of [null, ...PROGRAMS.map((p) => p.id)]) for (const colour of [0, -3]) {
    const sent = play((c) => {
      if (id) c.performer.drummer.start(id);
      c.crowdSteps.colour = colour;
      c.settle?.();
    }, id ? 9 : 80);
    assert.ok(sent.some((m) => m.type === 'live'), `${id}: it plays`);
    assert.equal(sent.filter(isHub).length, 0, `${id} at ${colour}`);
  }
});

test('a port the plan wanted closed becomes a mute, but the melody keeps its clock', () => {
  const bar = () => ({ 'hub.kick.1': true, 'mute.kick.1': false, 'hub.cymbals.1': false, 'mute.cymbals.1': false, 'hub.perc.1': false, 'mute.perc.1': false });
  assert.deepEqual(handsOffHub(bar(), { keep: 'R' }), { 'mute.kick.1': false, 'mute.cymbals.1': false, 'mute.perc.1': true });
  assert.deepEqual(handsOffHub(bar(), { lab: true }), { 'mute.kick.1': false, 'mute.cymbals.1': false, 'mute.perc.1': false });
});
