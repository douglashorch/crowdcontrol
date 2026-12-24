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
  for (const m of later) assert.equal(m.inBar, 90, 'six pulses before the downbeat');
  const last = {};
  // (a new section sends every knob again, so a knob he turned follows the new pattern: those bars are the full sends)
  const perBar = {};
  for (const m of sent) perBar[m.bar] = (perBar[m.bar] ?? 0) + 1;
  for (const m of sent) {
    if (perBar[m.bar] < 60) assert.notEqual(last[m.key], m.value, `${m.key} sent twice with the same value`);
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

test('with quick taps off, votes nudge the song one step, scaled by the Crowd amount', () => {
  const full = play(17, { at: { 3: (k) => { k.quick = false; k.amount = 1; k.addVotes({ darker: 5 }); } } });
  assert.equal(full.c.lean().tone, -1);
  assert.equal(full.c.lastCrowd.button, 'darker');
  assert.equal(full.c.lastCrowd.bar, 9);
  assert.equal(full.c.crowdMacros().colour, 0.4);

  const at = {};
  for (const bar of [3, 11, 19, 27]) at[bar] = (k) => { k.quick = false; k.amount = 0.25; k.addVotes({ darker: 5 }); };
  const quarter = play(40, { at });
  assert.equal(quarter.c.lastCrowd.bar, 33, 'the step lands on the 4th phrase line');

  const split = play(17, { at: { 3: (k) => { k.quick = false; k.amount = 1; k.addVotes({ darker: 3, lighter: 3 }); } } });
  assert.equal(split.c.lastCrowd, null);
  const zero = play(17, { at: { 3: (k) => { k.quick = false; k.amount = 0; k.addVotes({ darker: 9 }); } } });
  assert.equal(zero.c.lastCrowd, null);

  const busy = play(17, { at: { 3: (k) => { k.quick = false; k.amount = 1; k.addVotes({ busier: 4 }); } } });
  assert.equal(busy.c.lean().complexity, 1);
  const vast = play(17, { at: { 3: (k) => { k.quick = false; k.amount = 1; k.addVotes({ vast: 4 }); } } });
  assert.equal(vast.c.crowdMacros().space, 0.6);
});

test('quick taps: each tap moves its mood now, 4 taps go all the way', () => {
  const one = play(5, { at: { 3: (k) => k.addVotes({ vast: 1 }) } });
  assert.equal(one.c.crowdSteps.space, 0.75, 'one tap moves at once, no 8-bar wait');
  const four = play(5, { at: { 3: (k) => k.addVotes({ vast: 4 }) } });
  assert.equal(four.c.crowdSteps.space, 3);
  assert.ok(Math.abs(four.c.crowdMacros().space - 0.8) < 1e-9, 'the macro at its far end');
  const more = play(5, { at: { 3: (k) => k.addVotes({ vast: 9 }) } });
  assert.equal(more.c.crowdSteps.space, 3, 'it stops at the end');
  const dark = play(5, { at: { 3: (k) => k.addVotes({ darker: 4 }) } });
  assert.ok(Math.abs(dark.c.crowdMacros().colour - 0.2) < 1e-9);
  const darkSoon = play(5, { at: { 3: (k) => k.addVotes({ darker: 4 }) } });
  assert.equal(darkSoon.c.lean().tone, 0, 'the song waits for the 8-bar line');
  assert.equal(darkSoon.c.settled.colour, 0);
  const darkLater = play(10, { at: { 3: (k) => k.addVotes({ darker: 4 }) } });
  assert.equal(darkLater.c.lean().tone, -2, 'at the 8-bar line the song leans all the way too');
  assert.equal(darkLater.c.settled.colour, -3, 'and the drums and melody take the steps');
  const back = play(5, { at: { 3: (k) => k.addVotes({ darker: 4 }), 4: (k) => k.addVotes({ lighter: 1 }) } });
  assert.equal(back.c.crowdSteps.colour, -2.25, 'the opposite button takes one tap back');
  const off = play(5, { at: { 3: (k) => { k.amount = 0; k.addVotes({ vast: 4 }); } } });
  assert.equal(off.c.crowdSteps.space, 0, 'Crowd amount 0 still keeps the room out');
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

test('STOP ends only what the conductor plays: grids emptied, no drum lane muted', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  const out = [];
  const c = new Conductor({ log() {}, send: (m) => out.push(m) });
  c.start();
  c.barLine(1);
  out.length = 0;
  c.stop();
  c.silence();
  assert.equal(out.filter((m) => m.type === 'drumMute').length, 0); // his patterns are never muted
  const grids = out.filter((m) => m.type === 'melody');
  assert.deepEqual(grids.map((m) => m.part).sort(), ['acid', 'amb', 'bass', 'cine', 'fx', 'keys', 'lead', 'sub']);
  assert.ok(grids.every((m) => m.masks.length === 32 && m.masks.every((x) => x === 0)));
});

test('CROWD TO NEUTRAL: every mood walks back to the centre and arrives on bar 8', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  const c = new Conductor({ log() {}, send() {} });
  c.start();
  c.barLine(1);
  Object.assign(c.crowdSteps, { colour: 3, energy: -2, complexity: 1, space: 0, texture: -3 });
  c.neutral(8);
  const seen = [];
  for (let bar = 2; bar <= 9; bar++) {
    c.barLine(bar);
    seen.push({ ...c.crowdSteps });
  }
  assert.deepEqual(seen[7], { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0 });
  assert.equal(c.homing, null);
  // it is a walk, not a jump: a mood moves one step per bar at most, never away from the centre
  let before = { colour: 3, energy: -2, complexity: 1, space: 0, texture: -3 };
  for (const now of seen) {
    for (const k of Object.keys(now)) assert.ok(Math.abs(before[k]) - Math.abs(now[k]) >= 0 && Math.abs(before[k]) - Math.abs(now[k]) <= 1);
    before = now;
  }
  assert.ok(seen[2].colour !== 0, 'still on its way after 3 bars');
  // the conductor off: at once
  c.stop();
  c.crowdSteps.energy = 2;
  c.neutral(8);
  assert.equal(c.crowdSteps.energy, 0);
});

test('a new pattern takes the drums back: at the top of a cycle every lane mute and knob goes out again', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  let out = [];
  const c = new Conductor({ log() {}, send: (m) => out.push(m) });
  c.start();
  c.steer('groove berlin');
  let bar = 0;
  const play = () => {
    bar += 1;
    out = [];
    c.barLine(bar);
    for (let t = 0; t < c.ticksPerBar; t++) c.playNotes((bar - 1) * c.ticksPerBar + t);
    return { k: c.now.k, live: out.filter((m) => m.type === 'live').length, lanes: Object.keys(c.lane).length };
  };
  const bars = Array.from({ length: 40 }, play);
  const top = bars.findIndex((b, n) => n > 2 && b.k === 0);
  assert.ok(top > 0, 'the cycle comes round');
  const usual = Math.max(...bars.slice(top - 6, top).map((b) => b.live));
  assert.ok(bars[top].live > 60 && bars[top].live > usual * 3, `the top sends every knob again (${bars[top].live} against ${usual})`);
  assert.equal(bars[top].lanes, 16, 'and every lane mute');
});

test('FREEZE ALL: the bar repeats, nothing new goes out, the melody devices are left alone; off: it moves again', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  let out = [];
  const c = new Conductor({ log() {}, send: (m) => out.push(m) });
  c.start();
  c.steer('groove berlin');
  let bar = 0;
  const play = () => {
    bar += 1;
    out = [];
    c.barLine(bar);
    for (let t = 0; t < c.ticksPerBar; t++) c.playNotes((bar - 1) * c.ticksPerBar + t);
    notes = out.filter((m) => m.type === 'note').map((m) => `${m.ch}.${m.note}.${m.vel}`).join(' ');
    return out.filter((m) => m.type === 'live' || m.type === 'drumMute' || m.type === 'melody').length;
  };
  let notes = '';
  for (let n = 0; n < 6; n++) play();
  c.freeze();
  play(); // takes hold on this bar
  assert.equal(c.state().frozen, true);
  const target = JSON.stringify(c.now.target);
  c.performer.drummer.move('fill'); // a button pressed while frozen waits
  play();
  const held = notes;
  const sent = Array.from({ length: 70 }, () => {
    const n = play();
    assert.equal(notes, held, 'the synths play the same bar of notes');
    return n;
  });
  assert.equal(JSON.stringify(c.now.target), target, 'the same bar after 70 bars');
  assert.equal(sent.reduce((a, b) => a + b, 0), 0, 'nothing goes out while frozen');
  // THIN: the same pattern, lower Trigger on snare, cymbals and percussion; the kick keeps its own
  const before = { ...c.now.target };
  c.thicken(-1);
  play();
  for (const p of ['kick', 'snare', 'cymbals', 'perc']) assert.equal(c.now.target[`trig.${p}`], Math.round(before[`trig.${p}`] * 0.85));
  for (const k of Object.keys(before)) if (!k.startsWith('trig.')) assert.equal(c.now.target[k], before[k], k);
  c.thicken(1);
  c.freeze();
  assert.equal(c.state().frozen, false);
  const after = Array.from({ length: 40 }, play);
  assert.ok(after.reduce((a, b) => a + b, 0) > 0, 'it moves again');
});

// His report 2026-12-22: Live stopped, then started again, and nothing moved.
for (const [how, msgs] of Object.entries({
  'from bar 1': [[0xfa]],
  'where it stopped': [[0xfb]],
  'from another bar': [[0xf2, 64, 0], [0xfb]],
})) {
  test(`Live stops and starts again ${how}: the groove goes out at once and the bars move on`, () => {
    for (const stopAt of [96 * 9 + 37, 96 * 9 + 92, 96 * 10]) {
      const sent = [];
      const c = new Conductor({ rng: seeded(4), send: (m) => sent.push(m), log: () => {} });
      const clock = new BarClock({ onTick: (p) => c.onTick(p), onStart: (p) => c.resume(p), onStop: () => c.allOff() });
      const run = (n) => { for (let i = 0; i < n; i++) clock.handle([0xf8]); };
      c.start();
      c.steer('groove genre techno');
      clock.handle([0xfa]);
      run(stopAt);
      for (let again = 0; again < 5; again++) {
        clock.handle([0xfc]);
        const bar = c.state().lab.bar;
        const n = sent.length;
        for (const m of msgs) clock.handle(m);
        const out = sent.slice(n);
        assert.ok(out.some((m) => m.key === 'clock.kick.1') && out.some((m) => m.key === 'main.snare'), 'every drum knob goes out again');
        assert.equal(out.filter((m) => m.type === 'drumMute').length, 16, 'every lane goes on or off again');
        run(96 * 3);
        assert.equal((c.state().lab.bar - bar + 32) % 32, 3, `the bars move on (stopped at pulse ${stopAt}, round ${again + 1})`);
      }
    }
  });
}

test('START takes a control missing from the saved file from the values just read, without asking Live again', async () => {
  const { liveOut } = await import('../bridge/live-out.js');
  const { mkdtemp, writeFile, readFile } = await import('node:fs/promises');
  const dir = await mkdtemp((await import('node:os')).tmpdir() + '/home-');
  const file = `${dir}/home.json`;
  const raw = Object.fromEntries(allKeys().filter((k) => k !== 'shiftall.drums').map((k) => [k, 1]));
  await writeFile(file, JSON.stringify(raw));
  const live = liveOut({ log: () => {}, homeFile: file });
  const t = Date.now();
  await live.snapshot(); // nothing read: still no wait
  await live.snapshot({ have: { 'shiftall.drums': 18 } });
  assert.ok(Date.now() - t < 300, 'no second read of Live');
  assert.equal(JSON.parse(await readFile(file, 'utf8'))['shiftall.drums'], 18);
});
