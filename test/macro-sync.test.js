import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTrees, solve } from '../bridge/macro-sync.js';

// A small set like his: DRM CHRONO (path 0) macro 9 -> KIK V3 (0/0/0) macro 5
// -> Chronology (0/0/0/0/0) Steps 1-4; KIK V3 macro 13 -> Fills 1.
const T = 'CHRONOLOGY';
const link = (rack, macro, target, kind, index, name, min, max, device) => ({ track: T, rack, rackName: rack, macro, target, targetName: device ?? 'rack', device: device ?? 'rack', kind, index, name, min, max });
const LINKS = [
  link('0', 9, '0/0/0', 'macro', 5, 'Macro 5', 0, 127),
  ...[1, 2, 3, 4].map((l) => link('0/0/0', 5, '0/0/0/0/0', 'max', 35 + l, `Steps ${l}`, 1, l === 2 ? 5 : 8, 'Chronology')),
  link('0/0/0', 13, '0/0/0/0/0', 'max', 5, 'Fills 1', 1, 8, 'Chronology'),
  link('0/0/0', 7, '0/0/0/0/0', 'max', 32, 'Shift 1', 1, 8, 'Chronology'), // removed since the save
  link('0/0/0', 1, '0/0/0/0/0', 'max', 24, 'Pitch 1', 24, 27, 'Chronology'), // its macro is driven by an unknown macro
];
const id = (path, i) => `${T}|${path}|${i}`;
const knobs = (over = {}) => {
  const v = {
    [id('0', 9)]: { value: 127, min: 0, max: 127 },
    [id('0/0/0', 5)]: { value: 127, min: 0, max: 127 },
    [id('0/0/0', 13)]: { value: 54, min: 0, max: 127 },
    [id('0/0/0', 1)]: { value: 0, min: 0, max: 127 },
    [id('0/0/0/0/0', 36)]: { value: 8, min: 1, max: 8 },
    [id('0/0/0/0/0', 37)]: { value: 5, min: 1, max: 8 },
    [id('0/0/0/0/0', 38)]: { value: 8, min: 1, max: 8 },
    [id('0/0/0/0/0', 39)]: { value: 8, min: 1, max: 8 },
    [id('0/0/0/0/0', 5)]: { value: 3.976, min: 1, max: 8 },
    [id('0/0/0/0/0', 24)]: { value: 24, min: 0, max: 127 },
    ...over,
  };
  return (k) => v[k];
};
// what Live says is driven by a macro now: Shift 1 no longer; KIK macro 1 yes
const LOCKED = new Set([id('0/0/0', 5), id('0/0/0', 1), ...[36, 37, 38, 39, 5, 24].map((i) => id('0/0/0/0/0', i))]);
const locked = (k, asRoot) => LOCKED.has(k);
const trees = buildTrees(LINKS, locked);

test('the trees: roots, a removed link dropped, an unseen driver reported', () => {
  assert.deepEqual(trees.roots.sort(), [id('0', 9), id('0/0/0', 13)].sort());
  assert.deepEqual(trees.unknown, [id('0/0/0', 1)]);
  assert.equal(trees.nodes.has(id('0/0/0/0/0', 32)), false, 'Shift 1 is free of macros now');
});

test('honest macros are left alone', () => {
  assert.deepEqual(solve(trees, id('0/0/0', 13), knobs()), { ok: true });
  assert.deepEqual(solve(trees, id('0', 9), knobs()), { ok: true });
});

test('a Selfie recall moved Fills 1 to 6: the macro goes to 6 too', () => {
  const r = solve(trees, id('0/0/0', 13), knobs({ [id('0/0/0/0/0', 5)]: { value: 6, min: 1, max: 8 } }));
  assert.ok(Math.abs(r.set - (5 * 127) / 7) < 1e-9, JSON.stringify(r));
  assert.equal(r.was, 54);
});

test('two levels: Steps 1-4 all at 5 -> the top macro (through the drum macro)', () => {
  const r = solve(trees, id('0', 9), knobs({
    [id('0/0/0/0/0', 36)]: { value: 5, min: 1, max: 8 },
    [id('0/0/0/0/0', 37)]: { value: 1 + (4 * 4) / 7, min: 1, max: 8 }, // lane 2 reaches 5 only at the top
    [id('0/0/0/0/0', 38)]: { value: 5, min: 1, max: 8 },
    [id('0/0/0/0/0', 39)]: { value: 5, min: 1, max: 8 },
  }));
  assert.ok(Math.abs(r.set - (4 * 127) / 7) < 1e-6, JSON.stringify(r));
});

test('knobs that disagree: left alone, with the reason', () => {
  const r = solve(trees, id('0', 9), knobs({ [id('0/0/0/0/0', 36)]: { value: 3, min: 1, max: 8 }, [id('0/0/0/0/0', 38)]: { value: 7, min: 1, max: 8 } }));
  assert.match(r.skip, /disagree/);
});

test('a macro that also drives a synth knob is left alone', () => {
  const links = [
    { track: 'BASS SYNTH', rack: '0', rackName: 'BASS Rack', macro: 2, target: '0/0/2/0/1', targetName: 'Deviate', device: 'Deviate', kind: 'max', index: 42, name: 'Oct Chance', min: 0, max: 100 },
    { track: 'BASS SYNTH', rack: '0', rackName: 'BASS Rack', macro: 2, target: '0/0/4', targetName: 'FLOWMASTER BASS SYNTH', device: 'rack', kind: 'macro', index: 2, name: 'Macro 2', min: 0, max: 127 },
  ];
  const t = buildTrees(links, (k, asRoot) => !asRoot);
  const v = { 'BASS SYNTH|0|2': { value: 32, min: 0, max: 127 }, 'BASS SYNTH|0/0/2/0/1|42': { value: 80, min: 0, max: 100 }, 'BASS SYNTH|0/0/4|2': { value: 32, min: 0, max: 127 } };
  const r = solve(t, 'BASS SYNTH|0|2', (k) => v[k]);
  assert.match(r.skip, /also drives .*would change that sound/);
});
