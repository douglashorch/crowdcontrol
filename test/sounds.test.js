import test from 'node:test';
import assert from 'node:assert/strict';
import { SOUNDS, soundAt, CLEAN, ROW_PROGRAMS } from '../conductor/sounds.js';
import { DRUM_FX } from '../conductor/band.js';
import { crowdFx } from '../bridge/crowd-fx.js';

test('sounds: every variation on the rows has its own sound, all different', () => {
  for (const p of ROW_PROGRAMS) assert.ok(SOUNDS[p], p);
  const seen = new Set(ROW_PROGRAMS.map((p) => JSON.stringify(SOUNDS[p])));
  assert.equal(seen.size, ROW_PROGRAMS.length);
  assert.equal(soundAt('yours'), null, 'Yours keeps the config home');
});

test('sounds: base at the cycle start, one step per 8-bar block, back at the next cycle', () => {
  const s = (b) => soundAt('dub', b)[DRUM_FX.throw];
  assert.equal(s(0), 35);
  assert.equal(s(7), 35);
  assert.equal(s(8), 45);
  assert.equal(s(16), 55);
  assert.equal(s(31), 65);
  assert.equal(s(32), 35, 'the next cycle starts at base');
  assert.equal(soundAt('dub', 0)[DRUM_FX.grit], CLEAN[DRUM_FX.grit], 'a macro not named sits clean');
  for (const p of ROW_PROGRAMS) for (const b of [0, 31]) for (const x of Object.values(soundAt(p, b))) assert.ok(x >= 0 && x <= 127, p);
});

// a fake Live for crowd-fx: one DRUMS rack with macros 9-16
function rig({ mood = 0.5, style = null } = {}) {
  const sent = [];
  let t = 0;
  const cfg = { tracks: [{ track: 'DRUMS', device: 'DRUM', macros: [
    { macro: 15, mood: 'space', home: 0, reach: 1.667 },
    { macro: 10, mood: 'intensity', home: 0, invert: true, reach: 1.667 },
  ] }] };
  const live = { send: (addr, args) => sent.push(args), trackIndex: async () => 0, ask: async (addr, ids) => {
    if (addr.endsWith('devices/name')) return [...ids, 'DRUM Group Rack V1'];
    if (addr.endsWith('class_name')) return [...ids, 'DrumGroupDevice'];
    if (addr.endsWith('parameters/name')) return [...ids, ...Array.from({ length: 17 }, (_, i) => `Macro ${i}`)];
    if (addr.endsWith('parameters/max')) return [...ids, ...Array(17).fill(127)];
    return null;
  } };
  const st = { mood, style };
  const fx = crowdFx({ live, config: cfg, out: () => ({ space: st.mood, energy: st.energy ?? 0.5 }), style: () => st.style, log: () => {}, now: () => t });
  const last = (macro) => [...sent].reverse().find((a) => a[2] === macro)?.[3]?.valueOf();
  return { fx, st, last, advance: (ms) => { t += ms; } };
}

test('crowd fx: the sound is where the macro sits; it glides; the crowd moves it all the way from there', async () => {
  const r = rig({ style: { DRUMS: { 15: 40 } } });
  await r.fx.resolveAll();
  r.fx.tick();
  assert.equal(r.last(15), 40, "the sound's place, at once the first time");
  r.st.style = { DRUMS: { 15: 100 } };
  r.advance(1000);
  r.fx.tick();
  assert.ok(r.last(15) > 40 && r.last(15) < 100, 'a new variation glides in');
  r.advance(5000);
  r.fx.tick();
  assert.equal(r.last(15), 100);
  r.st.mood = 0.8; // 4 taps Vaster
  r.advance(1000);
  r.fx.tick();
  assert.equal(r.last(15), 127, 'the crowd takes it to the end');
  r.st.mood = 0.2; // 4 taps Intimate
  r.advance(1000);
  r.fx.tick();
  assert.equal(r.last(15), 0, 'and to the other end');
  r.st.mood = 0.5;
  r.st.style = null; // the conductor stops: back to the config home
  r.advance(10000);
  r.fx.tick();
  assert.equal(r.last(15), 0);
});

test('crowd fx: an inverted macro (Calm) rises with Calmer and falls with More intense, from the sound', async () => {
  const r = rig({ style: { DRUMS: { 10: 30 } } });
  await r.fx.resolveAll();
  r.fx.tick();
  assert.equal(r.last(10), 30);
  r.st.energy = 0.2; // 4 taps Calmer
  r.advance(1000);
  r.fx.tick();
  assert.equal(r.last(10), 127);
  r.st.energy = 0.8; // 4 taps More intense
  r.advance(1000);
  r.fx.tick();
  assert.equal(r.last(10), 0);
});
