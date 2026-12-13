import { test } from 'node:test';
import assert from 'node:assert/strict';
import { synthCC, SYNTH_CHANNEL, SYNTH_CONTROLS } from '../shared/synths.js';
import { AXES, MIDI_CHANNEL } from '../shared/axes.js';

test('synth controls sit on the crowd channel, clear of the crowd axes', () => {
  assert.equal(SYNTH_CHANNEL, MIDI_CHANNEL);
  const ccs = SYNTH_CONTROLS.map((m) => m.cc);
  assert.equal(new Set(ccs).size, ccs.length);
  for (const a of AXES) assert.ok(!ccs.includes(a.cc));
});

test('on/off lands in the middle of each half', () => {
  assert.deepEqual(synthCC('lead', 'seq1', 'on'), { cc: 50, value: 96 });
  assert.deepEqual(synthCC('lead', 'seq1', false), { cc: 50, value: 32 });
});

test('clock letters and octaves pick the right list entry', () => {
  // 27 entries: '-', A..Z. Z is the last.
  assert.deepEqual(synthCC('bass', 'clock', 'Z'), { cc: 38, value: 126 });
  assert.deepEqual(synthCC('bass', 'clock', '-'), { cc: 38, value: 2 });
  assert.deepEqual(synthCC('bass', 'octave', 0), { cc: 39, value: 64 });
  assert.equal(synthCC('bass', 'octave', 5), null);
  assert.equal(synthCC('bass', 'clock', '?'), null);
});

test('knobs scale and clamp to their range', () => {
  assert.deepEqual(synthCC('cine', 'vary', 50), { cc: 80, value: 64 });
  assert.deepEqual(synthCC('cine', 'density', 150), { cc: 81, value: 127 });
  assert.deepEqual(synthCC('bass', 'shift1', 1), { cc: 34, value: 0 });
  assert.deepEqual(synthCC('bass', 'shift1', 32), { cc: 34, value: 127 });
});

test('unknown part or control gives null', () => {
  assert.equal(synthCC('drums', 'seq1', 'on'), null);
  assert.equal(synthCC('bass', 'volume', 3), null);
});
