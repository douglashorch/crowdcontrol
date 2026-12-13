// The drummer: one button starts a genre's groove, and the groove keeps
// going on its own, bar after bar, without ever losing its floor.
//
// A program (programs.js) is a genre's drum language: its tempo, its kit
// sounds, one or more core loops (1-4 bars of grids per lane), which lanes
// you hear at each level 0-4, its Trigger chances, its fills, and its moves
// (variations that last a few bars). The drummer plays it in 32-bar cycles:
//
//   bars 1-8    the core at the base level
//   bars 9-16   one layer more, a move may come in
//   bars 17-24  a move, sometimes a second core loop
//   bars 25-32  the peak (two layers more), a second move
//   every 4th bar a small fill, every 8th a big one, the 32nd a turn
//   (kick out, a roll or an edit) and the crash on the next downbeat
//
// Every cycle picks its core and moves from a seeded random generator, so
// cycle 3 is not cycle 1, but the anchors (the kick floor, the backbeat)
// never move and never gamble. The player's buttons steer it: MORE and LESS
// move the base level, the move row (moves.js) plays one-shots where they
// fit the phrase (Fill, Big Fill, Build, Breakdown, Drop, Switch) and lays
// toggles and spices (spices.js) over the groove, HOLD freezes the bar that
// plays (so it can be saved in Selfie).
//
// Nothing stands still (his rule, 2026-12-03): on top of the cycle, every
// groove makes one small change every 4 bars (2 when the room wants it
// busier, 8 when simpler) on the hats, percussion and ghost lanes: a
// rotation, a hit more or less, a sound, a Trigger chance. The changes add
// up through the cycle; the kick floor and the backbeat never move.
//
// The room (the Crowd Control app's five moods, conductor.crowdSteps):
//   energy      the level (layers) and the hats' and percussion's Trigger %
//   complexity  how often the groove changes (every 8, 4 or 2 bars)
//   texture     Pitch of kick, snare and percussion: smoother = cleaner
//               sounds (Pitch down), grittier = boom and crunch (Pitch up)
//   colour      the hat sound (darker = closed, lighter = open) and the
//               ride: out when darker, in when lighter
//   space       left to the effect macros the bridge already moves
//
// "Yours" starts from what the Chronology devices hold right now (a Selfie
// preset he recalled): the same cycles, but the moves are turns of the knobs
// themselves (a lane's Shift, Fills, a /3 Clock, Trigger), and every cycle
// starts from his preset again.
//
// Everything stays in Chronology's Euclid mode: grids are compiled to Steps,
// Clock, Fills and Shift (shared/chronology.js). Silent lanes are MUTED and
// keep a pattern (the last one they played, or the core's), with the Hub
// open, so he can unmute a lane on the Beatstep and shape it by hand.
import { DRUM_PARTS } from '../shared/live.js';
import { compileDrum, laneGrid, laneSteps } from '../shared/chronology.js';
import { PROGRAMS, GENRES, genreOf, melodyOf, melodyWords } from './programs.js';
import { SPICES } from './spices.js';
import { ONE_SHOTS, TOGGLES, lengthOf, playLane } from './moves.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const CYCLE = 32;

// A small seeded generator (mulberry32), one per cycle, so a cycle can be
// played again exactly.
export function rngFor(...seeds) {
  let a = seeds.reduce((h, s) => (Math.imul(h ^ s, 0x9e3779b1) + 0x7f4a7c15) >>> 0, 0x2545f491);
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// --- what a program asks for, bar by bar ----------------------------------

// The plan of one cycle: which core loop, which moves in which 8-bar block.
export function cyclePlan(prog, cycle, seed) {
  const rng = rngFor(seed, cycle, 7);
  const cores = prog.cores.length;
  // cycles go A A B A (or A B with two cores, A with one): home comes back
  const coreAt = (c) => (cores === 1 ? 0 : [0, 0, 1 % cores, 0, 0, Math.min(2, cores - 1), 1 % cores, 0][c % 8]);
  const moves = prog.moves ?? [];
  const blockMoves = [[], [], [], []];
  if (moves.length) {
    const a = pick(moves, rng);
    let b = pick(moves, rng);
    if (moves.length > 1) for (let n = 0; n < 4 && b.id === a.id; n++) b = pick(moves, rng);
    if (rng() < 0.6) blockMoves[1] = [a];
    blockMoves[2] = [a];
    blockMoves[3] = a.id === b.id ? [a] : [a, b];
  }
  // the second half of the cycle may switch to the other core (B section)
  const core = coreAt(cycle);
  const coreLate = cores > 1 && rng() < 0.35 ? (core + 1) % cores : core;
  return { core, coreLate, blockMoves, turn: pick(prog.turns ?? ['kickdrop'], rng) };
}

// Level 0-4 for bar b of a cycle, from the base level.
export function levelAt(base, b) {
  return clamp(base + [0, 1, 1, 2][Math.floor(b / 8)], 0, 4);
}

// One bar of a grid program: the lanes per drum (grids), who is heard, and
// the Trigger, Swing, Main Clock and Reset per drum.
export function programBar(prog, { i, base, seed, cycleStart = 0, force = null, lift = 0, colour = 0 }) {
  const rel = i - cycleStart;
  const cycle = Math.floor(rel / CYCLE);
  const b = ((rel % CYCLE) + CYCLE) % CYCLE;
  const plan = cyclePlan(prog, cycle, seed);
  const level = force?.level ?? clamp(levelAt(base, b) + lift, force?.minLevel ?? 0, 4);
  const coreIdx = b >= 16 ? plan.coreLate : plan.core;
  const core = prog.cores[coreIdx];
  const loopBar = core[b % core.length];
  const notes = [];

  const bar = { lanes: {}, hear: new Set(prog.layers[level]), trig: {}, swing: {}, main: {}, reset: {}, sounds: { ...(prog.sounds ?? {}) }, fill: new Set() };
  for (const p of DRUM_PARTS) {
    bar.lanes[p] = { ...(loopBar[p] ?? {}) };
    bar.trig[p] = prog.chance?.[p]?.[level] ?? 100;
    bar.swing[p] = prog.swing?.[p] ?? 0;
    bar.main[p] = prog.main?.[p] ?? '1/16';
    bar.reset[p] = prog.reset?.[p] ?? 'bar';
  }
  // the lanes a bar of the loop adds or drops on its own (a 2-bar kick)
  for (const l of loopBar.add ?? []) bar.hear.add(l);
  for (const l of loopBar.drop ?? []) bar.hear.delete(l);

  const apply = (m, why, isFill = false) => {
    if (!m) return;
    for (const [p, lanes] of Object.entries(m.grids ?? {})) {
      Object.assign(bar.lanes[p], lanes);
      if (isFill) for (const l of Object.keys(lanes)) bar.fill.add(`${p}.${l}`);
    }
    for (const l of m.add ?? []) bar.hear.add(l);
    for (const l of m.drop ?? []) bar.hear.delete(l);
    for (const [p, v] of Object.entries(m.trig ?? {})) bar.trig[p] = v;
    for (const [p, v] of Object.entries(m.swing ?? {})) bar.swing[p] = v;
    for (const [p, v] of Object.entries(m.main ?? {})) bar.main[p] = v;
    for (const [p, v] of Object.entries(m.reset ?? {})) bar.reset[p] = v;
    Object.assign(bar.sounds, m.sounds ?? {});
    notes.push(why ?? m.id);
  };

  const block = Math.floor(b / 8);
  if (!force?.plain) for (const m of plan.blockMoves[block]) apply(m);

  // fills: the 4th bar of a 4 (small), the 8th of an 8 (big), the 32nd (turn)
  const want = force?.fill ?? (force?.plain ? null : b === CYCLE - 1 ? 'turn' : b % 8 === 7 ? 'big' : b % 4 === 3 ? 'small' : null);
  if (want === 'turn') apply(prog.fills?.[plan.turn] ?? prog.fills?.kickdrop ?? prog.fills?.big, `turn: ${plan.turn}`, true);
  else if (want && prog.fills?.[want]) apply(prog.fills[want], `${want} fill`, true);
  // the room's colour: the ride (long hats) comes in when lighter, goes when darker
  if (colour >= 2 && bar.lanes.cymbals[3]) bar.hear.add('cymbals.3');
  if (colour <= -2) bar.hear.delete('cymbals.3');
  // the crash on the first bar of each 8 from level 2 (and after a turn)
  if (!force?.plain && b % 8 === 0 && level >= 2 && prog.crash !== false) {
    bar.hear.add('cymbals.4');
    bar.lanes.cymbals[4] = bar.lanes.cymbals[4] ?? 'x...............';
    bar.trig.cymbals = 100;
  }
  return { bar, b, cycle, level, core: coreIdx, notes };
}

// --- turning a bar into knob values ----------------------------------------

// grids -> a knob state per drum: { steps, main, reset, swing, trig, lanes: { l: { clock, fills, shift, pitch, on } } }
export function knobsOf(bar, sounds) {
  const k = {};
  for (const p of DRUM_PARTS) {
    const grids = bar.lanes[p];
    const heard = Object.fromEntries(Object.entries(grids).filter(([l]) => bar.hear.has(`${p}.${l}`)));
    const c = Object.keys(heard).length ? compileDrum(p, heard) : { steps: 8, lanes: {}, misses: 0 };
    if (c.misses) throw new Error(`${p} cannot play ${JSON.stringify(heard)} exactly (${c.misses} hits off)`);
    k[p] = { steps: c.steps, main: bar.main[p], reset: bar.reset[p], swing: bar.swing[p], trig: bar.trig[p], lanes: {} };
    for (let l = 1; l <= 4; l++) {
      const g = c.lanes[l];
      const pitch = bar.sounds[`${p}.${l}`] ?? sounds?.[p]?.[l - 1] ?? 0;
      k[p].lanes[l] = g ? { clock: g.clock, fills: g.fills, shift: g.shift, pitch, on: true } : { clock: 1, fills: 1, shift: 0, pitch, on: false };
    }
  }
  return k;
}

// knob state -> the performer's keys ({ 'fills.kick.1': 3, ... })
export function outOf(knobs) {
  const out = {};
  for (const p of DRUM_PARTS) {
    const d = knobs[p];
    Object.assign(out, { [`steps.${p}`]: d.steps, [`main.${p}`]: d.main, [`reset.${p}`]: d.reset, [`swing.${p}`]: d.swing, [`trig.${p}`]: d.trig });
    for (let l = 1; l <= 4; l++) {
      const L = d.lanes[l];
      Object.assign(out, {
        [`clock.${p}.${l}`]: L.clock,
        [`fills.${p}.${l}`]: L.fills,
        [`shift.${p}.${l}`]: L.shift,
        [`pitch.${p}.${l}`]: L.pitch,
        [`mute.${p}.${l}`]: !L.on,
        [`hub.${p}.${l}`]: true, // silent lanes are muted, never closed: he can unmute them on the Beatstep
      });
    }
  }
  return out;
}

// What a lane plays in one bar (every die landing), for notes and tests.
export function laneHits(knobs, p, l) {
  const d = knobs[p];
  const L = d.lanes[l];
  if (!L.on) return null;
  if (d.main !== '1/16' || d.reset !== 'bar') return null; // not a 16-step bar grid
  return laneGrid({ steps: laneSteps(p, l, d.steps), fills: L.fills, shift: L.shift, clock: L.clock });
}

// --- "Yours": evolving what the Chronology devices hold --------------------

// His knob state, read from Live (raw values already turned musical by
// fromRaw): { 'fills.kick.1': 3, ... } -> a knob state.
export function knobsFromLive(v) {
  const k = {};
  for (const p of DRUM_PARTS) {
    k[p] = { steps: v[`steps.${p}`] ?? 8, main: v[`main.${p}`] ?? '1/16', reset: v[`reset.${p}`] ?? 'bar', swing: v[`swing.${p}`] ?? 0, trig: v[`trig.${p}`] ?? 100, lanes: {} };
    for (let l = 1; l <= 4; l++) {
      const muted = !!v[`mute.${p}.${l}`];
      const closed = v[`hub.${p}.${l}`] === false;
      k[p].lanes[l] = { clock: v[`clock.${p}.${l}`] ?? 1, fills: v[`fills.${p}.${l}`] ?? 1, shift: v[`shift.${p}.${l}`] ?? 0, pitch: v[`pitch.${p}.${l}`] ?? 0, on: !muted && !closed };
    }
  }
  return k;
}

const copy = (k) => JSON.parse(JSON.stringify(k));

// Lanes that hold the floor: they never move. A kick lane that plays every
// beat (or the kick lane with the most beats), a snare lane on 2 and 4.
export function anchors(k) {
  const out = new Set();
  const g = (p, l) => {
    const d = k[p];
    const L = d.lanes[l];
    if (!L.on) return '';
    return laneGrid({ steps: laneSteps(p, l, d.steps), fills: L.fills, shift: L.shift, clock: L.clock });
  };
  let bestKick = null;
  let bestBeats = 0;
  for (let l = 1; l <= 4; l++) {
    const s = g('kick', l);
    const beats = [0, 4, 8, 12].filter((t) => s[t] === 'x').length;
    if (beats > bestBeats) [bestKick, bestBeats] = [l, beats];
  }
  if (bestKick) out.add(`kick.${bestKick}`);
  for (let l = 1; l <= 4; l++) {
    const s = g('snare', l);
    if (s[4] === 'x' && s[12] === 'x') out.add(`snare.${l}`);
  }
  return out;
}

// The knob moves "Yours" can make, each on one lane that is not an anchor.
const YOUR_MOVES = ['rotate', 'rotate', 'thicken', 'thin', 'three', 'breathe', 'layer'];

function yourMove(k, rng, fixed) {
  const lanes = [];
  for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) if (!fixed.has(`${p}.${l}`)) lanes.push([p, l]);
  const move = pick(YOUR_MOVES, rng);
  const on = lanes.filter(([p, l]) => k[p].lanes[l].on && p !== 'kick');
  const off = lanes.filter(([p, l]) => !k[p].lanes[l].on && p !== 'kick');
  if (move === 'layer' && off.length) {
    const [p, l] = pick(off, rng);
    k[p].lanes[l].on = true;
    return `${p} ${l} comes in`;
  }
  if (move === 'breathe') {
    const p = pick(['cymbals', 'perc'], rng);
    const was = k[p].trig;
    k[p].trig = was >= 90 ? was - 20 : Math.min(100, was + 20);
    return `${p} chance ${was} -> ${k[p].trig} %`;
  }
  if (!on.length) return null;
  const [p, l] = pick(on, rng);
  const L = k[p].lanes[l];
  if (move === 'rotate') {
    const by = 1 + Math.floor(rng() * 3);
    L.shift = (L.shift + by) % 8;
    return `${p} ${l} Shift +${by}`;
  }
  if (move === 'thicken' && L.fills < 8) {
    L.fills += 1;
    return `${p} ${l} Fills ${L.fills}`;
  }
  if (move === 'thin' && L.fills > 1) {
    L.fills -= 1;
    return `${p} ${l} Fills ${L.fills}`;
  }
  if (move === 'three') {
    L.clock = L.clock === 3 ? 1 : 3;
    return `${p} ${l} Clock /${L.clock}`;
  }
  return null;
}

// One bar of "Yours".
export function yoursBar(home, { i, base, seed, cycleStart = 0, force = null }) {
  const rel = i - cycleStart;
  const cycle = Math.floor(rel / CYCLE);
  const b = ((rel % CYCLE) + CYCLE) % CYCLE;
  const fixed = anchors(home);
  const k = copy(home);
  const notes = [];
  if (!force?.plain) {
    // the moves of this cycle, made one per 8-bar block and kept to its end
    const rng = rngFor(seed, cycle, 11);
    const moves = [];
    for (let block = 1; block <= Math.floor(b / 8); block++) {
      const m = yourMove(k, rng, fixed);
      if (m) moves.push(m);
    }
    if (moves.length) notes.push(moves.join(', '));
  }
  // base level: below 2 the hats and percussion thin out, above it they lock in
  const lift = (force?.level ?? clamp(base + [0, 0, 1, 1][Math.floor(b / 8)], 0, 4)) - 2;
  for (const p of ['cymbals', 'perc']) k[p].trig = clamp(k[p].trig + lift * 10, 20, 100);
  // fills: the drum with the most going on in the snare gets busier for a bar
  const want = force?.fill ?? (force?.plain ? null : b === CYCLE - 1 ? 'turn' : b % 8 === 7 ? 'big' : null);
  if (want === 'turn' || force?.fill === 'kickdrop') {
    for (let l = 1; l <= 4; l++) k.kick.lanes[l].on = false;
    notes.push('kick out');
  } else if (want === 'big') {
    const s = k.snare;
    const l = [2, 3, 1, 4].find((n) => !fixed.has(`snare.${n}`)) ?? 2;
    Object.assign(s.lanes[l], { on: true, fills: Math.max(s.lanes[l].fills, 5), clock: 1 });
    s.trig = 100;
    notes.push(`fill on snare ${l}`);
  }
  if (b % 8 === 0 && rel > 0 && !force?.plain) {
    Object.assign(k.cymbals.lanes[4], { on: true, fills: 1, clock: 16, shift: 0 });
    notes.push('crash');
  }
  return { knobs: k, b, cycle, notes };
}

// --- always evolving ---------------------------------------------------------

// The lanes the evolution may turn: hats, percussion, ghost snares. Never the
// kick, the backbeat, the first hat lane's rhythm or the crash.
const EVOLVE_LANES = [['cymbals', 2], ['cymbals', 3], ['perc', 1], ['perc', 2], ['perc', 3], ['perc', 4], ['snare', 2], ['snare', 3]];
const EVOLVE_OPS = ['rotate', 'rotate', 'thicken', 'thin', 'breathe', 'sound', 'three'];

// A room step (-3..3) as a knob step: one or two steps of the button move it
// one, three steps move it two.
const STEP = [-2, -1, -1, 0, 1, 1, 2];
export const crowdStep = (n) => STEP[clamp(Math.round(n ?? 0), -3, 3) + 3];
// Bars between the evolution's changes, by the room's complexity.
export const evolveEvery = (complexity) => [8, 8, 4, 4, 4, 2, 2][clamp(Math.round(complexity ?? 0), -3, 3) + 3];

// One change every `every` bars, adding up from the cycle's first bar.
// Each step draws the same random numbers whatever the bar holds, so the
// changes stay put from one bar to the next. Returns the newest change.
export function evolve(k, { b, cycle, seed, every, fixed }) {
  const rng = rngFor(seed, cycle, 13);
  let newest = null;
  for (let s = 1; s <= Math.floor(b / every); s++) {
    const op = EVOLVE_OPS[Math.floor(rng() * EVOLVE_OPS.length)];
    const sound = [...EVOLVE_LANES, ['cymbals', 1]];
    const pool = op === 'sound' ? sound : EVOLVE_LANES;
    const [p, l] = pool[Math.floor(rng() * pool.length)];
    const r = rng();
    const up = rng() < 0.5;
    if (op === 'breathe') {
      const q = r < 0.5 ? 'cymbals' : 'perc';
      const was = k[q].trig;
      k[q].trig = clamp(was + (up ? 8 : -8), 30, 100);
      if (k[q].trig !== was) newest = `${q} chance ${was} -> ${k[q].trig} %`;
      continue;
    }
    const L = k[p].lanes[l];
    if (!L.on || fixed.has(`${p}.${l}`) || k[p].main !== '1/16') continue;
    const n = laneSteps(p, l, k[p].steps);
    if (op === 'rotate') {
      const by = 1 + Math.floor(r * 3);
      L.shift = (L.shift + by) % 8;
      newest = `${p} ${l} Shift +${by}`;
    } else if (op === 'thicken' && L.fills < n) newest = `${p} ${l} Fills ${(L.fills += 1)}`;
    else if (op === 'thin' && L.fills > 1) newest = `${p} ${l} Fills ${(L.fills -= 1)}`;
    else if (op === 'sound') {
      const was = L.pitch;
      L.pitch = clamp(was + (up ? 1 : -1), 0, 3);
      if (L.pitch !== was) newest = `${p} ${l} sound ${L.pitch}`;
    } else if (op === 'three' && p === 'perc' && (L.clock === 1 || L.clock === 3)) {
      L.clock = L.clock === 3 ? 1 : 3;
      newest = `${p} ${l} Clock /${L.clock}`;
    }
  }
  return newest;
}

// The room on the knobs: texture = Pitch of kick, snare and percussion,
// colour = the hat sound, energy = the hats' and percussion's Trigger %.
export function crowdKnobs(k, crowd) {
  const notes = [];
  const tex = crowdStep(crowd.texture);
  if (tex) {
    for (const p of ['kick', 'snare', 'perc']) for (let l = 1; l <= 4; l++) k[p].lanes[l].pitch = clamp(k[p].lanes[l].pitch + tex, 0, 3);
    notes.push(tex > 0 ? `room: grittier (sounds +${tex})` : `room: smoother (sounds ${tex})`);
  }
  const col = crowdStep(crowd.colour);
  if (col) {
    k.cymbals.lanes[1].pitch = clamp(k.cymbals.lanes[1].pitch + col, 0, 3);
    notes.push(col > 0 ? 'room: lighter hats' : 'room: darker hats');
  }
  const e = clamp(Math.round(crowd.energy ?? 0), -3, 3);
  if (e) {
    for (const p of ['cymbals', 'perc']) if (!(p === 'cymbals' && k.cymbals.lanes[4].on)) k[p].trig = clamp(k[p].trig + 6 * e, 20, 100);
    notes.push(e > 0 ? `room: more intense (chance +${6 * e} %)` : `room: calmer (chance ${6 * e} %)`);
  }
  return notes;
}

// --- one-shots on the knobs --------------------------------------------------

const atStep = (s) => {
  const g = Array(16).fill('.');
  g[s] = 'x';
  return g.join('');
};

// A roll that speeds up to the end of the build: /4, /2, then 16ths, more
// hits each bar. The lane and its rotation are new every press.
function buildBar(k, act, fixed) {
  const rng = rngFor(act.seed, 3);
  const options = [['snare', 1], ['snare', 3], ['perc', 4], ['snare', 2]].filter(([p, l]) => !fixed.has(`${p}.${l}`));
  const [p, l] = options[Math.floor(rng() * options.length)];
  const shift = Math.floor(rng() * 8);
  const t = (act.k + 1) / act.len;
  const clock = t <= 0.34 ? 4 : t <= 0.67 ? 2 : 1;
  const n = laneSteps(p, l, k[p].steps);
  Object.assign(k[p].lanes[l], { on: true, clock, fills: clamp(Math.ceil(n * (0.4 + 0.6 * t)), 1, n), shift });
  k[p].trig = Math.max(k[p].trig, 90);
  for (const q of ['cymbals', 'perc']) if (q !== p) k[q].trig = clamp(k[q].trig + Math.round(20 * t), 20, 100);
  return `roll on ${p} ${l} (/${clock})`;
}

// A new big fill every press: a roll on a free snare lane, maybe an open
// hat and a ghost kick.
function bigFill(k, seed, fixed) {
  const rng = rngFor(seed, 5);
  const free = [1, 2, 3].filter((l) => !fixed.has(`snare.${l}`));
  const l = free[Math.floor(rng() * free.length)] ?? 2;
  const n = laneSteps('snare', l, k.snare.steps);
  const clock = [1, 1, 2][Math.floor(rng() * 3)];
  Object.assign(k.snare.lanes[l], { on: true, clock, fills: clamp(3 + Math.floor(rng() * 6), 1, n), shift: Math.floor(rng() * 8) });
  k.snare.trig = 100;
  const notes = [`roll on snare ${l}`];
  if (rng() < 0.6) {
    k.cymbals.lanes[1].pitch = 3;
    notes.push('open hat');
  }
  if (rng() < 0.5) {
    const kl = [2, 3].find((x) => !fixed.has(`kick.${x}`));
    const s = [14, 10, 7, 11][Math.floor(rng() * 4)];
    if (kl && playLane(k, 'kick', kl, atStep(s))) notes.push(`ghost kick on ${s + 1}`);
  }
  return notes.join(', ');
}

function crashKnobs(k) {
  Object.assign(k.cymbals.lanes[4], { on: true, fills: 1, clock: 16, shift: 0 });
  k.cymbals.trig = 100;
}

// What every lane of a program plays at its fullest (the first core bar):
// the pattern a muted lane keeps until it has played something else.
function coreMemory(prog) {
  const mem = {};
  const bar = prog.cores[0][0];
  for (const p of DRUM_PARTS) {
    if (!bar[p] || !Object.keys(bar[p]).length) continue;
    const c = compileDrum(p, bar[p]);
    for (const [l, g] of Object.entries(c.lanes)) if (g) mem[`${p}.${l}`] = { clock: g.clock, fills: g.fills, shift: g.shift };
  }
  return mem;
}

// --- the drummer -----------------------------------------------------------

export class Drummer {
  constructor({ sounds = null, seed = 1 } = {}) {
    this.sounds = sounds; // his sound per lane (0-3), the default for every program
    this.seed = seed;
    this.prog = null; // a program id, or 'yours'
    this.home = null; // "Yours": his knob state
    this.i = 0; // bars played in this program
    this.cycleStart = 0;
    this.base = 2; // level 0-4
    this.genre = GENRES[0].id; // the genre row's choice: the variation row shows its programs
    this.crowd = null; // the room's steps (the conductor's crowdSteps), -3..3 per mood
    this.spices = new Set();
    this.toggles = new Set(); // moves.js TOGGLES that are on
    this.waiting = null; // a one-shot waiting for its place: { id, seed }
    this.active = null; // the one-shot that plays: { id, name, start, len, seed }
    this.crashNext = false;
    this.presses = 0;
    this.memory = {}; // 'p.l' -> { clock, fills, shift }: what a muted lane plays when unmuted
    this.hold = null; // the bar to repeat while HOLD is on
    this.last = null; // the last bar played: { out, note, b }
  }

  get program() {
    return this.prog === 'yours' ? null : PROGRAMS.find((p) => p.id === this.prog) ?? null;
  }

  start(id, { home } = {}) {
    if (id === 'yours') {
      if (!home) throw new Error('"yours" needs the knob state read from Live');
      this.home = home;
    } else if (!PROGRAMS.some((p) => p.id === id)) return false;
    this.prog = id;
    this.i = 0;
    this.cycleStart = 0;
    this.seed = (this.seed * 1103515245 + 12345) >>> 0;
    this.hold = null;
    this.waiting = null;
    this.active = null;
    this.crashNext = false;
    this.memory = id === 'yours' ? {} : coreMemory(this.program);
    const g = genreOf(id);
    if (g) this.genre = g.id;
    this.fresh = true; // send every knob on the next bar: Live may hold a Selfie preset now
    return true;
  }

  stop() {
    this.prog = null;
    this.hold = null;
    this.waiting = null;
    this.active = null;
  }

  // Bar 0-31 of the cycle for the drummer's bar i.
  bOf(i) {
    return (((i - this.cycleStart) % CYCLE) + CYCLE) % CYCLE;
  }

  // The program a pad asks for: a genre (its first variation) or variation
  // n (1-6) of the genre on the genre row. A genre press also turns the
  // variation row over to that genre at once.
  pick(kind, arg) {
    if (kind === 'genre') {
      const a = String(arg).toLowerCase();
      const g = GENRES.find((x) => x.id === a || x.name.toLowerCase() === a);
      if (!g) return null;
      this.genre = g.id;
      return g.programs[0];
    }
    const g = GENRES.find((x) => x.id === this.genre) ?? GENRES[0];
    return g.programs[Number(arg) - 1] ?? null;
  }

  // the buttons
  more() { this.base = clamp(this.base + 1, 0, 4); }
  less() { this.base = clamp(this.base - 1, 0, 4); }
  fill() { return this.move('fill'); }
  drop() { return this.move('drop'); }
  switchUp() { return this.move('switch'); }
  toggleHold() { this.hold = this.hold ? null : this.last; }
  toggleSpice(id) {
    if (!SPICES.some((s) => s.id === id)) return false;
    if (this.spices.has(id)) this.spices.delete(id);
    else this.spices.add(id);
    return true;
  }

  // A move-row button: a one-shot waits for its place (a newer press
  // replaces one still waiting), a toggle or spice goes on or off.
  move(id) {
    if (ONE_SHOTS.some((m) => m.id === id)) {
      this.presses += 1;
      this.waiting = { id, seed: (Math.imul(this.seed ^ 0x5bd1e995, this.presses) + this.presses) >>> 0 };
      return true;
    }
    const t = TOGGLES.find((m) => m.id === id);
    if (t) {
      if (this.toggles.has(id)) this.toggles.delete(id);
      else {
        this.toggles.add(id);
        for (const o of t.off ?? []) this.toggles.delete(o);
      }
      return true;
    }
    return this.toggleSpice(id);
  }

  // Bars from now until the waiting one-shot lands (0 = the next bar).
  waitBars() {
    if (!this.waiting) return null;
    const m = ONE_SHOTS.find((x) => x.id === this.waiting.id);
    for (let n = 0; n < CYCLE; n++) if (m.lands(this.bOf(this.i + n))) return n;
    return null;
  }

  // One bar: { out, note, bpm, b, cycle, level }.
  bar() {
    if (!this.prog) return null;
    if (this.hold) return { ...this.hold, note: `HOLD: ${this.hold.note}` };
    const i = this.i;
    this.i += 1;
    const notes = [];

    // a waiting one-shot lands where it fits the phrase
    if (this.waiting) {
      const m = ONE_SHOTS.find((x) => x.id === this.waiting.id);
      const b = this.bOf(i);
      if (m.lands(b)) {
        if (m.id === 'switch') {
          const c = Math.floor((i - this.cycleStart) / CYCLE);
          this.cycleStart = i - (c + 1) * CYCLE;
          notes.push('SWITCH: a new cycle');
        } else this.active = { id: m.id, name: m.name, start: i, len: lengthOf(m.id, b), seed: this.waiting.seed };
        this.waiting = null;
      }
    }
    if (this.active && i >= this.active.start + this.active.len) this.active = null;
    const act = this.active ? { ...this.active, k: i - this.active.start } : null;

    // what the one-shot asks of the groove
    const force = {};
    let kickOff = false;
    let crash = this.crashNext;
    this.crashNext = false;
    if (act) {
      const last = act.k === act.len - 1;
      if (act.id === 'fill') force.fill = 'big';
      if (act.id === 'bigfill') {
        const fills = Object.keys(this.program?.fills ?? { big: 1 }).filter((f) => !/kickdrop|break/.test(f));
        force.fill = fills[Math.floor(rngFor(act.seed, 9)() * fills.length)] ?? 'big';
      }
      if (act.id === 'build') {
        force.plain = true;
        if (act.k >= act.len / 2) force.lift = 1;
      }
      if (act.id === 'breakdown') {
        force.plain = true;
        force.level = 1;
        kickOff = true;
        if (last) force.fill = 'big';
      }
      if (act.id === 'drop') {
        if (act.k === 0) {
          force.fill = 'big';
          kickOff = true;
        } else {
          force.lift = 1;
          force.minLevel = 3;
          if (act.k === 1) crash = true;
        }
      }
      if (last && (act.id === 'build' || act.id === 'breakdown')) this.crashNext = true;
      notes.push(`${act.name.toUpperCase()}${act.len > 1 ? ` ${act.k + 1}/${act.len}` : ''}`);
    }
    const forced = force.fill || force.plain || force.level !== undefined || force.minLevel ? force : null;

    const crowd = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0, ...(this.crowd ?? {}) };
    const lift = crowdStep(crowd.energy) + (force.lift ?? 0);
    let knobs;
    let r;
    let bpm;
    let name;
    let fixed;
    if (this.prog === 'yours') {
      r = yoursBar(this.home, { i, base: clamp(this.base + lift, force.minLevel ?? 0, 4), seed: this.seed, cycleStart: this.cycleStart, force: forced });
      knobs = r.knobs;
      name = 'Yours';
      fixed = anchors(knobs);
    } else {
      const prog = this.program;
      r = programBar(prog, { i, base: this.base, seed: this.seed, cycleStart: this.cycleStart, force: forced, lift, colour: crowd.colour });
      knobs = knobsOf(r.bar, this.sounds);
      bpm = prog.bpm;
      name = prog.name;
      fixed = anchors(knobs);
      // nothing stands still: the fill's own lanes play as written
      const ev = evolve(knobs, { b: r.b, cycle: r.cycle, seed: this.seed, every: evolveEvery(crowd.complexity), fixed: new Set([...fixed, ...r.bar.fill]) });
      if (ev) notes.push(`evolving: ${ev}`);
    }
    notes.push(...crowdKnobs(knobs, crowd));

    // what each heard lane plays now is what it keeps when muted
    for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) {
      const L = knobs[p].lanes[l];
      if (L.on) this.memory[`${p}.${l}`] = { clock: L.clock, fills: L.fills, shift: L.shift };
    }

    if (kickOff) for (let l = 1; l <= 4; l++) knobs.kick.lanes[l].on = false;
    if (act?.id === 'build') notes.push(buildBar(knobs, act, fixed));
    if (act?.id === 'bigfill') notes.push(bigFill(knobs, act.seed, fixed));
    if (crash) {
      crashKnobs(knobs);
      notes.push('crash');
    }

    const ctx = { i, b: r.b, fixed };
    for (const id of this.toggles) {
      const t = TOGGLES.find((x) => x.id === id);
      const n = t.apply(knobs, ctx);
      notes.push(n ? `${t.name}: ${n}` : t.name);
    }
    for (const id of this.spices) {
      const sp = SPICES.find((s) => s.id === id);
      const n = sp.apply(knobs, { i, b: r.b });
      notes.push(n ? `${sp.name}: ${n}` : sp.name);
    }

    // a muted lane keeps a pattern, so unmuting it on the Beatstep plays something
    for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) {
      const L = knobs[p].lanes[l];
      const mem = this.memory[`${p}.${l}`];
      if (!L.on && mem) Object.assign(L, mem);
    }

    const out = outOf(knobs);
    const level = r.level ?? null;
    const note = [`${name} · cycle ${r.cycle + 1}, bar ${r.b + 1}/32${level !== null ? `, level ${level}` : ''}`, ...r.notes, ...notes].filter(Boolean).join('; ');
    // the one-shot that plays, for the melody player (a build climbs, a breakdown floats)
    const shot = act ? { id: act.id, k: act.k, len: act.len } : null;
    this.last = { out, note, bpm, b: r.b, cycle: r.cycle, level, knobs, act: shot };
    const fresh = this.fresh;
    this.fresh = false;
    return { ...this.last, fresh };
  }

  // The genre and variation rows, for the TouchOSC page (also when nothing plays).
  rows() {
    const g = GENRES.find((x) => x.id === this.genre) ?? GENRES[0];
    return {
      genre: g.id,
      genres: GENRES.map((x) => ({ id: x.id, name: x.name })),
      variations: g.programs.map((id) => {
        const p = PROGRAMS.find((x) => x.id === id);
        return { id, name: p.name, short: p.short, bpm: p.bpm };
      }),
    };
  }

  // The melody the groove wants (programs.js melodyOf): its genre's, or for
  // "Yours" the genre on the genre row.
  melody() {
    return melodyOf(this.prog, this.genre);
  }

  state() {
    if (!this.prog) return null;
    const p = this.program;
    const w = this.waiting && ONE_SHOTS.find((x) => x.id === this.waiting.id);
    const g = genreOf(this.prog);
    return {
      id: this.prog,
      name: p ? p.name : 'Yours',
      genre: g ? g.id : 'yours',
      variation: g ? g.programs.indexOf(this.prog) + 1 : null,
      about: `${p ? p.about : 'What the Chronology devices held when you pressed it (your Selfie preset), evolving: every 8 bars one knob moves, every 32 bars it comes home.'} Melody: ${melodyWords(this.melody())}.`,
      bpm: p ? p.bpm : null,
      bar: this.last ? this.last.b + 1 : 0,
      cycle: this.last ? this.last.cycle + 1 : 0,
      level: this.base,
      hold: !!this.hold,
      spices: [...this.spices],
      toggles: [...this.toggles],
      waiting: w ? { id: w.id, name: w.name, in: this.waitBars() } : null,
      active: this.active ? { id: this.active.id, name: this.active.name } : null,
      note: this.last?.note ?? '',
    };
  }
}
