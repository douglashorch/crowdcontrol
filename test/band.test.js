import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandAt, TEXTURES, textureOf, TRACKS, DRUM_FX, RACK_FX, FILTER, ECHO, fxPulls } from '../conductor/band.js';
import { crowdFx, HOLD_BARS } from '../bridge/crowd-fx.js';
import { crowdTrigger } from '../bridge/crowd-trigger.js';
import { Drummer } from '../conductor/drummer.js';

const SWEEP = 1;
const { push: PUSH, stutter: STUTTER, room: ROOM } = DRUM_FX;

test('band: a build opens every colour filter and fills lead and cine in, rising to the crash', () => {
  const at = (k, frac = 0) => bandAt({ id: 'build', k, len: 8 }, frac);
  const early = at(0);
  const late = at(7, 0.99);
  for (const part of ['bass', 'lead', 'cine']) {
    const f = FILTER(part);
    assert.ok((early.fx[TRACKS[part]]?.[f]?.amt ?? 0) < 0.1, `${part} starts near the room`);
    assert.ok(late.fx[TRACKS[part]][f].amt > 0.55 && late.fx[TRACKS[part]][f].to === 127, `${part} opens`);
  }
  assert.deepEqual(['bass', 'low', 'lead', 'acid', 'keys', 'cine'].map(FILTER), [1, 1, 1, 1, 1, 1], 'the Colour Filter of each rack');
  assert.deepEqual(['bass', 'low', 'lead', 'acid', 'keys', 'cine'].map(ECHO), [7, 7, 7, 7, 7, 7], 'the Space Echo of each rack');
  for (const [part, group] of [['low', 'bass'], ['acid', 'lead'], ['keys', 'lead']]) assert.deepEqual(late.fx[TRACKS[part]][FILTER(part)], late.fx[TRACKS[group]][FILTER(group)], `a move takes ${part} along with the ${group}`);
  assert.equal(late.fx.LOW[RACK_FX.calm], undefined, 'Energy Calm is not a filter');
  assert.ok(late.fx.DRUMS[SWEEP].to === 127 && late.fx.DRUMS[SWEEP].amt > 0.65, 'the drums rise into high-pass');
  assert.ok(late.fx.DRUMS[ROOM].to === 127 && late.fx.DRUMS[ROOM].amt > 0.55, 'and into the room');
  assert.equal(at(5, 0).fx.DRUMS[STUTTER], undefined, 'no stutter until the last 2 bars');
  assert.ok(at(6, 0.5).fx.DRUMS[STUTTER].amt > 0.2 && late.fx.DRUMS[STUTTER].amt > 0.95, 'then it stutters harder and harder');
  assert.ok(late.trig.lead.amt > 0.95 && late.trig.lead.to === 100);
  assert.equal(late.trig.bass, undefined, 'the bass stays the floor');
  assert.ok(at(3, 0.5).fx['SAWWAVE'][FILTER('lead')].amt > at(3, 0).fx['SAWWAVE'][FILTER('lead')].amt, 'it sweeps inside a bar too');
});

test('band: a drop sinks the bass and drums into the low-pass over its 2 bars, then lets go on the impact', () => {
  const roll = bandAt({ id: 'drop', k: 1, len: 10 }, 0.9);
  assert.ok(roll.fx['BASS SYNTH'][RACK_FX.colour].to === 0 && roll.fx['BASS SYNTH'][RACK_FX.colour].amt > 0.8);
  assert.ok(roll.trig.bass.amt > 0.9, 'the crowd\'s bass thins out under the roll');
  assert.deepEqual(roll.fx.DRUMS[ROOM], { to: 127, amt: 0.7 }, 'the last bar before the impact washes into the room');
  assert.equal(bandAt({ id: 'drop', k: 0, len: 10 }, 0.5).fx.DRUMS[ROOM], undefined);
  const impact = bandAt({ id: 'drop', k: 2, len: 10 }, 0);
  assert.deepEqual([impact.fx, impact.trig], [{ DRUMS: { [PUSH]: { to: 127, amt: 0.7 } } }, {}], 'on the impact every knob goes back; the drums hit harder');
  assert.deepEqual(bandAt({ id: 'drop', k: 2, len: 10 }, 0.6).fx, {}, 'for half a bar');
});

test('band: each breakdown press brings the next texture; each one filters out the right parts and comes back with the rise', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => textureOf(n).id), ['bass', 'melody', 'pads', 'strip', 'bass']);
  const deep = (n) => bandAt({ id: 'breakdown', k: 2, len: 12, n }, 0);
  const bassAlone = deep(0);
  assert.equal(bassAlone.name, 'Breakdown: Bass alone');
  assert.ok(bassAlone.trig.lead.amt === 1 && bassAlone.trig.cine.amt === 1 && !bassAlone.trig.bass);
  assert.equal(bassAlone.fx['SAWWAVE'][FILTER('lead')].to, 0);
  assert.equal(bassAlone.fx['CINEMATICS'][FILTER('cine')].to, 0);
  const melody = deep(1);
  assert.ok(melody.trig.bass.amt === 1 && !melody.trig.lead);
  const pads = deep(2);
  assert.ok(pads.trig.bass && pads.trig.lead && !pads.trig.cine && pads.fx['CINEMATICS'][ECHO('cine')].to === 127);
  const strip = deep(3);
  assert.ok(['bass', 'lead', 'cine'].every((p) => strip.trig[p].amt === 0.5));
  const rising = bandAt({ id: 'breakdown', k: 6, len: 12, n: 0 }, 0);
  assert.ok(rising.trig.lead.amt > 0.4 && rising.trig.lead.amt < 0.6, 'half way back by the middle of the rise');
  assert.equal(bandAt({ id: 'breakdown', k: 8, len: 12, n: 0 }, 0).trig.lead, undefined, 'the top: everything back');
  assert.equal(TEXTURES.length, 4);
});

test('band: a fill breathes the lead out and throws its last beat into the echo', () => {
  const b = bandAt({ id: 'fill', k: 0, len: 1 }, 0.8);
  assert.ok(b.trig.lead.amt > 0.3);
  assert.equal(b.fx['SAWWAVE'][ECHO('lead')].to, 127);
  assert.equal(bandAt({ id: 'fill', k: 0, len: 1 }, 0.5).fx['SAWWAVE'], undefined, 'the throw is on the last beat only');
  assert.equal(bandAt(null), null);
});

test('drummer: every breakdown press carries the next texture number to the bar that plays it', () => {
  const d = new Drummer();
  d.move('breakdown');
  assert.equal(d.waiting.n, 0);
  d.move('breakdown');
  assert.equal(d.waiting.n, 1, 'pressed again before it lands: the next texture');
  d.move('fill');
  assert.equal(d.waiting.n, 0);
  assert.equal(d.breaks, 2);
});

function fakeLive() {
  const sent = [];
  const values = Array(17).fill(0);
  const live = {
    trackIndex: async () => 2,
    ask: async (address, [t, d] = []) => {
      if (address === '/live/track/get/devices/name') return [t, 'DRUMS Rack'];
      if (address === '/live/track/get/devices/class_name') return [t, 'AudioEffectGroupDevice'];
      if (address === '/live/device/get/parameters/name') return [t, d, 'Device On', ...Array.from({ length: 16 }, (_, i) => `Macro ${i + 1}`)];
      if (address === '/live/device/get/parameters/max') return [t, d, 1, ...Array(16).fill(127)];
      if (address === '/live/device/get/parameters/value') return [t, d, ...values];
      return null;
    },
    send: (address, [t, d, p, v]) => {
      sent.push([p, Number(v)]);
      values[p] = Number(v);
    },
    values,
  };
  return { live, sent };
}

test('crowd fx: a move pulls a crowd macro and lets it go; his hand wins for 8 still bars, then the crowd moves it from where he left it', async () => {
  let clock = 0;
  const { live } = fakeLive();
  const out = { colour: 0.5, energy: 0.5, complexity: 0.5, space: 0.5, texture: 0.5 };
  let moves = null;
  const config = { tracks: [{ track: 'DRUMS', macros: [{ macro: 11, mood: 'colour' }, { macro: 14, mood: 'space' }] }] };
  const fx = crowdFx({ live, config, out: () => out, moves: () => moves, log: () => {}, now: () => (clock += 1000) });
  await fx.resolveAll();
  fx.tick({ bar: 1 });
  assert.equal(live.values[11], 64, 'the room');
  moves = { DRUMS: { 11: { to: 0, amt: 0.5 } } };
  fx.tick({ bar: 2 });
  assert.equal(live.values[11], 32, 'the drop pulls it half way down');
  assert.equal(fx.state()[0].macros[0].who, 'move');
  moves = null;
  fx.tick({ bar: 3 });
  assert.equal(live.values[11], 64, 'back to the room');
  await fx.poll();
  assert.equal(fx.state()[0].macros[0].who, 'crowd', 'its own values are not his hand');
  // his hand: 100
  live.values[11] = 100;
  await fx.poll();
  assert.equal(fx.state()[0].macros[0].who, 'you');
  out.colour = 0;
  moves = { DRUMS: { 11: { to: 127, amt: 1 } } };
  for (let bar = 3; bar < 3 + HOLD_BARS; bar++) fx.tick({ bar });
  assert.equal(live.values[11], 100, 'neither the room nor a move touches it while his hand holds it');
  moves = null;
  out.colour = 0.5;
  fx.tick({ bar: 3 + HOLD_BARS });
  assert.equal(live.values[11], 100, 'then the crowd carries on from his setting (his +36 stays)');
  out.colour = 0.25;
  fx.tick({ bar: 4 + HOLD_BARS });
  assert.equal(live.values[11], Math.round(0.25 * 127 + 36));
  assert.equal(fx.home(), 1);
  fx.tick({ bar: 5 + HOLD_BARS });
  assert.equal(live.values[11], 32, '"crowd fx home": the room again');
});

test('shared Trigger follows the move: a breakdown can thin even the bass', async () => {
  let clock = 0;
  const values = { 8: 100, 9: 100, 10: 100 };
  const live = {
    ask: async (address, args) => {
      if (address === '/live/xcelon/nested/tree') return [args[0], `0/0/1 Crowd Melody`];
      if (address === '/live/xcelon/nested/params') {
        const t = args[0];
        return [t, args[1], 'Crowd Melody', `6|Part|${{ 8: 2, 9: 0, 10: 1 }[t]}|0|2|on|1`, `11|Trigger|${values[t]}|0|100|on|1`];
      }
      return null;
    },
    trackIndex: async (n) => ({ 'BASS SYNTH': 8, 'LEAD SYNTH': 9, 'CINE SYNTH': 10 })[n],
    send: (a, [t, , , v]) => (values[t] = v),
  };
  const tr = crowdTrigger({ live, log: () => {}, now: () => (clock += 1000) });
  await tr.resolve();
  tr.tick({ bar: 1, songs: 0 });
  tr.tick({ bar: 2, move: bandAt({ id: 'breakdown', k: 2, len: 12, n: 1 }, 0).trig });
  assert.deepEqual([values[8], values[9], values[10]], [0, 100, 100], 'melody alone: the bass is out');
  tr.tick({ bar: 3, move: {} });
  assert.equal(values[8], 100, 'and back');
});

test('conductor: a Breakdown pressed on the Drum Lab plays on the whole band, bar by bar, on Live\'s clock', async () => {
  const { BarClock } = await import('../conductor/clock.js');
  const { Conductor, seeded } = await import('../conductor/conductor.js');
  const c = new Conductor({ rng: seeded(3), send: () => {}, log: () => {} });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  const { PROGRAMS } = await import('../conductor/programs.js');
  assert.equal(c.performer.steer(`groove ${PROGRAMS[0].id}`), true);
  clock.handle([0xfa]);
  const seen = [];
  for (let t = 0; t < 40 * 96; t++) {
    clock.handle([0xf8]);
    const p = clock.position();
    if (p.bar === 3 && p.inBar === 0) assert.ok(c.performer.steer('groove move breakdown'));
    if (p.inBar === 48) seen.push(c.band()?.name ?? null);
  }
  const playing = seen.filter((n) => n === 'Breakdown: Bass alone').length;
  assert.equal(playing, 8, `8 bars of the texture (then the top level): ${seen.join(', ')}`);
  assert.equal(c.state().band.nextBreakdown, 'Melody alone');
});

test('band: fills stutter the drums on their last beat, a big fill harder; a switch throws the drums into the room', () => {
  assert.equal(bandAt({ id: 'fill', k: 0, len: 1 }, 0.5).fx.DRUMS, undefined, 'not before the last beat');
  assert.deepEqual(bandAt({ id: 'fill', k: 0, len: 1 }, 0.8).fx.DRUMS[STUTTER], { to: 127, amt: 0.7 });
  assert.deepEqual(bandAt({ id: 'bigfill', k: 0, len: 1 }, 0.8).fx.DRUMS[STUTTER], { to: 127, amt: 1 });
  const sw = (frac) => bandAt({ id: 'switch', k: 0, len: 1 }, frac).fx.DRUMS[ROOM].amt;
  assert.ok(sw(0) > 0.65 && sw(0.5) < sw(0) && sw(0.5) > 0, 'the throw dies over the bar');
  const bd = bandAt({ id: 'breakdown', k: 2, len: 12, n: 0 }, 0);
  assert.ok(bd.fx.DRUMS[ROOM].amt > 0.5 && bd.fx.DRUMS[SWEEP].to === 0, 'a breakdown sinks the drums into a low-passed hall');
});

test('band: only the moves pull; the variations\' own sound is sounds.js', () => {
  assert.equal(fxPulls(null), null, 'no move: nothing pulls');
  const both = fxPulls(bandAt({ id: 'build', k: 7, len: 8 }, 0.99));
  assert.ok(both.DRUMS[ROOM].amt > 0.55, 'the build pulls the room');
  assert.ok(both['SAWWAVE'][FILTER('lead')], 'the other tracks\' pulls come through');
});
