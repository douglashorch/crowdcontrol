import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRUMS, muteCC, fillsCC, PITCH_CHANNEL, PITCH_CC, pitchCC } from '../shared/drums.js';

test('mute: high value mutes, zero unmutes, on the Beatstep CC', () => {
  assert.deepEqual(muteCC('cymbals', 1, false), { cc: 89, value: 0 });
  assert.deepEqual(muteCC('snare', 1, true), { cc: 104, value: 127 });
});

test('fills are clamped to 0-127', () => {
  assert.deepEqual(fillsCC('kick', 1, 200), { cc: 20, value: 127 });
  assert.deepEqual(fillsCC('perc', 4, -3), { cc: 47, value: 0 });
});

test('unknown part or lane gives null', () => {
  assert.equal(muteCC('tom', 1, true), null);
  assert.equal(muteCC('kick', 5, true), null);
  assert.equal(fillsCC('kick', 1, NaN), null);
});

test('no CC is used twice on channel 12', () => {
  const all = Object.values(DRUMS).flatMap((d) => [...d.mute, ...d.fills]);
  assert.equal(new Set(all).size, all.length);
});

test('lane Pitch goes out on his own mappings: channel 1, CC 32-47, one per lane', () => {
  assert.equal(PITCH_CHANNEL, 1);
  assert.deepEqual(Object.values(PITCH_CC).flat(), Array.from({ length: 16 }, (_, i) => 32 + i));
  assert.deepEqual(pitchCC('kick', 1, 0), { cc: 32, value: 0 });
  assert.deepEqual(pitchCC('perc', 4, 127), { cc: 47, value: 127 });
  assert.equal(pitchCC('kick', 5, 0), null);
});

test('the conductor leaves Pitch alone while its switch is off; everything else still goes out', async () => {
  const { liveOut } = await import('../bridge/live-out.js');
  const { CONDUCTOR_PITCH } = await import('../shared/drums.js');
  const { readFileSync } = await import('node:fs');
  assert.equal(CONDUCTOR_PITCH, false, 'his ask 2026-12-22');
  const src = readFileSync(new URL('../bridge/bridge.js', import.meta.url), 'utf8');
  assert.match(src, /pitches: CONDUCTOR_PITCH/, 'the bridge uses the switch');
  for (const pitches of [false, true]) {
    const sent = [];
    const live = liveOut({ log: () => {}, homeFile: '/nowhere', pitchOut: (...a) => sent.push(a), pitches });
    for (const part of Object.keys(DRUMS)) for (let l = 1; l <= 4; l++) for (const fresh of [true, false]) live.move(`pitch.${part}.${l}`, 3, { fresh });
    assert.equal(sent.length > 0, pitches, `pitches ${pitches}`);
  }
});
