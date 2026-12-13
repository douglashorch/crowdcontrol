import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Conductor, seeded } from '../conductor/conductor.js';
import { PROGRAMS } from '../conductor/programs.js';
import { ScalerPlayer, LEAD_CH, CINE_CH, BASS_CH } from '../conductor/scalerplayer.js';
import { writeLead, stepOf, CT } from '../conductor/leadwriter.js';

// A small bank shaped like sets/scaler-bank.json.
const tune = (name, steps) => ({ name, bars: 1, mode: 'min', dark: 0, notes: steps.map((st, i) => [i * 24, 12, st, 80]) });
const BANK = {
  lead: [
    { name: 'Motif A', tunes: [tune('Motif A 1', [0, 2, 4]), tune('Motif A 2', [4, 2, 0])] },
    { name: 'Motif B', tunes: [tune('Motif B 1', [7, 4]), tune('Motif B 2', [4, 7])] },
  ],
  bass: [
    { name: 'Two bars', bars: 2, mode: 'min', dark: 0, perBar: 2, notes: [[0, 48, -7, 90], [48, 48, -7, 90], [96, 48, -4, 90], [144, 48, -4, 90]] },
  ],
  stab: [{ name: 'Stab', bars: 1, mode: 'min', dark: 0, notes: [[12, 3, 0, 70], [12, 3, 2, 70], [12, 3, 4, 70]] }],
  arp: [{ name: 'Arp', bars: 1, mode: 'min', dark: 0, notes: [[0, 6, 0, 70], [6, 6, 2, 70], [12, 6, 4, 70]] }],
};

test('plays Scaler patterns with their own rhythm, on the lead, cine and bass channels', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(1) });
  p.on = true;
  p.source = 'scaler';
  const r = p.bar({ plays: { lead: 1, cine: 1, bass: 1 }, k: 0, fresh: true });
  const lead = r.events.filter((e) => e.ch === LEAD_CH);
  assert.ok(lead.length >= 2);
  assert.deepEqual(lead.map((e) => e.at), lead.map((_, i) => i * 24), "the tune's own timing");
  assert.ok(r.events.some((e) => e.ch === BASS_CH));
  assert.equal(r.events.filter((e) => e.ch === CINE_CH).length, 3, 'a pad: one chord');
  assert.match(r.note, /scaler: .*bass Two bars/);
});

test("the cine's chord sits on the bass line's note, bar by bar", () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(2) });
  p.on = true;
  const one = p.bar({ plays: { cine: 1, bass: 1 }, k: 0, fresh: true }).events.filter((e) => e.ch === CINE_CH);
  const two = p.bar({ plays: { cine: 1, bass: 1 }, k: 1 }).events.filter((e) => e.ch === CINE_CH);
  assert.deepEqual(one.map((e) => e.deg), [0, 2, 4], 'bass on home (-7): the home chord');
  assert.deepEqual(two.map((e) => e.deg), [3, 5, 7], 'bass on -4: the chord on the 4th');
});

test('the genre decides what plays; the lead rests the bar before a drop', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(3) });
  p.on = true;
  const r = p.bar({ plays: { lead: 0, cine: 0, bass: 2 }, k: 0, fresh: true });
  assert.ok(r.events.every((e) => e.ch === BASS_CH));
  assert.ok(p.bar({ plays: { lead: 1, bass: 1 }, k: 1, rollBars: 1 }).events.every((e) => e.ch !== LEAD_CH));
});

test('the lead hands over to its answer every 8 bars; "new melody" waits for a 4-bar line', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(4) });
  p.on = true;
  p.source = 'scaler';
  p.bar({ plays: { lead: 1 }, k: 0, fresh: true });
  const first = p.state().lead;
  for (let k = 1; k < 8; k++) p.bar({ plays: { lead: 1 }, k });
  assert.match(p.bar({ plays: { lead: 1 }, k: 8 }).note, /lead: Motif . 2/);
  assert.notEqual(p.state().lead, first);
  const fam = p.lead.fam.name;
  p.renew();
  assert.equal(p.bar({ plays: { lead: 1 }, k: 9 }).note, '');
  for (let k = 10; k < 12; k++) p.bar({ plays: { lead: 1 }, k });
  assert.match(p.bar({ plays: { lead: 1 }, k: 12 }).note, /new lead/);
  assert.notEqual(p.lead.fam.name, fam);
});

test('in the conductor: "scaler on" plays live notes and no Polymath grids', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), rng: seeded(5) });
  c.scaler.bank = BANK;
  c.start();
  c.steer(`groove ${PROGRAMS.find((p) => p.id === 'afterlife')?.id ?? PROGRAMS[0].id}`);
  c.steer('scaler on');
  for (let b = 1; b <= 12; b++) {
    c.barLine(b);
    c.started = true;
    for (let t = 0; t < c.ticksPerBar; t++) c.playNotes((b - 1) * c.ticksPerBar + t);
  }
  assert.equal(c.scaler.on, true);
  assert.equal(c.melody.on, true);
  assert.ok(sent.some((m) => m.type === 'note' && m.vel > 0));
  assert.ok(sent.filter((m) => m.type === 'note').every((m) => Number.isInteger(m.note)));
  assert.equal(sent.filter((m) => m.type === 'grid').length, 0);
  const late = sent.slice(sent.findIndex((m) => m.type === 'note'));
  assert.ok(!late.some((m) => m.type === 'live' && /^poly(port)?\./.test(m.key)), 'no Polymath knob moves while it plays');
  c.steer('scaler off');
  assert.equal(c.scaler.on, false);
});

test('the written lead: 4 bars, every style, strong beats on chord notes, the phrase ends home', () => {
  const rng = seeded(11);
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const w = writeLead(rng, { tone: i % 3 - 1, leadStyle: i % 5 === 0 ? 'arp' : undefined });
    seen.add(w.style);
    assert.equal(w.bars.length, 4);
    for (const bar of w.bars) {
      assert.ok(bar.length >= 1 && bar.length <= 8, `${w.style}: ${bar.length} notes a bar`);
      for (const n of bar) assert.ok(n.at >= 0 && n.at < 96 && n.len > 0 && n.ct >= 0 && n.ct < CT.length);
      const first = bar.reduce((a, b) => (b.at < a.at ? b : a));
      if (first.at === 0) assert.equal(first.pass === 0 || w.style === 'slow', true, 'the downbeat is a chord note');
    }
    if (w.style !== 'pluck') {
      const last = w.bars[3].reduce((a, b) => (b.at > a.at ? b : a));
      assert.deepEqual([last.ct, last.pass], [0, 0], `${w.style} lands on the root`);
    }
  }
  assert.deepEqual([...seen].sort(), ['hook', 'pluck', 'slow']);
});

test('the written lead follows the chord the bass gives each bar', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(12) });
  p.on = true;
  p.bar({ plays: { lead: 1, bass: 1 }, k: 0, fresh: true });
  const w = p.written;
  const two = p.bar({ plays: { lead: 1, bass: 1 }, k: 1 }).events.filter((e) => e.ch === LEAD_CH);
  assert.deepEqual(two.map((e) => e.deg), w.bars[1].map((n) => stepOf(n, 3)), 'bar 2: bass on -4 = the 4th, the lead moves with it');
});

test('hold, keep and bring back a lead', () => {
  const saved = [];
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(13) });
  p.store = { save: (k) => saved.push(k.length) };
  p.on = true;
  p.bar({ plays: { lead: 1, bass: 1 }, k: 0, fresh: true });
  const first = p.written.bars;
  assert.equal(p.keepLead(), 1);
  assert.deepEqual(saved, [1]);
  p.bar({ plays: { lead: 1, bass: 1 }, k: 0, fresh: true });
  assert.notDeepEqual(p.written.bars, first, 'a new groove: a new lead');
  p.hold = true;
  const second = p.written.bars;
  p.bar({ plays: { lead: 1, bass: 1 }, k: 0, fresh: true });
  assert.deepEqual(p.written.bars, second, 'held: it stays');
  assert.equal(p.recallLead(1), true);
  assert.deepEqual(p.written.bars, first);
  assert.equal(p.recallLead(9), false);
});

test('in the conductor: "keep lead", "lead 1", "hold lead", "free lead"', () => {
  const c = new Conductor({ send: () => {}, rng: seeded(14) });
  c.scaler.bank = BANK;
  c.start();
  c.steer('scaler on');
  for (let b = 1; b <= 3; b++) (c.barLine(b), (c.started = true));
  c.steer('keep lead');
  assert.equal(c.scaler.kept.length, 1);
  c.steer('free lead');
  assert.equal(c.scaler.hold, false);
  c.steer('lead 1');
  assert.equal(c.scaler.hold, true);
  assert.equal(c.scaler.written.name, 'lead 1');
  c.steer('scaler lead');
  assert.equal(c.scaler.source, 'scaler');
  assert.equal(c.scaler.on, true, '"scaler lead" does not switch the player');
});

test('the Crowd Melody device: the written lead becomes one grid of 32 eighths, on the chords, with a clock lane', async () => {
  const { leadGrid, stepOf: step } = await import('../conductor/leadwriter.js');
  const w = { bars: [[{ at: 0, len: 10, ct: 0, pass: 0, vel: 90 }], [{ at: 12, len: 10, ct: 1, pass: 0, vel: 90 }], [], [{ at: 90, len: 4, ct: 0, pass: 0, vel: 90 }]] };
  const masks = leadGrid(w, [0, 3, 0, 4]);
  assert.equal(masks.length, 32);
  assert.equal(masks[0], 1 << step(w.bars[0][0], 0), 'bar 1, beat 1: the root (row 1)');
  assert.equal(masks[9], 1 << step(w.bars[1][0], 3), 'bar 2, the 2nd eighth: the third of the chord on the 4th');
  assert.equal(masks[31], 1 << 4, 'bar 4, the last eighth: the root of the chord on the 5th');
  assert.ok(masks.every((m) => m >= 0 && m < 4096));

  const p = new ScalerPlayer({ bank: BANK, rng: seeded(15) });
  p.on = true;
  p.leadTo = 'device';
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const r = p.bar({ plays: { lead: 1, bass: 1 }, k: 0, fresh: true, bar: 1 }, knobs);
  assert.equal(r.melody.part, 'lead');
  assert.equal(r.melody.masks.length, 32);
  assert.equal(r.melody.clock, 'R'.charCodeAt(0) - 64, 'the lane closest to 8 hits a bar');
  assert.ok(r.events.every((e) => e.ch !== LEAD_CH), 'no live lead notes while the device plays it');
  assert.equal(p.bar({ plays: { lead: 1, bass: 1 }, k: 1, bar: 2 }, knobs).melody, null, 'written once');
});
