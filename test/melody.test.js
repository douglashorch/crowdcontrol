import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BarClock } from '../conductor/clock.js';
import { Conductor, seeded } from '../conductor/conductor.js';
import { Melody, inKey, pitch, keyOf, parseKey, LEAD_CH, CINE_CH, BASS_CH } from '../conductor/melody.js';

// Run a conductor on a simulated Live clock; collect the melody's notes.
function play(bars, { seed = 1, at = {} } = {}) {
  const notes = [];
  const sent = [];
  const sounding = new Map();
  let stuck = 0;
  const c = new Conductor({
    rng: seeded(seed),
    send: (m) => {
      sent.push(m);
      if (m.type !== 'note') return;
      const key = `${m.ch}:${m.note}`;
      const tick = clock.position().tick;
      if (m.vel) {
        if (sounding.has(key)) stuck++;
        sounding.set(key, tick);
        notes.push({ ...m, tick });
      } else sounding.delete(key);
    },
  });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < bars * 96; t++) {
    clock.handle([0xf8]);
    const p = clock.position();
    if (p.inBar === 0 && at[p.bar]) at[p.bar](c);
  }
  return { notes, sent, sounding, stuck, c };
}

const lead = (notes, from = 0, to = Infinity) => notes.filter((n) => n.ch === LEAD_CH && n.tick >= from * 96 && n.tick < to * 96);
const mean = (ns) => ns.reduce((a, n) => a + n.note, 0) / ns.length;

test('scale steps map onto F Phrygian', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((s) => pitch(s)), [65, 66, 68, 70, 72, 73, 75, 77]);
  assert.equal(pitch(-1), 63);
  assert.ok(inKey(65) && inKey(66) && !inKey(67));
});

test('every note is in key, on lead or cine, and ends', () => {
  for (const seed of [1, 2, 3]) {
    const { notes, sounding, stuck, c } = play(160, { seed });
    assert.ok(notes.length > 300, `seed ${seed}: only ${notes.length} notes`);
    for (const n of notes) {
      assert.ok(inKey(n.note), `note ${n.note} is not in F Phrygian`);
      assert.ok([LEAD_CH, CINE_CH, BASS_CH].includes(n.ch));
      assert.ok(n.vel >= 1 && n.vel <= 127);
    }
    assert.equal(stuck, 0, 'a note was struck again without ending');
    c.allOff();
    assert.equal(sounding.size, 0, 'notes still sounding after allOff');
  }
});

test('the lead never plays the same 8 bars twice', () => {
  const { notes } = play(256, { seed: 4 });
  const seen = new Set();
  for (let b = 0; b + 8 <= 256; b += 8) {
    const w = lead(notes, b, b + 8).map((n) => `${n.note}@${n.tick % (8 * 96)}`).join(' ');
    if (!w) continue;
    assert.ok(!seen.has(w), `bars ${b + 1}-${b + 8} repeat an earlier 8 bars`);
    seen.add(w);
  }
  assert.ok(seen.size >= 15);
});

test('darker plays lower, lighter plays higher', () => {
  const base = play(96, { seed: 5 }).notes;
  const dark = play(96, { seed: 5, at: { 1: (c) => c.steer('darker') } }).notes;
  const light = play(96, { seed: 5, at: { 1: (c) => (c.steer('lighter'), c.steer('lighter')) } }).notes;
  assert.ok(mean(lead(dark)) < mean(lead(base)) - 3);
  assert.ok(mean(lead(light)) > mean(lead(base)) + 3);
});

test('the melody rests Polymath on lead and cine, and gives them back when off', () => {
  const { sent, c } = play(40, { seed: 6 });
  const polyOn = (m, syn) => m.type === 'live' && new RegExp(`^poly\\.${syn}\\.\\d\\.out$`).test(m.key) && m.value === true;
  assert.ok(!sent.some((m) => polyOn(m, 'lead') || polyOn(m, 'cine') || polyOn(m, 'bass')), 'a Polymath sequencer on lead, cine or bass was switched on');
  const after = play(64, { seed: 6, at: { 33: (c2) => c2.steer('melody off') } });
  assert.ok(after.sent.some((m) => polyOn(m, 'lead') || polyOn(m, 'cine')), 'Polymath did not come back');
  assert.equal(lead(after.notes, 33).length, 0, 'lead notes after melody off');
  assert.equal(after.sounding.size, 0);
  assert.equal(c.melody.on, true);
});

test('"new melody" starts a new theme on the next bar', () => {
  const logs = [];
  const c = new Conductor({ rng: seeded(7), send: () => {}, log: (l) => logs.push(l) });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < 30 * 96; t++) {
    clock.handle([0xf8]);
    if (t === 20 * 96 + 10) c.steer('new melody');
  }
  assert.ok(logs.some((l) => /^bar 22 .*new theme/.test(l)), logs.filter((l) => /theme/.test(l)).join('\n'));
});

test('the last bar before a drop is silent on the lead, the drop starts a new theme', () => {
  const logs = [];
  const notes = [];
  const c = new Conductor({ rng: seeded(8), send: (m) => m.type === 'note' && m.vel && notes.push({ ...m, tick: clock.position().tick }), log: (l) => logs.push(l) });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < 160 * 96; t++) clock.handle([0xf8]);
  const dropLine = logs.find((l) => /DROP/.test(l));
  assert.ok(dropLine, 'no drop in 160 bars');
  const dropBar = Number(dropLine.match(/^bar (\d+)/)[1]);
  assert.match(dropLine, /new theme/);
  assert.equal(lead(notes, dropBar - 2, dropBar - 1).length, 0, 'lead played in the bar before the drop');
});

test('a clock jump back silences everything', () => {
  const sent = [];
  const c = new Conductor({ rng: seeded(9), send: (m) => sent.push(m) });
  c.start();
  for (let t = 0; t < 40 * 96; t++) c.onTick({ tick: t, bar: Math.floor(t / 96) + 1, inBar: t % 96 });
  sent.length = 0;
  c.onTick({ tick: 0, bar: 1, inBar: 0 });
  assert.ok(sent.some((m) => m.type === 'allNotesOff'));
  assert.equal(c.held.length, 0);
});

test('the bass plays the root (or fifth) of the chord the melody is on, and steps to the next', () => {
  const m = new Melody({ rng: seeded(11) });
  const info = (k, bass) => ({ section: 'groove', k, len: 16, complexity: 1, tone: 0, energy: 3, plays: { lead: 2, cine: 1, bass }, every: 4, toDrop: false, drops: 0, drums: 'full' });
  for (const bassN of [1, 2, 3, 4]) {
    m.reset();
    m.bar(info(0, bassN));
    m.prog = [0, 1]; // F minor for 2 bars, then Gb for 2 bars
    let seen = 0;
    for (let k = 1; k < 16; k++) {
      const pc = (step) => pitch(step) % 12;
      const root = [0, 1][Math.floor(k / 2) % 2];
      const next = [0, 1][Math.floor((k + 1) / 2) % 2];
      const ok = [pc(root), pc(root + 4)];
      for (const e of m.bar(info(k, bassN)).events.filter((e) => e.ch === BASS_CH)) {
        seen++;
        const p = e.note % 12;
        assert.ok(ok.includes(p) || (e.at === 15 * 6 && p === pc(next)), `bass ${bassN}, bar ${k}: note ${e.note} is not on the chord of ${root}`);
        assert.ok(e.note >= 24 && e.note <= 64);
        assert.ok(e.at + e.len <= 96, 'a bass note runs into the next bar');
      }
    }
    assert.ok(seen >= 15, `bass ${bassN}: only ${seen} notes`);
  }
  // busier with more sequencers
  const count = (n) => {
    m.reset();
    return m.bar(info(0, n)).events.filter((e) => e.ch === BASS_CH).length;
  };
  assert.ok(count(1) < count(2) && count(2) < count(4));
});

test('"Bass: Polymath" gives the bass back to Polymath and silences ours', () => {
  const polyBass = (m) => m.type === 'live' && /^poly\.bass\.\d\.out$/.test(m.key) && m.value === true;
  const { sent, notes, sounding } = play(64, { seed: 12, at: { 33: (c) => c.plan({ bassLine: false }) } });
  assert.ok(sent.some(polyBass), 'Polymath bass did not come back');
  assert.equal(notes.filter((n) => n.ch === BASS_CH && n.tick >= 33 * 96).length, 0, 'bass notes after the switch');
  assert.ok(notes.filter((n) => n.ch === LEAD_CH && n.tick >= 33 * 96).length > 0, 'the lead stopped too');
  assert.ok(![...sounding.keys()].some((k) => k.startsWith(`${BASS_CH}:`)));
});

test('keys: Live scale names and spoken keys', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map((st) => pitch(st, 65, keyOf(9, 'Minor'))), [69, 71, 72, 74, 76, 77, 79, 81]);
  assert.equal(keyOf(2, 'Dorian').label, 'D dorian');
  assert.equal(keyOf(0, 'Half-whole Dim.').intervals.length, 8);
  assert.equal(keyOf(0, 'Not A Scale'), null);
  assert.equal(parseKey('A minor').label, 'A minor');
  assert.equal(parseKey('C# dorian').label, 'Db dorian');
  assert.equal(parseKey('Bb').label, 'Bb phrygian'); // a note alone keeps the scale
  // the home note stays near where it was: no jump up the keyboard
  for (let r = 0; r < 12; r++) assert.ok(Math.abs(pitch(0, 65, keyOf(r, 'Major')) - 65) <= 6);
  // 5-note scales: every step lands on a note of the scale
  const pent = keyOf(9, 'Minor Pentatonic');
  for (let st = -7; st < 14; st++) assert.ok(inKey(pitch(st, 65, pent), pent));
});

test('a key change in Live lands on the next 4-bar line, and every part follows', () => {
  for (const seed of [13, 14, 15]) {
    const notes = [];
    const logs = [];
    const c = new Conductor({ rng: seeded(seed), send: (m) => m.type === 'note' && notes.push({ ...m, tick: clock.position().tick }), log: (l) => logs.push(l) });
    const clock = new BarClock({ onTick: (p) => c.onTick(p) });
    c.liveKey(5, 'Phrygian');
    c.start();
    clock.handle([0xfa]);
    const change = 40 * 96 + 37 + seed * 50; // somewhere in bars 47-48
    const aMinor = keyOf(9, 'Minor');
    let heldBefore = -1;
    let heldAfter = -1;
    for (let t = 0; t < 90 * 96; t++) {
      if (t === change) c.liveKey(9, 'Minor');
      if (c.keySwitch && t === c.keySwitch.tick) heldBefore = c.held.length;
      clock.handle([0xf8]);
      if (heldBefore >= 0 && heldAfter < 0) heldAfter = c.held.filter((h) => !inKey(h.note, aMinor)).length;
    }
    const line = logs.find((l) => /KEY F phrygian -> A minor/.test(l));
    assert.ok(line, 'the key change never landed');
    const [, bar, k] = line.match(/^bar (\d+) · \w+ (\d+)\//).map(Number);
    const sw = (bar - 1) * 96;
    assert.ok(sw > change && sw - change <= 8 * 96, `landed ${(sw - change) / 96} bars after the change`);
    assert.equal((k - 1) % 4, 0, `landed on bar ${k} of the section, not a 4-bar line`);
    const on = notes.filter((n) => n.vel);
    for (const n of on.filter((n) => n.tick < sw)) assert.ok(inKey(n.note), `note ${n.note} before the switch is not in F phrygian`);
    const after = on.filter((n) => n.tick >= sw);
    for (const n of after) assert.ok(inKey(n.note, aMinor), `note ${n.note} after the switch is not in A minor`);
    for (const ch of [LEAD_CH, CINE_CH, BASS_CH]) assert.ok(after.some((n) => n.ch === ch && !inKey(n.note)), `channel ${ch} never left F phrygian`);
    assert.equal(heldAfter, 0, 'an old-key note kept sounding after the switch');
  }
});

test('Live flipping back before the line changes nothing; words and "key now" act at once', () => {
  const c = new Conductor({ rng: seeded(16), send: () => {} });
  const clock = new BarClock({ onTick: (p) => c.onTick(p) });
  c.liveKey(5, 'Phrygian');
  c.start();
  clock.handle([0xfa]);
  for (let t = 0; t < 10 * 96 + 5; t++) clock.handle([0xf8]);
  c.liveKey(9, 'Minor');
  c.liveKey(5, 'Phrygian'); // he cued a track, then went back
  for (let t = 0; t < 10 * 96; t++) clock.handle([0xf8]);
  assert.equal(c.melody.key.label, 'F phrygian');
  c.liveKey(9, 'Minor');
  assert.equal(c.state().melody.keyNext, 'A minor');
  c.steer('key now');
  assert.equal(c.melody.key.label, 'A minor');
  c.steer('key D dorian');
  assert.equal(c.melody.key.label, 'D dorian');
  c.liveKey(9, 'Minor'); // the same report again: no change
  assert.equal(c.melody.key.label, 'D dorian');
  c.stop();
  c.liveKey(0, 'Major'); // not playing: at once
  assert.equal(c.melody.key.label, 'C major');
});
