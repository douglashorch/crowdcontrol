import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Performer } from '../conductor/performer.js';
import { Conductor, seeded } from '../conductor/conductor.js';
import { Drummer, programBar, knobsOf, outOf, knobsFromLive, anchors, yoursBar, evolve, CYCLE } from '../conductor/drummer.js';
import { PROGRAMS, GENRES, melodyOf } from '../conductor/programs.js';
import { Melody, LEAD_CH, CINE_CH, BASS_CH, DEFAULT_KEY } from '../conductor/melody.js';
import { ONE_SHOTS, TOGGLES } from '../conductor/moves.js';
import { SPICES } from '../conductor/spices.js';
import { locate, DRUM_PARTS } from '../shared/live.js';
import { laneGrid, laneSteps } from '../shared/chronology.js';

const sounds = { kick: [0, 0, 0, 0], snare: [3, 0, 2, 1], cymbals: [1, 1, 0, 0], perc: [2, 0, 3, 0] };
const PULSES = { '1/32': 32, '1/24': 24, '1/20': 20, '1/16': 16, '1/12': 12 };
const grid = (t, p, l) => laneGrid({ steps: t[`steps.${p}.${l}`] ?? laneSteps(p, l, t[`steps.${p}`]), fills: t[`fills.${p}.${l}`], shift: t[`shift.${p}.${l}`], clock: t[`clock.${p}.${l}`] }, PULSES[t[`main.${p}`]] ?? 16);
const valid = (out, why) => {
  for (const [key, value] of Object.entries(out)) if (!/^steps\.\w+$/.test(key)) assert.ok(locate(key, value), `${why}: ${key}`); // steps.kick = the drummer's plan; Live gets each lane's own
  for (const p of DRUM_PARTS) {
    assert.ok(out[`steps.${p}`] >= 1 && out[`steps.${p}`] <= 8, `${why} steps.${p}`);
    assert.ok(PULSES[out[`main.${p}`]], `${why} main.${p} = ${out[`main.${p}`]}`);
    assert.ok(out[`trig.${p}`] >= 0 && out[`trig.${p}`] <= 100, `${why} trig.${p}`);
    for (let l = 1; l <= 4; l++) {
      assert.ok(out[`fills.${p}.${l}`] >= 1 && out[`fills.${p}.${l}`] <= 8, `${why} fills.${p}.${l}`);
      assert.ok(out[`shift.${p}.${l}`] >= 0 && out[`shift.${p}.${l}`] <= 7, `${why} shift.${p}.${l}`);
      assert.ok(out[`clock.${p}.${l}`] >= 1 && out[`clock.${p}.${l}`] <= 16, `${why} clock.${p}.${l}`);
      assert.equal(out[`hub.${p}.${l}`], true, `${why}: the Hub stays open (silent lanes are muted, not closed)`);
    }
  }
};

test('every program, every bar of four cycles, every level: exact grids, real knobs', () => {
  for (const prog of PROGRAMS) {
    for (let base = 0; base <= 4; base += 2) {
      for (let i = 0; i < 4 * CYCLE; i++) {
        const why = `${prog.id} base ${base} bar ${i + 1}`;
        const r = programBar(prog, { i, base, seed: 5 });
        const out = outOf(knobsOf(r.bar, sounds)); // throws if a grid cannot be played exactly
        valid(out, why);
        for (const colour of [-3, 3]) for (const lift of [-2, 2]) valid(outOf(knobsOf(programBar(prog, { i, base, seed: 5, colour, lift }).bar, sounds)), `${why} colour ${colour} lift ${lift}`);
      }
      // and the forced bars
      for (const fill of ['big', 'small', ...Object.keys(prog.fills ?? {})]) {
        const r = programBar(prog, { i: 5, base, seed: 5, force: { fill } });
        valid(outOf(knobsOf(r.bar, sounds)), `${prog.id} forced ${fill}`);
      }
    }
  }
});

test('the floor holds: four-on-the-floor programs keep the kick on every beat, at 100 %', () => {
  for (const prog of PROGRAMS.filter((p) => p.floor === 'four')) {
    for (let i = 0; i < 2 * CYCLE; i++) {
      const r = programBar(prog, { i, base: 2, seed: 9 });
      const out = outOf(knobsOf(r.bar, sounds));
      const turn = /turn|drop|kick out/.test(r.notes.join(' '));
      if (turn) continue; // the turn bar may take the kick out on purpose
      const beats = new Set();
      for (let l = 1; l <= 4; l++) if (out[`hub.kick.${l}`]) [...grid(out, 'kick', l)].forEach((c, t) => c === 'x' && beats.add(t));
      for (const t of [0, 4, 8, 12]) assert.ok(beats.has(t), `${prog.id} bar ${i + 1}: kick on beat ${t / 4 + 1}`);
      assert.equal(out['trig.kick'], 100, `${prog.id} bar ${i + 1}: the kick never gambles`);
    }
  }
});

test('the backbeat holds: programs with a backbeat play it every plain bar', () => {
  for (const prog of PROGRAMS.filter((p) => p.backbeat)) {
    const [a, b2] = prog.backbeat; // the two steps, e.g. [4, 12] or [8] for half time
    for (let i = 0; i < CYCLE; i++) {
      const r = programBar(prog, { i, base: 2, seed: 3 });
      if (r.notes.some((n) => /fill|turn/.test(n))) continue;
      const out = outOf(knobsOf(r.bar, sounds));
      const hits = new Set();
      for (let l = 1; l <= 4; l++) if (out[`hub.snare.${l}`]) [...grid(out, 'snare', l)].forEach((c, t) => c === 'x' && hits.add(t));
      for (const t of [a, b2].filter((x) => x !== undefined)) assert.ok(hits.has(t), `${prog.id} bar ${i + 1}: backbeat on step ${t + 1}`);
    }
  }
});

test('cycles differ but stay at home: the first bar of each cycle is the core', () => {
  for (const prog of PROGRAMS) {
    const plans = new Set();
    for (let c = 0; c < 4; c++) plans.add(JSON.stringify(programBar(prog, { i: c * CYCLE + 20, base: 2, seed: 4 }).notes));
    if ((prog.moves ?? []).length > 1) assert.ok(plans.size > 1, `${prog.id}: four cycles all the same`);
  }
});

test('every spice over every program: still real knobs', () => {
  const d = new Drummer({ sounds, seed: 2 });
  for (const prog of PROGRAMS) {
    d.start(prog.id);
    for (const sp of SPICES) d.toggleSpice(sp.id);
    for (let n = 0; n < 40; n++) valid(d.bar().out, `${prog.id} with every spice`);
    for (const sp of SPICES) d.toggleSpice(sp.id);
  }
});

test('the drummer: hold, switch, more and less', () => {
  const d = new Drummer({ sounds, seed: 2 });
  const prog = PROGRAMS[0];
  d.start(prog.id);
  const first = d.bar();
  assert.equal(first.fresh, true, 'a new groove sends every knob');
  assert.equal(d.bar().fresh, false);
  d.toggleHold();
  const held = d.bar();
  assert.deepEqual(held.out, d.bar().out, 'HOLD repeats the bar');
  d.toggleHold();
  d.switchUp(); // waits for the next 8-bar line
  let r = d.bar();
  while (r.b !== 0) r = d.bar();
  assert.equal(r.cycle, 1, 'SWITCH starts a new cycle on the next 8-bar line');
  assert.ok(d.i <= 16, 'and not later than that line');
  d.base = 4;
  d.more();
  assert.equal(d.base, 4);
  d.base = 0;
  d.less();
  assert.equal(d.base, 0);
});

test('Yours: evolves his preset, never moves the anchors, comes home every cycle', () => {
  // a preset like his slot 22: kick 4/4, clap 2+4, 16th hats, /3 perc, 8th perc
  const v = {};
  for (const p of DRUM_PARTS) {
    Object.assign(v, { [`steps.${p}`]: 8, [`main.${p}`]: '1/16', [`reset.${p}`]: 'bar', [`swing.${p}`]: 0, [`trig.${p}`]: 100 });
    for (let l = 1; l <= 4; l++) Object.assign(v, { [`clock.${p}.${l}`]: 1, [`fills.${p}.${l}`]: 1, [`shift.${p}.${l}`]: 0, [`pitch.${p}.${l}`]: 0, [`mute.${p}.${l}`]: true, [`hub.${p}.${l}`]: true });
  }
  Object.assign(v, { 'fills.kick.1': 2, 'mute.kick.1': false, 'fills.snare.4': 1, 'shift.snare.4': 4, 'mute.snare.4': false, 'fills.cymbals.1': 8, 'mute.cymbals.1': false, 'fills.perc.3': 8, 'clock.perc.3': 3, 'mute.perc.3': false, 'fills.perc.4': 1, 'mute.perc.4': false });
  const home = knobsFromLive(v);
  assert.deepEqual([...anchors(home)].sort(), ['kick.1', 'snare.4']);
  for (let i = 0; i < 3 * CYCLE; i++) {
    const r = yoursBar(home, { i, base: 2, seed: 8 });
    if (!/kick out/.test(r.notes.join(' '))) assert.deepEqual(r.knobs.kick.lanes[1], home.kick.lanes[1], `bar ${i + 1}: the kick does not move`);
    assert.deepEqual(r.knobs.snare.lanes[4], home.snare.lanes[4], `bar ${i + 1}: the clap does not move`);
    valid(outOf(r.knobs), `yours bar ${i + 1}`);
    if (i % CYCLE === 0) for (const p of ['snare', 'perc']) assert.deepEqual(r.knobs[p].lanes, home[p].lanes, `bar ${i + 1}: home again`);
  }
});

test('the words: groove <program>, groove off, verdicts; no genre touches the tempo', () => {
  const p = new Performer({ rng: seeded(1) });
  assert.equal(p.steer(`groove ${PROGRAMS[0].id}`), true);
  let r = p.bar();
  assert.equal(r.section, 'lab');
  assert.equal(r.target.tempo, undefined, 'Live keeps his tempo');
  assert.ok(PROGRAMS.every((x) => x.bpm === undefined), 'no program has a tempo');
  for (const syn of ['bass', 'lead', 'cine']) for (let q = 1; q <= 4; q++) assert.equal(r.target[`poly.${syn}.${q}.out`], false);
  assert.equal(p.steer('groove more'), true);
  assert.equal(p.steer('groove spice poly'), true);
  assert.equal(p.steer('groove keep the hats are great'), true);
  assert.equal(p.verdict.program, PROGRAMS[0].id);
  assert.equal(p.verdict.words, 'the hats are great');
  assert.deepEqual(p.labState().spices, ['poly']);
  assert.equal(p.steer('groove off'), true);
  r = p.bar();
  assert.notEqual(r.section, 'lab');
  assert.equal(r.target.tempo, undefined);
  assert.equal(p.drummer.bpmLock, undefined, 'BPM LOCK is gone');
});

test('the conductor sends every knob when a groove starts, and keeps the melody quiet', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), rng: seeded(3) });
  c.start();
  c.barLine(1);
  c.steer(`groove ${PROGRAMS[0].id}`);
  sent.length = 0;
  c.barLine(2);
  const keys = new Set(sent.filter((m) => m.type === 'live').map((m) => m.key));
  assert.ok(keys.has('fills.kick.1'));
  // lane mutes wait for their pulse: 2 pulses before the bar line (bar 2 starts at pulse 96)
  assert.ok(!keys.has('mute.perc.4') && c.timed.some((e) => e.tick === 94 && e.msg.key === 'mute.perc.4'));
  assert.ok(!keys.has('tempo'), 'a groove never changes the tempo');
  assert.equal(sent.filter((m) => m.type === 'note').length, 0);
});

test("groove pads wait for Live's launch quantization, like clips", () => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), rng: seeded(3) });
  c.start();
  c.setQuantization(2); // 4 bars
  c.barLine(1);
  c.started = true;
  c.barLine(2);
  c.steer(`groove ${PROGRAMS[1].id}`);
  assert.deepEqual(c.state().launch.next, { name: PROGRAMS[1].name, bar: 5 });
  c.steer(`groove ${PROGRAMS[2].id}`); // a newer press replaces the waiting one
  c.barLine(3);
  c.barLine(4);
  assert.equal(c.state().lab, null, 'not before the launch point');
  c.barLine(5);
  assert.equal(c.state().lab.id, PROGRAMS[2].id, 'on bar 5');
  assert.equal(c.state().launch.next, null);
  // shorter than a bar (1/4) and None: the next bar
  c.setQuantization(7);
  c.steer('groove off');
  c.barLine(6);
  assert.equal(c.state().lab, null);
  // the other words act at once
  c.steer(`groove ${PROGRAMS[0].id}`);
  c.barLine(7);
  assert.equal(c.steer('groove more').understood, true);
  assert.equal(c.state().launch.next, null);
});

test('the genre row: four genres in his order, six variations each, every program in at most one', () => {
  assert.deepEqual(GENRES.map((g) => g.name), ['Techno', 'Melodic Techno', 'House', 'Breaks']);
  for (const g of GENRES) assert.equal(g.programs.length, 6, g.name);
  for (const g of GENRES) for (const id of g.programs) assert.equal(PROGRAMS.find((p) => p.id === id).genre, g.id, id);
  const all = GENRES.flatMap((g) => g.programs);
  for (const id of all) assert.ok(PROGRAMS.some((p) => p.id === id), id);
  assert.equal(new Set(all).size, all.length);
  assert.ok(GENRES.find((g) => g.id === 'melodic').programs.includes('uplifting'), 'trance blends into Melodic Techno');
  const d = new Drummer({ sounds, seed: 1 });
  assert.equal(d.pick('genre', 'house'), 'classic');
  assert.equal(d.rows().genre, 'house');
  assert.equal(d.pick('var', 3), 'techhouse');
  assert.equal(d.pick('genre', 'Melodic Techno'), 'afterlife');
  assert.equal(d.pick('genre', 'Drum & Bass'), null);
});

test('silent lanes are muted with a pattern kept, never set to nothing', () => {
  const d = new Drummer({ sounds, seed: 3 });
  d.base = 0;
  d.start('classic');
  const r = d.bar();
  // level 0: only kick 1 and hat 1 heard; the core's other lanes are muted but keep their pattern
  assert.equal(r.out['mute.snare.4'], true);
  assert.equal(r.out['hub.snare.4'], true);
  assert.equal(r.out['fills.snare.4'], r.knobs.snare.lanes[4].fills);
  const k = r.knobs;
  const grid = (p, l) => laneGrid({ steps: laneSteps(p, l, k[p].steps), fills: k[p].lanes[l].fills, shift: k[p].lanes[l].shift, clock: k[p].lanes[l].clock });
  assert.ok(grid('snare', 4).includes('x'), 'the muted clap still has hits to play when unmuted');
  assert.ok(grid('perc', 3).includes('x'), 'the muted conga too');
});

test('always evolving: every program changes within 8 bars, the floor and backbeat never move', () => {
  for (const prog of PROGRAMS) {
    const d = new Drummer({ sounds, seed: 11 });
    d.start(prog.id);
    const bars = [];
    for (let n = 0; n < 24; n++) bars.push(d.bar());
    // the knobs of bars 1-3 (no fill) against bars 9-11: something moved besides the level
    const evolved = bars.slice(8, 24).some((b) => /evolving/.test(b.note));
    assert.ok(evolved, `${prog.id}: nothing evolved in 24 bars`);
    for (const b of bars) valid(b.out, `${prog.id} bar ${b.b + 1}`);
  }
  // evolve never touches the anchors
  const prog = PROGRAMS.find((p) => p.id === 'classic');
  for (let b = 0; b < 32; b++) {
    const k = knobsOf(programBar(prog, { i: b, base: 4, seed: 2, force: { plain: true } }).bar, sounds);
    const before = JSON.stringify([k.kick, k.snare.lanes[4]]);
    evolve(k, { b, cycle: 0, seed: 2, every: 2, fixed: anchors(k) });
    assert.equal(JSON.stringify([k.kick, k.snare.lanes[4]]), before, `bar ${b + 1}: kick and clap untouched`);
  }
});

test('the room steers the drums: texture = Pitch, energy = level and Trigger, complexity = how often it changes', () => {
  const run = (crowd, n = 12) => {
    const d = new Drummer({ sounds, seed: 4 });
    d.start('techhouse');
    d.crowd = crowd;
    let r;
    for (let k = 0; k < n; k++) r = d.bar();
    return r;
  };
  const plain = run({});
  const gritty = run({ texture: 3 });
  const smooth = run({ texture: -3 });
  assert.ok(gritty.out['pitch.kick.1'] > plain.out['pitch.kick.1'] || plain.out['pitch.kick.1'] === 3, 'grittier = kick Pitch up');
  assert.ok(smooth.out['pitch.snare.4'] <= plain.out['pitch.snare.4'], 'smoother = snare Pitch down');
  const hot = run({ energy: 3 });
  const calm = run({ energy: -3 });
  assert.ok(hot.level > calm.level, 'more intense = more layers');
  assert.ok(hot.out['trig.perc'] > calm.out['trig.perc'], 'more intense = percussion plays more often');
  assert.equal(hot.out['trig.kick'], 100, 'the kick never gambles');
  const count = (crowd) => {
    const d = new Drummer({ sounds, seed: 4 });
    d.start('techhouse');
    d.crowd = crowd;
    const seen = new Set();
    for (let k = 0; k < 32; k++) {
      const m = d.bar().note.match(/evolving: ([^;]+)/);
      if (m) seen.add(m[1]);
    }
    return seen.size;
  };
  assert.ok(count({ complexity: 3 }) > count({ complexity: -3 }), 'busier = changes more often');
});

test('moves land where they fit: fills on the last bar of the phrase, breakdown and switch on the line', () => {
  const lands = { fill: (b) => b % 4 === 3, bigfill: (b) => b % 8 === 7, breakdown: (b) => b % 8 === 0, drop: (b) => b % 8 === 6, build: () => true };
  for (const [id, ok] of Object.entries(lands)) {
    const d = new Drummer({ sounds, seed: 6 });
    d.start('berlin');
    d.bar();
    d.bar(); // bar 2
    d.move(id);
    let r = d.bar();
    let n = 0;
    while (!new RegExp(ONE_SHOTS.find((m) => m.id === id).name.toUpperCase()).test(r.note) && n++ < 16) r = d.bar();
    assert.ok(n < 16, `${id} never played`);
    assert.ok(ok(r.b), `${id} landed on bar ${r.b + 1}`);
    valid(r.out, id);
  }
  // breakdown: kick muted for 8 bars, a crash after (then 4 bars at the top level)
  const d = new Drummer({ sounds, seed: 6 });
  d.start('classic');
  d.move('breakdown');
  let r = d.bar();
  assert.ok(/BREAKDOWN 1\/12/.test(r.note));
  for (let k = 0; k < 7; k++) {
    assert.equal(r.out['mute.kick.1'], true, `breakdown bar ${k + 1}: kick muted`);
    r = d.bar();
  }
  r = d.bar();
  assert.equal(r.out['mute.kick.1'], false, 'the kick is back');
  assert.ok(/crash/.test(r.note), 'with a crash');
});

test('green moves play the same every press, yellow ones differ', () => {
  const play = (id, seed) => {
    const d = new Drummer({ sounds, seed: 9 });
    d.start('amen');
    for (let k = 0; k < seed; k++) d.move('fill'); // presses before: a different press count
    d.waiting = null;
    d.move(id);
    let r = d.bar();
    for (let n = 0; n < 16 && !d.active && !/BIG FILL|FILL/.test(r.note); n++) r = d.bar();
    return JSON.stringify(r.events.filter((e) => e.at >= 24)); // the fill itself: live notes
  };
  assert.equal(play('fill', 0), play('fill', 3), 'Fill is the same every press');
  const big = new Set([0, 1, 2, 3, 4, 5].map((n) => play('bigfill', n)));
  assert.ok(big.size >= 2, `Big Fill differs from press to press (${big.size} kinds in 6)`);
});

test('every toggle and every one-shot over every program and Yours: still real knobs', () => {
  for (const prog of [...PROGRAMS.map((p) => p.id)]) {
    const d = new Drummer({ sounds, seed: 2 });
    d.start(prog);
    for (const t of TOGGLES) if (t.id !== 'clean') d.move(t.id);
    for (const m of ONE_SHOTS) {
      d.move(m.id);
      for (let n = 0; n < 12; n++) valid(d.bar().out, `${prog} with ${m.id} and every toggle`);
    }
  }
});

// Play a groove through the melody player: [{ info, events }] per bar.
function labMelody(id, bars, { level = 2, crowd = {}, seed = 5, before } = {}) {
  const perf = new Performer({ rng: seeded(seed) });
  const mel = new Melody({ rng: seeded(seed + 1) });
  perf.steer(`groove ${id}`);
  perf.drummer.base = level;
  perf.drummer.crowd = crowd;
  const out = [];
  for (let n = 0; n < bars; n++) {
    before?.(perf.drummer, n);
    const r = perf.bar();
    if (r.fresh) mel.newTheme();
    out.push({ info: r.info, events: mel.bar({ ...r.info, crowd }).events });
  }
  return out;
}
const on = (bars, ch) => bars.flatMap((b) => b.events.filter((e) => e.ch === ch));

test('the genre shapes the melody: techno is rhythmic, melodic techno has the tunes', () => {
  // techno: riffs and stabs on one chord, the bass on the home note
  for (const id of ['berlin', 'minimal', 'rolling', 'hardgroove', 'peak']) {
    const m = melodyOf(id);
    assert.equal(m.leadStyle, 'riff', `${id}: a riff lead`);
    assert.equal(m.cineStyle, 'stab', `${id}: stabbed chords`);
    assert.equal(m.chordBars, 0, `${id}: one chord`);
    const bars = labMelody(id, 32);
    const bass = on(bars, BASS_CH);
    assert.ok(bass.length > 0, `${id}: a bass`);
    for (const e of bass) assert.equal(((e.note - DEFAULT_KEY.root) % 12 + 12) % 12, e.deg % 7 === 0 ? 0 : 7, `${id}: the bass sits on the home note (or its fifth)`);
  }
  // dub techno: one chord, stabbed
  const dub = on(labMelody('dub', 16), CINE_CH);
  assert.ok(dub.length > 0 && dub.every((e) => e.len < 40), 'dub: short chord stabs');
  // melodic techno (with its trance variations): a lead, chords and a bass, all genre-wide
  for (const g of GENRES.filter((x) => x.id === 'melodic')) {
    for (const id of g.programs) {
      const bars = labMelody(id, 32);
      assert.ok(on(bars, LEAD_CH).length > 0, `${id}: a lead`);
      if (melodyOf(id).cine) assert.ok(on(bars, CINE_CH).length > 0, `${id}: chords`);
      assert.ok(on(bars, BASS_CH).length > 0, `${id}: a bass`);
    }
  }
  // house: chords but no lead (classic: stabs on the offbeats)
  const house = labMelody('classic', 16);
  assert.equal(on(house, LEAD_CH).length, 0);
  assert.ok(on(house, CINE_CH).every((e) => e.len < 40), 'classic house: short stabs');
});

test('arpeggios run in 16ths when busy, 8ths when not; LESS thins the melody', () => {
  const busy = labMelody('uplifting', 8, { level: 3 });
  for (const b of busy) assert.equal(b.events.filter((e) => e.ch === LEAD_CH).length, 16, 'uplifting at level 3: a 16th arpeggio');
  const calm = labMelody('afterlife', 8, { level: 2 });
  for (const b of calm) assert.equal(b.events.filter((e) => e.ch === LEAD_CH).length, 8, 'dark melodic at level 2: 8ths');
  // LESS thins the melody with the drums: a sparse lead leaves at level 0
  assert.ok(on(labMelody('afterlife', 8, { level: 0 }), LEAD_CH).length < on(labMelody('afterlife', 8, { level: 4 }), LEAD_CH).length);
  assert.equal(on(labMelody('hypnotic', 8, { level: 0 }), LEAD_CH).length, 0, 'hypnotic at level 0: no lead');
});

test('a Build climbs and leaves one silent bar before the crash; a Breakdown keeps the melody going', () => {
  const bars = labMelody('peakmelodic', 24, { before: (d, n) => n === 2 && d.move('build') });
  const buildBars = bars.filter((b) => b.info.rollBars !== undefined);
  assert.ok(buildBars.length >= 3);
  const last = buildBars[buildBars.length - 1];
  assert.equal(last.info.rollBars, 1);
  assert.equal(last.events.length, 0, 'the bar before the crash is silent');
  const after = bars[bars.indexOf(last) + 1];
  assert.ok(after.events.length > 0, 'the melody comes back on the crash');
  const down = labMelody('afterlife', 24, { before: (d, n) => n === 2 && d.move('breakdown') });
  const br = down.filter((b) => b.info.section === 'break');
  assert.equal(br.length, 8);
  assert.ok(on(br, LEAD_CH).length > 0 && on(br, BASS_CH).length > 0);
});

test('the room steers the melody: Lighter / Darker add to the genre tone', () => {
  const dark = labMelody('uplifting', 1, { crowd: { colour: -3 } })[0].info;
  const light = labMelody('uplifting', 1, { crowd: { colour: 3 } })[0].info;
  assert.ok(dark.tone < light.tone);
  assert.equal(light.tone, 2);
});

test('live notes: only when asked ("groove notes on") or for a fill; fills end in 32nds; a drop has a beat of silence', () => {
  // breaks: every lane muted in Chronology, the groove goes out as notes on channels 5-8
  const d = new Drummer({ sounds, seed: 4 });
  d.start('amen');
  let r = d.bar();
  assert.equal(r.events.length, 0, 'the Amen stays in Chronology (Euclid) unless asked');
  d.notes = true; // "groove notes on"
  r = d.bar();
  assert.ok(r.events.length > 8, 'the Amen has notes');
  assert.ok(r.events.every((e) => e.ch >= 5 && e.ch <= 8 && e.vel === 127 && e.at >= 0 && e.at < 96));
  for (const p of ['kick', 'snare', 'cymbals', 'perc']) for (let l = 1; l <= 4; l++) assert.equal(r.out[`mute.${p}.${l}`], true);
  assert.ok(r.events.some((e) => e.ch === 6 && e.at === 24), 'the backbeat on beat 2');
  // "groove notes off": back through Chronology
  d.notes = false;
  r = d.bar();
  assert.equal(r.events.length, 0);
  assert.equal(r.out['mute.kick.1'], false);

  // techno: Chronology plays, no notes, until a fill takes over half a bar
  const t = new Drummer({ sounds, seed: 4 });
  t.start('berlin');
  r = t.bar();
  assert.equal(r.events.length, 0);
  t.move('fill');
  while (!/FILL/.test(r.note)) r = t.bar();
  assert.equal(r.out['mute.kick.1'], false, 'Chronology plays the groove up to the fill');
  assert.equal(r.cut, 48, 'its lanes are cut where the fill starts');
  assert.ok(r.events.every((e) => e.at >= 48), 'the only notes are the fill');
  // Berlin's own fill (movestyle.js): the low kick rolls, not the snare
  const roll = r.events.filter((e) => e.ch === 5 && e.at >= 72).map((e) => e.at);
  assert.ok(roll.length >= 8 && roll.includes(93), 'the last beat is 32nds');
  r = t.bar();
  assert.ok(/crash/.test(r.note), 'the crash answers the fill');
  assert.equal(r.out['mute.kick.1'], false);

  // drop: bar 1 no kick, bar 2 the roll alone with a silent last beat, then the top level and the impact kick
  t.move('drop');
  while (!/DROP 1\/10/.test(r.note)) r = t.bar();
  assert.equal(r.out['mute.kick.1'], true);
  r = t.bar();
  for (const p of ['kick', 'snare', 'cymbals', 'perc']) for (let l = 1; l <= 4; l++) assert.equal(r.out[`mute.${p}.${l}`], true, `${p} ${l} rests in the bar before the drop`);
  assert.ok(r.events.length > 12 && r.events.every((e) => e.at < 72), 'the last beat is silent');
  r = t.bar();
  assert.equal(r.level, 4);
  assert.ok(/crash/.test(r.note));
  assert.ok(r.events.some((e) => e.ch === 5 && e.note === 31 && e.at === 0), 'the full-second 808');
});

test('the move row follows Live\'s launch quantization: the fill ends on the launch point, the drop hits it', () => {
  const run = (quant, id, pressAt) => {
    const d = new Drummer({ sounds, seed: 3 });
    d.start('berlin');
    const seen = [];
    for (let bar = 1; bar <= 24; bar++) {
      Object.assign(d, { quant, toLine: (quant - ((bar - 1) % quant)) % quant }); // as the conductor does
      if (bar === pressAt) d.move(id);
      seen.push({ bar, note: d.bar().note });
    }
    return seen;
  };
  const first = (seen, re) => seen.find((x) => re.test(x.note))?.bar;
  // 1 bar: pressed during bar 2 (planned at bar 3), everything starts on bar 3
  assert.equal(first(run(1, 'fill', 3), /FILL/), 3);
  assert.equal(first(run(1, 'drop', 3), /DROP 1\/10/), 3);
  assert.equal(first(run(1, 'breakdown', 3), /BREAKDOWN 1\/12/), 3);
  // 4 bars (launch points at bars 1, 5, 9, ...): the fill is bar 8 and its crash bar 9
  const fill = run(4, 'fill', 6);
  assert.equal(first(fill, /FILL/), 8);
  assert.ok(/crash/.test(fill[8].note));
  // the drop's impact lands on bar 9: the roll is bars 7 and 8
  assert.equal(first(run(4, 'drop', 6), /DROP 3\/10/), 9);
  // a breakdown starts on the launch point
  assert.equal(first(run(4, 'breakdown', 6), /BREAKDOWN 1\/12/), 9);
  // a build starts at once and crashes on a launch point at least 4 bars on (bar 13)
  const build = run(4, 'build', 6);
  assert.equal(first(build, /BUILD 1\//), 6);
  assert.equal(build.findIndex((x, n) => n >= 6 && /crash/.test(x.note)) + 1, 13);
});

test('a fill cuts the lanes on the pulse and the bar line brings them back (conductor)', () => {
  const sent = [];
  const c = new Conductor({ send: (m) => sent.push(m), rng: seeded(3) });
  c.start();
  c.barLine(1);
  c.steer('groove berlin');
  c.barLine(2);
  c.steer('groove fill');
  let bar = 2;
  while (!/FILL/.test(c.now.note)) c.barLine(++bar);
  const line = (bar - 1) * 96;
  const cuts = c.timed.filter((e) => e.tick === line + 48 - 2);
  assert.ok(cuts.length >= 2 && cuts.every((e) => e.msg.type === 'drumMute' && e.msg.mute === true), 'every playing lane goes silent 2 pulses before the fill');
  assert.ok(cuts.some((e) => e.msg.key === 'mute.kick.1'));
  // the pulses go by: nothing before its time, the cut on its pulse
  c.playNotes(line); // the bar line's own mutes are out
  sent.length = 0;
  c.playNotes(line + 45);
  assert.equal(sent.filter((m) => m.type === 'drumMute').length, 0);
  c.playNotes(line + 46);
  assert.equal(sent.filter((m) => m.type === 'drumMute').length, cuts.length);
  // the next bar line: the floor is back 2 pulses before the downbeat
  c.barLine(++bar);
  const back = c.timed.filter((e) => e.tick === line + 96 - 2 && e.msg.mute === false).map((e) => e.msg.key);
  assert.ok(back.includes('mute.kick.1'), 'the floor comes back for the downbeat');
});

test('a build plays its roll as notes on the pulse; Chronology rests on that lane only', () => {
  const d = new Drummer({ sounds, seed: 4 });
  d.start('berlin');
  let r = d.bar();
  d.move('build');
  while (!/BUILD/.test(r.note)) r = d.bar();
  const m = r.note.match(/roll on (\w+) (\d)/);
  assert.ok(m, 'the build names its roll lane');
  assert.equal(r.out[`mute.${m[1]}.${m[2]}`], true, 'Chronology rests on the roll lane');
  assert.equal(r.out['mute.kick.1'], false, 'the groove stays in Chronology');
  assert.ok(r.events.length >= 1 && r.events.every((e) => e.part === m[1] && e.lane === Number(m[2])), 'the only notes are the roll');
});

test('drummer: the room\'s complexity is the swing: busier swings the hats, percussion and snare harder, simpler goes straight', async () => {
  const { crowdKnobs, SWING_MAX } = await import('../conductor/drummer.js');
  const knobs = () => {
    const k = knobsOf(programBar(PROGRAMS.find((p) => p.swing?.cymbals) ?? PROGRAMS[0], { i: 0, base: 2, seed: 1 }).bar, {});
    return k;
  };
  const base = knobs();
  const busy = knobs();
  const notes = crowdKnobs(busy, { complexity: 3 });
  for (const p of ['cymbals', 'perc', 'snare']) assert.ok(busy[p].swing > base[p].swing && busy[p].swing <= SWING_MAX, `${p} swings harder`);
  assert.equal(busy.kick.swing, base.kick.swing, 'the kick floor never swings');
  assert.ok(notes.some((n) => /busier \(swing/.test(n)));
  const straight = knobs();
  crowdKnobs(straight, { complexity: -3 });
  for (const p of ['cymbals', 'perc', 'snare']) assert.equal(straight[p].swing, 0, `${p} goes straight`);
  const less = knobs();
  crowdKnobs(less, { complexity: -1 });
  assert.ok(less.cymbals.swing <= base.cymbals.swing);
  const calm = knobs();
  assert.deepEqual(crowdKnobs(calm, { complexity: 0 }), [], 'the middle changes nothing');
  assert.deepEqual(calm.cymbals.swing, base.cymbals.swing);
});

test('moves are made for the genre and the variation: 24 variations, their own fills', async () => {
  const { moveStyle } = await import('../conductor/movestyle.js');
  const { GENRES } = await import('../conductor/programs.js');
  const { fillNotes } = await import('../conductor/drumnotes.js');
  const fills = new Set();
  for (const g of GENRES) for (const id of g.programs) {
    const s = moveStyle(id);
    const f = fillNotes(s.fill.size, s.fill.shape);
    assert.equal(f.name, s.fill.shape, `${id}: its fill shape exists`);
    assert.ok(f.notes.length >= 6, `${id}: the fill is heard (${f.notes.length} notes)`);
    for (const name of s.big.shapes) assert.ok(fillNotes(s.big.size, name).notes.length >= 6 && fillNotes(s.big.size, name).name === name, `${id}: big fill ${name}`);
    fills.add(`${g.id}:${s.fill.shape}:${s.fill.size}`);
  }
  assert.ok(fills.size >= 12, `the fills differ across the variations (${fills.size} kinds)`);
  // the four genres do not share a fill
  assert.equal(new Set(['berlin', 'afterlife', 'classic', 'nuskool'].map((id) => moveStyle(id).fill.shape)).size, 4);
  // a melodic rise never plays 32nds; a techno breakdown keeps the hats alone
  assert.equal(moveStyle('afterlife').rise.fast, false);
  assert.deepEqual(moveStyle('berlin').keep, ['cymbals']);
});
