import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moodsOf, moodGrid, heldChord, turnBars, CALM } from '../conductor/moods.js';
import { Drummer } from '../conductor/drummer.js';
import { Conductor } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { DRUM_PARTS } from '../shared/live.js';
import fs from 'node:fs';

const MOODS = ['energy', 'space', 'complexity', 'texture'];
const heard = (out) => DRUM_PARTS.flatMap((p) => [1, 2, 3, 4].map((l) => `${p}.${l}`)).filter((id) => out[`mute.${id}`] === false);
const barOf = (id, crowd, n = 9) => {
  const d = new Drummer({ seed: 3 });
  d.start(id);
  d.crowd = crowd;
  let r;
  for (let i = 0; i < n; i++) r = d.bar();
  return r;
};

test('every groove plays every corner of the four moods, and the kick stays', () => {
  for (const prog of PROGRAMS) {
    for (let c = 0; c < 16; c++) {
      const crowd = Object.fromEntries(MOODS.map((m, i) => [m, c & (1 << i) ? 3 : -3]));
      const d = new Drummer({ seed: 3 });
      d.start(prog.id);
      d.crowd = crowd;
      for (let i = 0; i < 34; i++) d.bar(); // a figure Chronology cannot play throws
    }
    for (const m of MOODS) for (const n of [-3, -2, -1, 1, 2, 3]) assert.ok(heard(barOf(prog.id, { [m]: n }).out).includes('kick.1'), `${prog.id} ${m} ${n}`);
  }
});

test('the drums: harder stacks the snare, looser brings hand drum and clave, dirtier the noise, bigger makes room', () => {
  const at = (crowd) => heard(barOf('berlin', crowd).out);
  assert.ok(at({ energy: 2 }).includes('snare.1'));
  assert.ok(['perc.2', 'perc.3'].every((l) => at({ complexity: 3 }).includes(l)));
  assert.ok(!at({ complexity: -3 }).some((l) => ['perc.2', 'perc.3', 'snare.4'].includes(l)));
  assert.ok(at({ texture: 3 }).includes('perc.4') && !at({ texture: -1 }).includes('perc.4'));
  assert.ok(!at({ space: 3 }).some((l) => ['perc.1', 'snare.4'].includes(l)));
});

const lead = Array.from({ length: 32 }, (_, c) => ([0, 2, 5].includes(c % 8) || c === 12 ? 1 << ((c * 5) % 12) : 0));
const g = { masks: lead, gate: 100 };
const roots = [0, 3, 0, 4];
const S = (o) => moodsOf(o);
const n = (x) => x.masks.filter(Boolean).length;

test('the grids: neutral is untouched, and each mood does its own thing', () => {
  assert.equal(moodGrid('lead', g, CALM), g);
  for (const part of ['lead', 'bass', 'cine']) for (const m of MOODS) for (const v of [-3, -1, 1, 3]) {
    const x = moodGrid(part, g, S({ [m]: v }), { roots });
    assert.ok(x.masks.length === 32 && x.masks.every((q) => q >= 0 && q < 4096) && x.gate >= 15 && x.gate <= 400, `${part} ${m} ${v}`);
    for (let b = 0; b < 4; b++) assert.ok(x.masks.slice(b * 8, b * 8 + 8).some(Boolean), `${part} ${m} ${v}: bar ${b + 1} plays`);
  }
  for (const part of ['lead', 'bass']) {
    assert.ok(n(moodGrid(part, g, S({ energy: 3 }))) > n(g), `${part} harder: more notes`);
    assert.ok(n(moodGrid(part, g, S({ energy: -3 }))) <= n(g));
  }
  assert.equal(n(moodGrid('bass', g, S({ energy: 3 }))), 32, 'the hardest bass drives in eighths');
  assert.deepEqual(moodGrid('lead', g, S({ space: 3 })).masks, g.masks, 'Space changes only the length');
  assert.ok(moodGrid('lead', g, S({ space: 3 })).gate > 200 && moodGrid('lead', g, S({ space: -3 })).gate < 50);
  assert.ok(moodGrid('lead', g, S({ texture: 3 })).gate < 60, 'dirtier: clipped');
});

test('Motion: tighter repeats one bar on each chord; looser leaves the beat but keeps the first note', () => {
  const tight = moodGrid('lead', g, S({ complexity: -3 }), { roots }).masks;
  const rhythm = (b, m) => m.slice(b * 8, b * 8 + 8).map(Boolean).join();
  for (const b of [1, 2, 3]) assert.equal(rhythm(b, tight), rhythm(0, tight));
  assert.deepEqual(tight.slice(16, 24), tight.slice(0, 8), 'the same chord: the same notes');
  assert.notDeepEqual(tight.slice(8, 16), tight.slice(0, 8), 'another chord: moved with it');
  const loose = moodGrid('lead', g, S({ complexity: 3 }), { roots }).masks;
  assert.equal(loose.filter(Boolean).length, n(g), 'no note is lost');
  const off = (m) => m.filter((x, c) => x && c % 2).length;
  assert.ok(off(loose) > off(g.masks));
  for (const c of [0, 8, 16, 24]) assert.equal(loose[c], g.masks[c]);
  assert.deepEqual([-3, 0, 3].map((v) => turnBars(S({ complexity: v }))), [16, 8, 8]); // never a new tune every 4 bars (his report 2026-12-22)
});

test('Bigger holds a chord under the lead; Smaller lets the lead play alone', () => {
  const h = heldChord(roots);
  assert.equal(h.masks[0], 0b10101);
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url), 'utf8'));
  const c = new Conductor({ send: () => {}, log: () => {} });
  Object.assign(c.scaler, { bank, on: true, leadTo: 'device' });
  c.start();
  c.performer.drummer.start('berlin');
  c.barLine(1);
  const sc = c.scaler;
  sc.turn = 'lead';
  for (const kind of ['pad', 'counter', 'answer']) {
    sc.cine.written.kind = kind;
    sc.moods = S({ space: 3 });
    assert.ok(sc.music().cine.masks.some(Boolean), `${kind}: bigger holds a chord`);
    sc.moods = S({ space: -3 });
    assert.ok(!sc.music().cine.masks.some(Boolean), `${kind}: smaller, the lead alone`);
    assert.ok(sc.music().lead.masks.some(Boolean));
  }
});

test('votes reach the melody at the 8-bar line, and neutral brings the written notes back', () => {
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url), 'utf8'));
  const c = new Conductor({ send: () => {}, log: () => {} });
  Object.assign(c.scaler, { bank, on: true, leadTo: 'device' });
  c.start();
  c.performer.drummer.start('berlin');
  for (let b = 1; b <= 4; b++) c.barLine(b);
  const before = JSON.stringify(c.scaler.music().bass);
  c.addVotes({ intense: 8 });
  for (let b = 5; b <= 8; b++) c.barLine(b);
  assert.equal(JSON.stringify(c.scaler.music().bass), before);
  c.barLine(9);
  assert.notEqual(JSON.stringify(c.scaler.music().bass), before);
  c.addVotes({ calmer: 3 });
  for (const m of MOODS) c.crowdSteps[m] = 0;
  for (let b = 10; b <= 17; b++) c.barLine(b);
  assert.equal(JSON.stringify(c.scaler.music().bass), before);
});
