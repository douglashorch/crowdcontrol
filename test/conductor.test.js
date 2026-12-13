import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BarClock } from '../conductor/clock.js';
import { Conductor, seeded } from '../conductor/conductor.js';
import { Performer } from '../conductor/performer.js';
import { locate, allKeys } from '../shared/live.js';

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

// Bar-by-bar targets straight from the performer.
function bars(n, { seed = 1, before } = {}) {
  const p = new Performer({ rng: seeded(seed) });
  before?.(p);
  return Array.from({ length: n }, () => p.bar());
}

test('the clock counts bars and beats from Live pulses', () => {
  const c = new BarClock();
  c.handle([0xfa]);
  for (let i = 0; i < 96 * 2 + 24 + 1; i++) c.handle([0xf8]);
  assert.deepEqual([c.position().bar, c.position().beat], [3, 2]);
  c.handle([0xf2, 32, 0]); // song position: 32 sixteenths = bar 3
  assert.equal(c.position().bar, 3);
});

test('every move is a real control in the set', () => {
  const known = new Set(allKeys());
  const { sent: all } = play(300, { seed: 3 });
  const sent = all.filter((m) => m.type === 'live'); // the rest are melody notes (test/melody.test.js)
  assert.ok(sent.length > 300);
  for (const m of sent) {
    assert.ok(known.has(m.key), m.key);
    assert.ok(locate(m.key, m.value), m.key);
  }
});

test('moves go out just before the bar line, only what changed', () => {
  const sent = play(40).sent.filter((m) => m.type === 'live');
  const later = sent.filter((m) => m.bar > 1);
  assert.ok(later.length > 0);
  for (const m of later) assert.equal(m.inBar, 92, 'four pulses before the downbeat');
  const last = {};
  for (const m of sent) {
    assert.notEqual(last[m.key], m.value, `${m.key} sent twice with the same value`);
    last[m.key] = m.value;
  }
});

test('no-drums section: every drum silent at the Hub, lanes and synths still running', () => {
  const run = bars(40, { before: (p) => p.forceSoon('strip') });
  const strip = run.filter((r) => r.section === 'strip');
  assert.ok(strip.length >= 8);
  for (const r of strip) {
    const hubs = Object.entries(r.target).filter(([k]) => k.startsWith('hub.'));
    assert.ok(hubs.length > 0 && hubs.every(([, v]) => v === false), 'all Hub receives off');
    const mutes = Object.entries(r.target).filter(([k]) => k.startsWith('mute.'));
    assert.ok(mutes.every(([, v]) => v === false), 'no lane muted: the synths keep their clock');
    const playing = Object.entries(r.target).filter(([k, v]) => /^poly\.\w+\.\d\.out$/.test(k) && v);
    assert.ok(playing.length > 0, 'synths still play');
  }
});

test('darker moves the synths down an octave; darkest turns melodies upside down', () => {
  const plain = bars(1)[0].target;
  const dark = bars(1, { before: (p) => (p.s.tone = -1) })[0].target;
  const darkest = bars(1, { before: (p) => (p.s.tone = -2) })[0].target;
  for (const s of ['lead', 'cine']) {
    assert.ok(dark[`poly.${s}.1.oct`] < plain[`poly.${s}.1.oct`], `${s} lower when darker`);
  }
  assert.ok(Object.entries(darkest).some(([k, v]) => k.endsWith('.inv') && v), 'scale invert at the darkest');
  assert.ok(!Object.entries(plain).some(([k, v]) => k.endsWith('.inv') && v));
});

test('higher complexity changes things more often', () => {
  const changes = (bias) => {
    const run = bars(96, { before: (p) => (p.s.complexityBias = bias) });
    return run.filter((r) => /vary/.test(r.note ?? '')).length;
  };
  assert.ok(changes(2) > changes(-2), `${changes(2)} vs ${changes(-2)}`);
});

test('the bass and the cine synth both come and go', () => {
  const run = bars(200, { seed: 5 });
  for (const s of ['bass', 'cine', 'lead']) {
    const on = run.map((r) => [1, 2, 3, 4].some((q) => r.target[`poly.${s}.${q}.out`]));
    assert.ok(on.some(Boolean) && on.some((x) => !x), `${s} plays some of the time, not all`);
  }
});

test('"drop": a breakdown with a snare roll at the next 8-bar line, then the drop', () => {
  const { c, logs } = play(60, { at: { 3: (k) => k.steer('drop') } });
  assert.ok(logs.some((l) => /BREAK/.test(l)));
  assert.ok(logs.some((l) => /roll 4\/4/.test(l)));
  assert.ok(logs.some((l) => /DROP/.test(l)));
  assert.equal(c.music().running, true);
});

test('votes nudge the song one step, scaled by the Crowd amount', () => {
  const full = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ darker: 5 }); } } });
  assert.equal(full.c.lean().tone, -1);
  assert.equal(full.c.lastCrowd.button, 'darker');
  assert.equal(full.c.lastCrowd.bar, 9);
  assert.equal(full.c.crowdMacros().colour, 0.4);

  const at = {};
  for (const bar of [3, 11, 19, 27]) at[bar] = (k) => { k.amount = 0.25; k.addVotes({ darker: 5 }); };
  const quarter = play(40, { at });
  assert.equal(quarter.c.lastCrowd.bar, 33, 'the step lands on the 4th phrase line');

  const split = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ darker: 3, lighter: 3 }); } } });
  assert.equal(split.c.lastCrowd, null);
  const zero = play(17, { at: { 3: (k) => { k.amount = 0; k.addVotes({ darker: 9 }); } } });
  assert.equal(zero.c.lastCrowd, null);

  const busy = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ busier: 4 }); } } });
  assert.equal(busy.c.lean().complexity, 1);
  const vast = play(17, { at: { 3: (k) => { k.amount = 1; k.addVotes({ vast: 4 }); } } });
  assert.equal(vast.c.crowdMacros().space, 0.6);
});

test('the panel sees where the song is', () => {
  const { c } = play(12);
  const m = c.music();
  assert.equal(m.running, true);
  assert.equal(m.section, 'intro');
  assert.equal(m.of, 16);
  assert.ok(Number.isInteger(m.complexity));
});

test('snare lane 1 rolls only before a drop (else it is the backbeat or a fill), and the drop releases it', async () => {
  const { Performer } = await import('../conductor/performer.js');
  const { laneGrid, laneSteps } = await import('../shared/chronology.js');
  const p = new Performer({ rng: seeded(21) });
  p.steer('drop');
  let inRoll = 0;
  let outside = 0;
  let dropBar1 = null;
  for (let b = 0; b < 200; b++) {
    const r = p.bar();
    const rolling = /roll \d\/4/.test(r.note);
    const t = r.target;
    const g = laneGrid({ steps: laneSteps('snare', 1, t['steps.snare']), fills: t['fills.snare.1'], shift: t['shift.snare.1'], clock: t['clock.snare.1'] }, t['main.snare'] === '1/32' ? 32 : 16);
    if (t['hub.snare.1']) rolling ? inRoll++ : g === '....x.......x...' || /fill/.test(r.note) || outside++;
    if (r.section === 'drop' && r.k === 0 && dropBar1 === null) dropBar1 = r.target;
  }
  assert.ok(inRoll > 0, 'no roll heard');
  assert.equal(outside, 0, 'the roll lane played outside a roll');
  assert.ok(dropBar1, 'no drop');
  for (let l = 1; l <= 4; l++) assert.equal(dropBar1[`hub.snare.${l}`], false);
  assert.equal(dropBar1['hub.kick.1'], true);
});
