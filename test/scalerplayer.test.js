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
  for (let i = 0; i < 120; i++) {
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
  assert.deepEqual([...seen].sort(), ['call', 'hook', 'pedal', 'pluck', 'slow']);
});

test('the dark leads: the call leaves space, the pedal holds one note against the chords', () => {
  const rng = seeded(21);
  const got = {};
  for (let i = 0; i < 200 && Object.keys(got).length < 2; i++) {
    const w = writeLead(rng, { tone: -1 });
    if (w.style === 'call' || w.style === 'pedal') got[w.style] = w;
  }
  const c = got.call.bars;
  assert.equal(c[1].length, 1, 'bar 2 of the call: one long note, the echo');
  assert.deepEqual(c[0], c[2], 'bar 3 says the call again');
  assert.deepEqual(c[3].slice(-2).map((n) => [n.ct, n.pass]), [[0, 1], [0, 0]], 'falls home through the note above');
  const p = got.pedal.bars;
  const held = p[0][0].abs;
  assert.ok(Number.isInteger(held));
  assert.equal(stepOf(p[0][0], 0), stepOf(p[0][0], 3), 'the pedal note ignores the chord root');
  assert.equal(p[1].at(-1).abs, held + 1, 'bar 2 leans on the note above');
  assert.deepEqual([p[3].at(-1).ct, p[3].at(-1).pass, p[3].at(-1).abs], [0, 0, undefined], 'ends home');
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
  const r = p.bar({ plays: { lead: 1, bass: 1, cine: 1 }, k: 0, fresh: true, bar: 1 }, knobs);
  assert.deepEqual(r.melody.map((g) => g.part), ['lead', 'bass', 'cine'], 'all three devices');
  for (const g of r.melody) {
    assert.equal(g.masks.length, 32);
    if (g.part === 'bass') assert.deepEqual([g.clock, g.steps], [26, 16], 'the bass: on the kick lane Z, 16 quarter notes (his ruling 2026-12-11)');
    else assert.equal(g.clock, 'R'.charCodeAt(0) - 64, 'the lane closest to 8 hits a bar');
  }
  assert.equal(r.events.length, 0, 'no live notes while the devices play');
  assert.equal(p.bar({ plays: { lead: 1, bass: 1 }, k: 1, bar: 2 }, knobs).melody, null, 'written once');
  // the bass grid: a simple part on the Scaler line's chords (Two bars = home, the 4th, repeated)
  const bass = p.now.bass; // the bass as 32 eighths (the device gets its beats as 16 quarters)
  assert.deepEqual(r.melody[1].masks, [...bass.filter((_, i) => i % 2 === 0), ...new Array(16).fill(0)]);
  const firstOf = (bar) => bass.slice(bar * 8, bar * 8 + 8).find(Boolean);
  assert.deepEqual([0, 1, 2, 3].map(firstOf), [1, 1 << 3, 1, 1 << 3], 'each bar starts on its chord root, home on row 1');
  assert.ok(r.melody[1].gate >= 10 && r.melody[1].gate <= 400, 'the bass says its note length');
  // the cine: written by cinewriter.js on the same chords, with the gate its kind wants
  assert.ok(p.now.cine.some(Boolean), 'the cine is written');
  assert.equal(r.melody[2].masks.some(Boolean), p.cine.written.kind === 'pad', "the lead's turn: only a held pad plays under it (2026-12-22)");
  assert.ok(r.melody[2].gate >= 10 && r.melody[2].gate <= 400);
  // "new melody": only the lead's grid again; "new song": all three
  p.renew();
  let m = null;
  for (let k = 2; k <= 4 && !m; k++) m = p.bar({ plays: { lead: 1 }, k, bar: k + 1 }, knobs).melody;
  assert.deepEqual(m.map((g) => g.part), ['lead'], 'his bass and cine edits stay');
  p.newSong();
  const knobs2 = { ...knobs, 'fills.kick.1': 8 }; // another lane now runs 8 a bar
  assert.equal(p.bar({ plays: { lead: 1 }, k: 5, bar: 6 }, knobs2).melody, null, 'a new song waits for the top of the loop');
  const all = p.bar({ plays: { lead: 1 }, k: 8, bar: 9 }, knobs2).melody;
  assert.deepEqual(all.map((g) => g.part), ['lead', 'bass', 'cine']);
  assert.ok(all.every((g) => g.clock === 'R'.charCodeAt(0) - 64), 'the devices keep their lane while it runs; the kick now plays 16 a bar, so the bass joins them');
});

test('gridOf: the lowest note sets the octave, high notes fold down', async () => {
  const { gridOf } = await import('../conductor/scalerplayer.js');
  const g = gridOf([{ col: 0, deg: -7 }, { col: 1, deg: -3 }, { col: 2, deg: 6 }]);
  assert.deepEqual(g.slice(0, 3), [1, 1 << 4, 1 << 6], 'home an octave down = row 1; 6 steps above home = 13 rows up -> folds to row 7');
});

test('"new melody" with the Crowd Melody devices: new bass, cine and lead together; "new lead": the lead alone', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  const c = new Conductor({ send: () => {} });
  c.scaler.on = true;
  c.steer('new melody');
  assert.equal(c.scaler.newParts, true, 'all three on the next bar');
  c.scaler.newParts = false;
  c.steer('new lead');
  assert.equal(c.scaler.newParts, false);
  assert.equal(c.scaler.renewing, true);
});

test('the cine writer: five kinds, on the chords, out of a busy lead\'s way, different each new song', async () => {
  const { writeCine, voice, CINE_KINDS, chooseKind } = await import('../conductor/cinewriter.js');
  const rng = seeded(11);
  const roots = [0, 3, 5, 4];
  // a busy lead: notes on every even column
  const lead = Array.from({ length: 32 }, (_, c) => (c % 2 === 0 ? 1 : 0));
  const names = new Set();
  for (const kind of CINE_KINDS) for (let n = 0; n < 6; n++) {
    const w = writeCine(rng, { kind, roots, leadMasks: lead });
    assert.ok(w.hits.length > 0, `${kind} plays`);
    names.add(w.name);
    for (const { col, deg } of w.hits) {
      assert.ok(col >= 0 && col < 32);
      if (kind === 'arp' || kind === 'pulse') assert.equal(lead[col], 0, `${kind} rests where the busy lead plays`);
      if (kind === 'answer') assert.equal(lead[col], 0, 'answers sit in the lead\'s rests');
      if (kind !== 'counter') {
        const r = roots[Math.floor(col / 8)];
        const d = (((deg - r) % 7) + 7) % 7;
        assert.ok([0, 1, 2, 3, 4, 6].includes(d), `${kind}: a chord note (or its colour) of bar ${Math.floor(col / 8) + 1}`);
      }
    }
  }
  assert.ok(names.size >= 12, `many different cine parts (${names.size})`);
  // smooth voice leading: the next chord sits near the last one
  const a = voice(0, [0, 2, 4], 3);
  const b = voice(3, [0, 2, 4], a.reduce((x, y) => x + y) / 3);
  assert.ok(Math.abs(b.reduce((x, y) => x + y) / 3 - a.reduce((x, y) => x + y) / 3) <= 2, 'the 4th chord moves by an inversion, not a jump');
  // each genre style can give several kinds
  const kinds = new Set(Array.from({ length: 40 }, () => chooseKind(rng, 'pad')));
  assert.ok(kinds.size >= 3);
});

test('"new melody" in device mode: the cine changes too', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(5) });
  p.on = true;
  p.leadTo = 'device';
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const grids = [];
  for (let n = 0; n < 6; n++) {
    p.newSong();
    const m = p.bar({ plays: { lead: 1, bass: 1, cine: 2 }, k: n, bar: 4 * n + 1, cineStyle: 'pad' }, knobs).melody; // the top of each 4-bar loop
    assert.ok(m.some((g) => g.part === 'cine'));
    grids.push(JSON.stringify(p.now.cine)); // as written: it may be the lead's turn
  }
  assert.ok(new Set(grids).size >= 4, `the cine grid differs between new songs (${new Set(grids).size} of 6)`);
});

test('"new melody" waits for the top of the 4-bar loop', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(6) });
  p.on = true;
  p.leadTo = 'device';
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const info = { plays: { lead: 1, bass: 1, cine: 2 }, cineStyle: 'pad' };
  p.bar({ ...info, bar: 1, fresh: true }, knobs);
  p.bar({ ...info, bar: 2 }, knobs);
  p.newSong();
  assert.equal(p.state().newAt, 5);
  assert.equal(p.bar({ ...info, bar: 3 }, knobs).melody, null);
  assert.equal(p.bar({ ...info, bar: 4 }, knobs).melody, null);
  const m = p.bar({ ...info, bar: 5 }, knobs).melody;
  assert.deepEqual(m.map((g) => g.part).sort(), ['bass', 'cine', 'lead']);
  assert.equal(p.state().newAt, null);
});

test('EVOLVE: two columns change every 8 bars, and in between the tune repeats as it is', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(9) });
  p.on = true;
  p.leadTo = 'device';
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const info = { plays: { lead: 2, bass: 2, cine: 2 }, leadStyle: 'riff', cineStyle: 'stab', tone: -1 };
  const first = p.bar({ ...info, bar: 1, fresh: true }, knobs).melody;
  const start = first.find((g) => g.part === 'lead').masks;
  const roots = JSON.stringify(p.now.roots);
  p.setEvolve(true);
  let last = start;
  let changes = 0;
  let cineChanged = false;
  for (let b = 2; b <= 80; b++) {
    const cineWas = JSON.stringify(p.now.cine);
    const m = p.bar({ ...info, bar: b, section: 'break' }, knobs).melody ?? []; // both parts heard (no turns), as in a breakdown
    for (const g of m) assert.equal(g.steps, 32);
    const lead = b > 2 && m.find((g) => g.part === 'lead');
    if (JSON.stringify(p.now.cine) !== cineWas) cineChanged = true;
    assert.ok(!m.some((g) => g.part === 'bass'), 'the bass (the chords) stays');
    if (!lead) continue;
    const moved = lead.masks.filter((x, i) => x !== last[i]).length;
    assert.ok(moved === 0 || ((b - 1) % 8 === 0 && moved <= 2), `bar ${b}: at most two columns, at the top of 8 bars (${moved})`);
    if (!moved) continue; // only the note length
    last = lead.masks;
    changes += 1;
  }
  assert.ok(changes >= 7, `it keeps evolving (${changes} bars changed)`);
  assert.ok(p.state().evolve);
  assert.equal(JSON.stringify(p.now.roots), roots, 'on the same chords');
  assert.ok(cineChanged, 'the cine turns too');
  p.setEvolve(false);
  assert.equal(p.bar({ ...info, bar: 81 }, knobs).melody?.some((g) => g.part === 'lead' && JSON.stringify(g.masks) !== JSON.stringify(last)) ?? false, false, 'off: the lead stays');
});

test('the riff: techno leads are short rhythmic figures of few notes', () => {
  const rng = seeded(4);
  for (let i = 0; i < 20; i++) {
    const w = writeLead(rng, { leadStyle: 'riff' });
    assert.ok(['riff', 'pedal', 'pluck'].includes(w.style));
    if (w.style !== 'riff') continue;
    assert.equal(w.bars.length, 4);
    const rhythm = JSON.stringify(w.bars[0].map((n) => n.at));
    for (const bar of w.bars) assert.equal(JSON.stringify(bar.map((n) => n.at)), rhythm, 'the same rhythm every bar');
    assert.ok(w.bars[0].length >= 3 && w.bars[0].length <= 5);
  }
});

test('the three parts fit together (his ask 2026-12-10): a simple bass, a lead that breathes, a sparse cine', async () => {
  const fs = await import('node:fs');
  const { GENRES } = await import('../conductor/programs.js');
  const { BASS_MAX_PER_BAR } = await import('../conductor/basswriter.js');
  const { LEAD_BREATH, LEAD_MAX_COLS, leadCols, longestRest } = await import('../conductor/leadwriter.js');
  const { SPARSE_KINDS } = await import('../conductor/cinewriter.js');
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const rows = (m) => [...Array(12).keys()].filter((r) => m & (1 << r));
  const perBar = (masks) => [0, 1, 2, 3].map((b) => masks.slice(b * 8, b * 8 + 8).filter(Boolean).length);
  let clash = 0;
  let onsets = 0;
  for (const g of GENRES) for (let seed = 1; seed <= 40; seed++) {
    const p = new ScalerPlayer({ bank, rng: seeded(seed) });
    p.on = true;
    p.leadTo = 'device';
    const m = g.melody;
    const r = p.bar({ ...m, plays: { lead: m.lead, bass: m.bass, cine: m.cine }, fresh: true, bar: 1, k: 0 }, knobs);
    const part = Object.fromEntries(r.melody.map((x) => [x.part, x]));
    const roots = p.now.roots;
    // the bass: 1-4 notes a bar, starting on the chord's root, only root / 5th / octave (and one walk-in at the very end)
    const bass8 = p.now.bass; // as 32 eighths
    assert.ok(bass8.every((m, i) => i % 2 === 0 || !m), `${g.name} #${seed}: the bass plays on the beats (his ruling 2026-12-11)`);
    assert.deepEqual([part.bass.clock, part.bass.steps], [26, 16], 'on the kick lane, as quarter notes');
    for (const [b, n] of perBar(bass8).entries()) assert.ok(n >= 1 && n <= BASS_MAX_PER_BAR, `${g.name} #${seed}: bass bar ${b + 1} has ${n} notes`);
    for (let col = 0; col < 32; col++) {
      if (!bass8[col]) continue;
      assert.equal(rows(bass8[col]).length, 1, 'the bass plays one note at a time');
      if (col === 30) continue; // beat 4 of the last bar: maybe the walk-in
      const d = (((rows(bass8[col])[0] - roots[Math.floor(col / 8)]) % 7) + 7) % 7;
      assert.ok([0, 4].includes(d), `${g.name} #${seed}: bass col ${col + 1} is the root, its octave or its 5th`);
    }
    // the lead: a line that breathes, not a wall of notes (a techno riff is a loop: at most 4 hits a bar)
    const lead = new Set(part.lead.masks.flatMap((x, i) => (x ? [i] : [])));
    if (p.written.style === 'riff') assert.ok(perBar(part.lead.masks).every((n) => n <= 4), 'a riff: at most 4 hits a bar');
    else {
      assert.ok(lead.size <= LEAD_MAX_COLS, `${g.name} #${seed}: the ${p.written.style} lead plays ${lead.size} of 32`);
      assert.ok(longestRest(lead) >= LEAD_BREATH, `${g.name} #${seed}: the ${p.written.style} lead breathes`);
    }
    // the cine: sparse kinds only, at most 3 new chords or notes a bar
    assert.ok(SPARSE_KINDS.includes(p.cine.written.kind), `${g.name}: cine ${p.cine.written.kind}`);
    for (const n of perBar(part.cine.masks)) assert.ok(n <= 3, `${g.name} #${seed}: ${p.cine.written.name} plays ${n} times in a bar`);
    // counter and answer move in the lead's rests: off the downbeats they rarely start with it
    if (p.cine.written.kind !== 'pad') for (let col = 0; col < 32; col++) {
      if (col % 8 === 0 || !part.cine.masks[col]) continue;
      onsets += 1;
      if (lead.has(col)) clash += 1;
    }
  }
  assert.ok(clash <= onsets * 0.25, `the cine starts with the lead off the downbeat ${clash} of ${onsets} times`);
});

test('LIKE, DISLIKE, FAVORITE: the three parts together, banned for good, played back as they were (his ask 2026-12-10)', async () => {
  const fs = await import('node:fs');
  const { Favorites } = await import('../conductor/favorites.js');
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const saved = [];
  const favs = new Favorites({ store: { save: (d) => saved.push(JSON.parse(JSON.stringify(d))) } });
  favs.newShare = 1; // every new melody newly written here (the mix has its own test)
  const p = new ScalerPlayer({ bank, rng: seeded(31) });
  p.on = true;
  p.leadTo = 'device';
  p.favorites = favs;
  const info = { plays: { lead: 2, bass: 2, cine: 2 }, leadStyle: 'theme', cineStyle: 'pad' };
  let bar = 1;
  const play = () => p.bar({ ...info, k: bar - 1, bar: bar++ }, knobs);
  const first = play({ fresh: true }).melody;
  const grids = Object.fromEntries(first.map((g) => [g.part, g.masks]));
  const bass8 = [...p.now.bass]; // the bass as 32 eighths: what a favorite keeps
  // LIKE: one favorite with all three parts, once
  const liked = p.like({ genre: 'melodic' });
  assert.equal(liked.added, true);
  assert.deepEqual(liked.fav.parts.bass.masks, bass8);
  assert.deepEqual(liked.fav.parts.lead.masks, grids.lead);
  assert.deepEqual(liked.fav.parts.cine.masks, grids.cine);
  assert.equal(liked.fav.genre, 'melodic');
  assert.ok(liked.fav.tags.some((t) => t.startsWith('bass:')) && liked.fav.tags.some((t) => t.startsWith('cine:')));
  assert.equal(p.like().added, false, 'the same melody is saved once');
  assert.equal(p.state().favorites.now, liked.fav.id, 'the page shows it is a favorite');
  assert.equal(saved.at(-1).liked.length, 1, 'saved to the file');
  // DISLIKE (another melody): banned, and a new one at the top of the loop
  p.newSong();
  while ((bar - 1) % 4 !== 0) play();
  const second = Object.fromEntries(play().melody.map((g) => [g.part, g.masks]));
  assert.notDeepEqual(second.lead, grids.lead);
  const snap = p.snapshot();
  p.dislike();
  assert.equal(favs.banned.length, 1);
  assert.deepEqual(favs.banned[0].parts.lead.masks, snap.parts.lead.masks, 'filed whole, to rework later');
  assert.deepEqual(favs.banned[0].roots, snap.roots);
  assert.equal(p.newParts, true, 'a new melody comes in');
  assert.equal(favs.accept(snap, () => 0.99), false, 'a banned melody is never written again');
  for (const t of snap.tags) assert.equal(favs.scores[t], (liked.fav.tags.includes(t) ? 1 : 0) - 1);
  while ((bar - 1) % 4 !== 0) play();
  play();
  // FAVORITE: the liked melody comes back exactly, at the top of the loop
  const fav = p.playFavorite();
  assert.equal(fav.id, liked.fav.id);
  assert.equal(p.bar({ ...info, k: bar - 1, bar: bar++ }, knobs).melody, null, 'it waits for the top of the loop');
  let back = null;
  while (!back) back = play().melody;
  const b = Object.fromEntries(back.map((g) => [g.part, g]));
  assert.deepEqual([b.lead.masks, b.bass.masks, b.cine.masks], [grids.lead, grids.bass, grids.cine], 'the same three grids');
  assert.equal(b.bass.gate, Math.max(10, Math.round(liked.fav.parts.bass.gate / 2)), 'on the kick lane: half the gate (a quarter is two 8ths)');
  assert.equal(p.state().favorites.now, liked.fav.id);
  // a DISLIKE on a favorite takes it out of the bank
  assert.ok(p.dislike().removed);
  assert.equal(favs.liked.length, 0);
});

test('the favorites learn: disliked styles come back less often, liked ones stay', async () => {
  const fs = await import('node:fs');
  const { Favorites } = await import('../conductor/favorites.js');
  const bank = JSON.parse(fs.readFileSync(new URL('../sets/scaler-bank.json', import.meta.url)));
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const share = (favs) => {
    let offbeat = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const p = new ScalerPlayer({ bank, rng: seeded(seed) });
      p.on = true;
      p.leadTo = 'device';
      p.favorites = favs;
      p.bar({ plays: { lead: 2, bass: 2, cine: 2 }, leadStyle: 'riff', cineStyle: 'stab', fresh: true, bar: 1, k: 0 }, knobs);
      if (p.bass.style === 'four') offbeat += 1;
    }
    return offbeat;
  };
  const before = share(null);
  const favs = new Favorites();
  for (let i = 0; i < 4; i++) favs.nudge(['bass:four'], -1);
  const after = share(favs);
  assert.ok(before >= 40, `techno picks the four-on-the-beat bass often (${before} of 150)`);
  assert.ok(after <= before / 2, `after 4 dislikes far less often (${before} -> ${after} of 150)`); // (techno's pool is 2 of 3 "four": it halves, it cannot vanish)
  assert.ok(after > 0, 'but never never: new ideas still come');
  assert.equal(new Favorites().load({ scores: { a: 9 } }).score(['a']), 9);
  const f = new Favorites();
  f.nudge(['a'], 9);
  assert.equal(f.scores.a, 4, 'scores stay between -4 and 4');
});

test('in the conductor: "like melody", "dislike melody", "favorite melody"', async () => {
  const { Favorites } = await import('../conductor/favorites.js');
  const c = new Conductor({ send: () => {} });
  c.scaler.favorites = new Favorites();
  let called = [];
  c.scaler.like = () => (called.push('like'), { added: true, fav: { id: 1 } });
  c.scaler.dislike = () => (called.push('dislike'), { removed: null });
  c.scaler.playFavorite = () => (called.push('favorite'), { id: 1 });
  for (const w of ['like melody', 'dislike melody', 'favorite melody', 'like', 'dislike', 'favorite']) assert.ok(c.steer(w).understood, w);
  assert.deepEqual(called, ['like', 'dislike', 'favorite', 'like', 'dislike', 'favorite']);
  called = [];
  c.steer('keep this');
  c.steer('save lead');
  assert.deepEqual(called, [], 'the lead words still mean the lead');
});

test('NEW vs LIKED: of the new melodies, newShare are newly written and the rest liked ones; disliked ones are kept whole, never played (his ask 2026-12-10)', async () => {
  const { Favorites, NEW_SHARE } = await import('../conductor/favorites.js');
  const { Conductor } = await import('../conductor/conductor.js');
  assert.equal(NEW_SHARE, 0.6);
  const favs = new Favorites();
  const mel = (n) => ({ hash: `h${n}`, roots: [0, 3, 0, 3], parts: { lead: { masks: [n] }, bass: { masks: [1] }, cine: { masks: [2] } }, tags: [] });
  assert.equal(favs.pick(() => 0.99), null, 'nothing liked yet: always new');
  favs.like(mel(1));
  favs.like(mel(2));
  favs.like(mel(3));
  let liked = 0;
  const rng = seeded(9);
  for (let i = 0; i < 1000; i++) if (favs.pick(rng)) liked += 1;
  assert.ok(liked > 340 && liked < 460, `about 40 % liked: ${liked} of 1000`);
  assert.notEqual(favs.pick(() => 0.99, 'h2')?.hash, 'h2', 'never the melody that plays now');
  favs.setNewShare(0);
  assert.ok(favs.pick(() => 0.5), '0 % new: always a liked one');
  favs.setNewShare(1);
  assert.equal(favs.pick(() => 0.99), null);
  assert.equal(favs.setNewShare(0.67), 0.7, '10 % steps');
  favs.dislike(mel(2));
  assert.equal(favs.liked.length, 2);
  assert.deepEqual(favs.banned.map((b) => [b.hash, b.parts.lead.masks[0], b.id]), [['h2', 2, 2]], 'filed whole, its old favorite number too');
  favs.setNewShare(0);
  for (let i = 0; i < 6; i++) assert.notEqual(favs.pick(() => 0.5).hash, 'h2', 'a disliked one is never picked');
  assert.equal(new Favorites().load(favs.data()).newShare, 0, 'the setting is saved with the bank');
  // the words and the page's buttons
  const c = new Conductor({ send: () => {}, rng: seeded(4) });
  c.scaler.favorites = new Favorites();
  c.steer('more liked');
  assert.equal(c.scaler.favorites.newShare, 0.5);
  c.steer('more new');
  c.steer('more new');
  assert.equal(c.scaler.favorites.newShare, 0.7);
  c.steer('mix 60');
  assert.equal(c.state().scaler.favorites.newShare, 0.6);
});

test('GROOVE ON/OFF: "groove again" brings back the groove that played last', async () => {
  const { Conductor } = await import('../conductor/conductor.js');
  const c = new Conductor({ send: () => {}, rng: seeded(6) });
  const d = c.performer.drummer;
  const p = c.performer;
  assert.ok(p.labSteer('groove genre house'));
  const id = d.prog;
  assert.ok(id);
  p.labSteer('groove off');
  assert.equal(d.prog, null);
  p.labSteer('groove again');
  assert.equal(d.prog, id, 'the same groove again');
  p.labSteer('groove off');
  d.last = undefined;
  p.labSteer('groove again');
  assert.ok(d.prog, 'nothing played yet: the first program');
});

test("a Selfie recall stops the devices' clock lane in Live: they move to a lane that runs, the grid stays", () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(15) });
  p.on = true;
  p.leadTo = 'device';
  const knobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  const r = p.bar({ plays: { lead: 1, bass: 1, cine: 1 }, k: 0, fresh: true, bar: 1 }, knobs);
  assert.ok(r.melody.every((g) => g.clock === (g.part === 'bass' ? 26 : 18)), 'lead and cine on R, the bass on the kick (Z)');
  p.liveKnobs = { ...knobs };
  assert.deepEqual(p.clockCheck(), [], 'Live agrees: nothing to send');
  p.liveKnobs = { ...knobs, 'mute.cymbals.1': true }; // the recalled preset mutes lane R
  assert.deepEqual(p.clockCheck(), [{ part: 'lead', clock: 26 }, { part: 'cine', clock: 26 }], 'the kick lane still runs: lead and cine go there; the bass is there already');
  assert.deepEqual(p.clockCheck(), [], 'sent once');
  p.liveKnobs = { ...knobs, 'mute.kick.1': true }; // now the kick's floor lane stops instead
  const off = p.clockCheck();
  assert.deepEqual(off.map((m) => [m.part, m.clock, m.steps]), [['lead', 18], ['cine', 18], ['bass', 18, 32]].map((x) => (x.length === 2 ? [...x, undefined] : x)), 'lead and cine back to R; the bass leaves Z with its 8th-note grid');
  assert.deepEqual(off.at(-1).masks, p.now.bass);
  p.liveKnobs = { ...knobs };
  const on = p.clockCheck();
  assert.deepEqual(on.map((m) => [m.part, m.clock, m.steps]), [['bass', 26, 16]], 'the kick runs again: the bass goes back onto it');
  p.liveKnobs = { ...knobs, 'mute.cymbals.1': true, 'mute.kick.1': true };
  assert.deepEqual(p.clockCheck().filter((m) => m.part !== 'bass'), [], 'no lane runs at all: lead and cine keep their letter');
  p.leadTo = 'notes';
  assert.deepEqual(p.clockCheck(), [], 'live notes: no devices to clock');
});

test('the bass leaves the kick lane when its line has notes between the beats (a liked melody from before), or the kick is not four a bar', () => {
  const p = new ScalerPlayer({ bank: BANK, rng: seeded(15) });
  const knobs = { 'fills.kick.1': 2 };
  const beats = new Array(32).fill(0).map((_, i) => (i % 8 === 0 ? 1 : 0));
  assert.deepEqual([p.bassOut(beats, 300, 18, knobs).clock, p.bassOut(beats, 300, 18, knobs).gate], [26, 150]);
  const off = beats.map((m, i) => (i === 3 ? 1 : m));
  assert.deepEqual(p.bassOut(off, 300, 18, knobs), { part: 'bass', masks: off, gate: 300, steps: 32, clock: 18 });
  assert.equal(p.bassOut(beats, 300, 18, { 'fills.kick.1': 3 }).clock, 18, 'a kick of 6 a bar: not quarter notes');
});

test('the conductor sends the new clock letters to the lead, bass and cine devices', () => {
  const sent = [];
  const c = new Conductor({ log: () => {}, send: (m) => sent.push(m) });
  const sc = c.scaler;
  sc.bank = BANK;
  sc.on = true;
  sc.leadTo = 'device';
  sc.lastKnobs = { 'fills.kick.1': 2, 'fills.cymbals.1': 4, 'main.cymbals': '1/16' };
  sc.sentClock = 'R'.charCodeAt(0) - 64;
  sc.lane = 'R';
  c.melody.on = true;
  c.running = false;
  assert.equal(c.liveDrums({ ...sc.lastKnobs, 'mute.cymbals.1': true }), null, 'not playing: nothing');
  c.running = true;
  c.liveDrums({ ...sc.lastKnobs, 'mute.cymbals.1': true });
  const clocks = sent.filter((m) => m.type === 'melodyClock');
  assert.deepEqual(clocks.map((m) => m.part), ['lead', 'cine', 'bass'], 'no grid known yet: the letter only');
  assert.ok(clocks.every((m) => m.clock === 26));
});
