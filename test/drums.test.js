import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DRUMS, muteCC, fillsCC } from '../shared/drums.js';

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
