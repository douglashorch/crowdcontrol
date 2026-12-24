// The drummer: one button starts a genre's groove, and the groove keeps
// going on its own, bar after bar, without ever losing its floor.
//
// A program (programs.js) is a genre's drum language (never its tempo: Live's
// tempo stays his, 2026-12-04): its kit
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
//   complexity  how often the groove changes (every 8, 4 or 2 bars) and
//               its swing (busier = more, simpler = straight)
//   texture     Pitch of kick, snare and percussion: smoother = cleaner
//               sounds (Pitch down), grittier = boom and crunch (Pitch up)
//   colour      the hat sound (darker = closed, lighter = open) and WHICH
//               drums play: darker takes them away down to the kick, lighter
//               brings in the ride and the open hat (tone.js)
//   space       how long the snares ring, and room between the small drums
//               (moods.js; Intensity, Motion and Grit also move lanes there)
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
import { DRUM_PARTS, CONDUCTOR_HUB } from '../shared/live.js';
import { homeSounds } from '../shared/kit.js';
import { compileDrum, laneGrid, stepsOf } from '../shared/chronology.js';
import { PROGRAMS, GENRES, genreOf, melodyOf, melodyWords } from './programs.js';
import { fromMainClock } from './mainclock.js';
import { SPICES } from './spices.js';
import { knobNotes, fillNotes, riseNotes, impactNotes, ornaments, hit } from './drumnotes.js';
import { moveStyle } from './movestyle.js';
import { ONE_SHOTS, TOGGLES, lengthOf, playLane } from './moves.js';
import { darkDrums } from './tone.js';
import { moodDrums } from './moods.js';
import { craftPlan, fillAt, takeAway, answerFor } from './craft.js';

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
export function programBar(prog, { i, base, seed, cycleStart = 0, force = null, lift = 0, colour = 0, busy = 0, crowd = null }) {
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
    // solid drums (his ask 2026-12-22): the kick, the snares and the cymbals
    // play every hit; one chance per drum would also drop the offbeat hat. Only
    // the percussion still gambles, gently.
    bar.trig[p] = p === 'perc' ? Math.round(70 + 0.3 * (prog.chance?.perc?.[level] ?? 100)) : 100;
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

  // fills, by the craft of the genre and the variation (craft.js): a fill,
  // a take-away or nothing on each 4th bar; the 32nd bar is the turn
  const craft = craftPlan(prog, cycle, seed);
  const want = force?.fill ?? (force?.plain ? null : fillAt(craft, b, busy));
  if (want === 'turn') apply(prog.fills?.[plan.turn] ?? prog.fills?.kickdrop ?? prog.fills?.big, `turn: ${plan.turn}`, true);
  else if (want && want !== 'away' && prog.fills?.[want]) apply(prog.fills[want], `${want} fill`, true);
  // the answer bar: bar 2 of a 4-bar phrase adds one hit on a silent lane
  if (!force && level >= 1 && b % 4 === 1 && craft.answerBlocks.includes(block)) {
    const a = answerFor(craft, bar.hear);
    if (a?.drop) {
      for (const l of a.drop) bar.hear.delete(l);
      notes.push(`answer: ${a.name}`);
    } else if (a) {
      bar.lanes[a.part][a.lane] = a.grid;
      bar.hear.add(`${a.part}.${a.lane}`);
      bar.fill.add(`${a.part}.${a.lane}`);
      notes.push(`answer: ${a.name}`);
    }
  }
  // the room's colour: the ride and the open hat come in when lighter; darker
  // brings the rumble
  if (colour >= 2) for (const l of [2, 3]) if (bar.lanes.cymbals[l]) bar.hear.add(`cymbals.${l}`);
  if (colour >= 3 && bar.lanes.perc[1]) bar.hear.add('perc.1'); // one small extra: the shaker
  if (colour <= -2) {
    if (bar.lanes.kick[4]) bar.hear.add('kick.4'); // the rumble (darkDrums takes the rest away)
  }
  // the other four moods (moods.js), not under a one-shot
  if (crowd && !force) moodDrums(bar, crowd, {
    breaks: genreOf(prog.id)?.id === 'breaks',
    playable: (p) => !compileDrum(p, Object.fromEntries(Object.entries(bar.lanes[p]).filter(([l]) => bar.hear.has(`${p}.${l}`)))).misses,
  });
  // the take-away: a group of lanes is silent for this bar (never the floor)
  if (want === 'away') {
    const t = takeAway(craft, b, bar.hear);
    if (t) {
      for (const l of t.lanes) bar.hear.delete(l);
      notes.push(`take-away: ${t.name}`);
    }
  }
  // the crash on the first bar of each 8 from level 2 (and after a turn)
  if (!force?.plain && b % 8 === 0 && level >= 2 && prog.crash !== false) {
    if (!(crowd?.space <= -2)) bar.hear.add('cymbals.4'); // Smaller: nothing rings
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
      const pitch = bar.sounds[`${p}.${l}`] ?? sounds?.[p]?.[l - 1] ?? homeSounds(p)[l - 1];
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
        ...(L.steps ? { [`steps.${p}.${l}`]: L.steps } : {}), // only where a lane has its own (his Selfie)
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
  return laneGrid({ steps: stepsOf(d, p, l), fills: L.fills, shift: L.shift, clock: L.clock });
}

// --- "Yours": evolving what the Chronology devices hold --------------------

// His knob state, read from Live (raw values already turned musical by
// fromRaw): { 'fills.kick.1': 3, ... } -> a knob state.
export function knobsFromLive(live) {
  const v = fromMainClock(live); // a Selfie at Main Clock 1/32, counted in 16ths when it can be
  const k = {};
  for (const p of DRUM_PARTS) {
    k[p] = { steps: v[`steps.${p}`] ?? 8, main: v[`main.${p}`] ?? '1/16', reset: v[`reset.${p}`] ?? 'bar', swing: v[`swing.${p}`] ?? 0, trig: v[`trig.${p}`] ?? 100, lanes: {} };
    for (let l = 1; l <= 4; l++) {
      const muted = !!v[`mute.${p}.${l}`];
      const closed = CONDUCTOR_HUB && v[`hub.${p}.${l}`] === false; // a port he closed is his: the lane plays on behind it
      k[p].lanes[l] = { clock: v[`clock.${p}.${l}`] ?? 1, fills: v[`fills.${p}.${l}`] ?? 1, shift: v[`shift.${p}.${l}`] ?? 0, ...(v[`steps.${p}.${l}`] ? { steps: v[`steps.${p}.${l}`] } : {}), pitch: v[`pitch.${p}.${l}`] ?? 0, on: !muted && !closed };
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
    return laneGrid({ steps: stepsOf(d, p, l), fills: L.fills, shift: L.shift, clock: L.clock });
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
    const l = [4, 3, 1, 2].find((n) => !fixed.has(`snare.${n}`)) ?? 4;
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

// The lanes whose rhythm the evolution may turn: the percussion only. Kicks,
// snares and cymbals are the groove and stay as written (his ask 2026-12-22:
// the drums must be solid; turned hats and ghosts fell off the beat). Their
// SOUND may still change (EVOLVE_SOUNDS).
const EVOLVE_LANES = [['perc', 1], ['perc', 2], ['perc', 3], ['perc', 4]];
const EVOLVE_SOUNDS = [...EVOLVE_LANES, ['cymbals', 1], ['cymbals', 2], ['cymbals', 3], ['snare', 3], ['snare', 4]];
const EVOLVE_OPS = ['rotate', 'rotate', 'thicken', 'thin', 'breathe', 'sound', 'three'];

// A room step (-3..3) as a knob step: one or two steps of the button move it
// one, three steps move it two.
const STEP = [-2, -1, -1, 0, 1, 1, 2];
export const crowdStep = (n) => STEP[clamp(Math.round(n ?? 0), -3, 3) + 3];
// Bars between the evolution's changes, by the room's complexity.
export const evolveEvery = (complexity) => [32, 8, 4, 4, 4, 2, 2][clamp(Math.round(complexity ?? 0), -3, 3) + 3];

// One change every `every` bars, adding up from the cycle's first bar.
// Each step draws the same random numbers whatever the bar holds, so the
// changes stay put from one bar to the next. Returns the newest change.
export function evolve(k, { b, cycle, seed, every, fixed }) {
  const rng = rngFor(seed, cycle, 13);
  let newest = null;
  for (let s = 1; s <= Math.floor(b / every); s++) {
    const op = EVOLVE_OPS[Math.floor(rng() * EVOLVE_OPS.length)];
    const pool = op === 'sound' ? EVOLVE_SOUNDS : EVOLVE_LANES;
    const [p, l] = pool[Math.floor(rng() * pool.length)];
    const r = rng();
    const up = rng() < 0.5;
    if (op === 'breathe') {
      const q = 'perc';
      const was = k[q].trig;
      k[q].trig = clamp(was + (up ? 8 : -8), Math.min(was, 70), 100);
      if (k[q].trig !== was) newest = `${q} chance ${was} -> ${k[q].trig} %`;
      continue;
    }
    const L = k[p].lanes[l];
    if (!L.on || fixed.has(`${p}.${l}`) || k[p].main !== '1/16') continue;
    const n = stepsOf(k[p], p, l);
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
// colour = the hat sound, energy = the percussion's Trigger %,
// complexity = the swing.
export function crowdKnobs(k, crowd) {
  const notes = [];
  const tex = crowdStep(crowd.texture);
  if (tex) {
    for (const p of ['kick', 'snare', 'perc']) for (let l = 1; l <= 4; l++) k[p].lanes[l].pitch = clamp(k[p].lanes[l].pitch + tex, 0, 3);
    notes.push(tex > 0 ? `room: grittier (sounds +${tex})` : `room: smoother (sounds ${tex})`);
  }
  // Space = how long the snares ring: smaller = shorter, bigger = longer
  const sp = crowdStep(crowd.space);
  if (sp) {
    for (const l of [1, 2, 3]) k.snare.lanes[l].pitch = clamp(k.snare.lanes[l].pitch + sp, 0, 3);
    notes.push(sp > 0 ? 'room: bigger (longer snares)' : 'room: smaller (shorter snares)');
  }
  const col = crowdStep(crowd.colour);
  if (col) {
    for (const l of [1, 2, 3]) k.cymbals.lanes[l].pitch = clamp(k.cymbals.lanes[l].pitch + col, 0, 3);
    notes.push(col > 0 ? 'room: lighter hats' : 'room: darker hats');
  }
  const e = clamp(Math.round(crowd.energy ?? 0), -3, 3);
  if (e) {
    k.perc.trig = clamp(k.perc.trig + 6 * e, Math.min(k.perc.trig, 60), 100); // the hats play every hit
    notes.push(e > 0 ? `room: more intense (chance +${6 * e} %)` : `room: calmer (chance ${6 * e} %)`);
  }
  // complexity = the groove's swing (his ask 2026-12-10: "the swing would be
  // groove"): busier swings the hats, percussion and ghost snares harder,
  // simpler straightens them (all the way straight at the bottom)
  const c = clamp(Math.round(crowd.complexity ?? 0), -3, 3);
  if (c) {
    for (const [p, per] of SWING_STEP) {
      const was = k[p].swing ?? 0;
      k[p].swing = c > 0 ? clamp(was + per * c, 0, SWING_MAX) : Math.round(was * (1 + c / 3));
    }
    notes.push(c > 0 ? `room: busier (swing +${SWING_STEP[0][1] * c})` : c <= -3 ? 'room: simpler (straight)' : 'room: simpler (less swing)');
  }
  return notes;
}
// swing added per step of busier, per drum; the most busier can reach
export const SWING_STEP = [['cymbals', 8], ['perc', 8], ['snare', 5]];
export const SWING_MAX = 45;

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
  const options = [['snare', 1], ['snare', 3], ['perc', 4], ['snare', 4]].filter(([p, l]) => !fixed.has(`${p}.${l}`));
  const [p, l] = options[Math.floor(rng() * options.length)];
  const shift = Math.floor(rng() * 8);
  const t = (act.k + 1) / act.len;
  const clock = t <= 0.34 ? 4 : t <= 0.67 ? 2 : 1;
  const n = stepsOf(k[p], p, l);
  Object.assign(k[p].lanes[l], { on: true, clock, fills: clamp(Math.ceil(n * (0.4 + 0.6 * t)), 1, n), shift });
  k[p].trig = Math.max(k[p].trig, 90);
  for (const q of ['cymbals', 'perc']) if (q !== p) k[q].trig = clamp(k[q].trig + Math.round(20 * t), 20, 100);
  return { p, l, note: `roll on ${p} ${l} (/${clock})` };
}

// A new big fill every press: a roll on a free snare lane, maybe an open
// hat and a ghost kick.
function bigFill(k, seed, fixed) {
  const rng = rngFor(seed, 5);
  const free = [1, 4, 3].filter((l) => !fixed.has(`snare.${l}`));
  const l = free[Math.floor(rng() * free.length)] ?? 4;
  const n = stepsOf(k.snare, 'snare', l);
  const clock = [1, 1, 2][Math.floor(rng() * 3)];
  Object.assign(k.snare.lanes[l], { on: true, clock, fills: clamp(3 + Math.floor(rng() * 6), 1, n), shift: Math.floor(rng() * 8) });
  k.snare.trig = 100;
  const notes = [`roll on snare ${l}`];
  if (rng() < 0.6) {
    playLane(k, 'cymbals', 2, atStep(14));
    notes.push('open hat');
  }
  if (rng() < 0.5) {
    const kl = [2].find((x) => !fixed.has(`kick.${x}`));
    const s = [14, 10, 7, 11][Math.floor(rng() * 4)];
    if (kl && playLane(k, 'kick', kl, atStep(s))) notes.push(`skip kick on ${s + 1}`);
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
    this.clockLane = null; // the Hub letter that clocks the melody devices (the conductor says)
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
    this.quant = null; // Live's launch quantization in bars (the conductor sets it each bar); null = phrases
    this.toLine = 0; // bars from the bar about to play to Live's next launch point (0 = it is one)
    this.notes = null; // true = the whole groove as live notes ("groove notes on"); else Chronology plays it
  }

  // Does the groove go out as live notes (drumnotes.js) instead of through Chronology?
  get live() {
    return this.notes === true; // his call 2026-12-04: stay in Euclid; notes only for what Chronology cannot play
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
    if (this.prog) this.last = this.prog; // GROOVE ON/OFF brings it back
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
  // BPM LOCK on or off (on = true, off = false, nothing = flip it)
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
      if (id === 'breakdown') this.breaks = (this.breaks ?? 0) + 1; // each breakdown press: the next texture (band.js)
      this.waiting = { id, seed: (Math.imul(this.seed ^ 0x5bd1e995, this.presses) + this.presses) >>> 0, n: id === 'breakdown' ? this.breaks - 1 : 0 };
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

  // Does one-shot m start on the bar n bars from the next one?
  landsIn(m, n) {
    if (!this.quant) return m.lands(this.bOf(this.i + n)); // no quantization known: the drummer's phrases
    if (m.lead === null) return true;
    const q = this.quant;
    const toLine = (((this.toLine - n) % q) + q) % q;
    return toLine === m.lead % q;
  }

  // Bars from now until the waiting one-shot lands (0 = the next bar).
  waitBars() {
    if (!this.waiting) return null;
    const m = ONE_SHOTS.find((x) => x.id === this.waiting.id);
    for (let n = 0; n < Math.max(CYCLE, this.quant ?? 0); n++) if (this.landsIn(m, n)) return n;
    return null;
  }

  // One bar: { out, note, b, cycle, level }.
  bar() {
    if (!this.prog) return null;
    if (this.hold) return { ...this.hold, note: `HOLD: ${this.hold.note}` };
    const i = this.i;
    const landsNow = this.waiting ? this.landsIn(ONE_SHOTS.find((x) => x.id === this.waiting.id), 0) : false;
    this.i += 1;
    const notes = [];

    // a waiting one-shot lands where it fits the phrase
    if (this.waiting) {
      const m = ONE_SHOTS.find((x) => x.id === this.waiting.id);
      const b = this.bOf(i);
      if (landsNow) {
        if (m.id === 'switch') {
          const c = Math.floor((i - this.cycleStart) / CYCLE);
          this.cycleStart = i - (c + 1) * CYCLE;
          notes.push('SWITCH: a new cycle');
        } else this.active = { id: m.id, name: m.name, start: i, len: lengthOf(m.id, b, this.toLine, this.quant), seed: this.waiting.seed, n: this.waiting.n ?? 0 };
        this.waiting = null;
      }
    }
    if (this.active && i >= this.active.start + this.active.len) this.active = null;
    const act = this.active ? { ...this.active, k: i - this.active.start } : null;

    // what the one-shot asks of the groove
    const force = {};
    const silent = new Set(); // drums the groove leaves out this bar
    const extra = []; // live notes on top: rolls, fills, the drop's downbeat (drumnotes.js)
    let grooveTo = 96; // the groove plays up to this pulse (a fill takes the rest of the bar)
    let asNotes = this.live; // this bar goes out as live notes, past Chronology
    let cut = null; // pulse where Chronology's lanes go silent until the bar line (a fill takes over there)
    let crash = this.crashNext;
    this.crashNext = false;
    if (act) {
      const last = act.k === act.len - 1;
      if (act.id === 'fill' || act.id === 'bigfill') {
        // the groove stops and the fill plays alone, then the crash
        force.plain = true;
        // each genre and variation has its own fill (movestyle.js)
        const ms = moveStyle(this.prog);
        const f = act.id === 'fill' ? fillNotes(ms.fill.size, ms.fill.shape) : fillNotes(ms.big.size, ms.big.shapes[Math.floor(rngFor(act.seed, 9)() * ms.big.shapes.length)]);
        extra.push(...f.notes);
        // Chronology plays the groove up to the fill (the same road as every
        // other bar, so nothing shifts in time); its lanes are cut there and
        // come back on the bar line (conductor.js books both on the pulse).
        if (this.live) grooveTo = f.from;
        else cut = f.from;
        this.crashNext = true;
        notes.push(`${f.name} fill from beat ${f.from / 24 + 1}`);
      }
      if (act.id === 'build') {
        force.plain = true;
        if (act.k >= act.len / 2) force.lift = 1;
        if (last) this.crashNext = true;
      }
      if (act.id === 'breakdown') {
        if (act.k < 8) {
          // hats and percussion alone, then a snare rising to one beat of silence
          force.plain = true;
          force.level = 0;
          const ms = moveStyle(this.prog);
          for (const p of DRUM_PARTS) if (!ms.keep.includes(p)) silent.add(p); // what stays is the style's own (techno: hats alone)
          if (act.k >= 4) extra.push(...riseNotes(act.k - 4, 4, { ...ms.rise, gap: ms.gap }));
          if (act.k === 7) silent.add('cymbals').add('perc');
        } else {
          force.level = 4; // back at the top
          if (act.k === 8) {
            crash = true;
            extra.push(...impactNotes());
          }
        }
      }
      if (act.id === 'drop') {
        if (act.k < 2) {
          // the kick stops under the roll; the last bar is the roll alone and a beat of silence
          force.plain = true;
          silent.add('kick');
          if (act.k === 1) silent.add('snare').add('cymbals').add('perc');
          const ms = moveStyle(this.prog);
          extra.push(...riseNotes(act.k, 2, { ...ms.rise, gap: ms.gap }));
        } else {
          force.level = 4;
          if (act.k === 2) {
            crash = true;
            extra.push(...impactNotes());
          }
        }
      }
      notes.push(`${act.name.toUpperCase()}${act.len > 1 ? ` ${act.k + 1}/${act.len}` : ''}`);
    }
    const forced = force.fill || force.plain || force.level !== undefined || force.minLevel ? force : null;

    const crowd = { colour: 0, energy: 0, complexity: 0, space: 0, texture: 0, ...(this.crowd ?? {}) };
    const lift = crowdStep(crowd.energy) + (force.lift ?? 0);
    let knobs;
    let r;
    let name;
    let fixed;
    if (this.prog === 'yours') {
      r = yoursBar(this.home, { i, base: clamp(this.base + lift, force.minLevel ?? 0, 4), seed: this.seed, cycleStart: this.cycleStart, force: forced });
      knobs = r.knobs;
      name = 'Yours';
      fixed = anchors(knobs);
    } else {
      const prog = this.program;
      r = programBar(prog, { i, base: this.base, seed: this.seed, cycleStart: this.cycleStart, force: forced, lift, colour: crowd.colour, busy: crowdStep(crowd.complexity), crowd });
      knobs = knobsOf(r.bar, this.sounds);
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

    // Darker takes instruments away (tone.js), not under a one-shot that sets
    // the level itself (a Drop comes back full)
    if (force.level === undefined) {
      const quiet = darkDrums(knobs, crowd.colour, {
        breaks: genreOf(this.prog)?.id === 'breaks',
        keepFill: r.notes.some((n) => n.startsWith('turn: ')) ? r.bar?.fill : undefined,
      });
      if (quiet.length) notes.push(`room: darker (resting ${quiet.join(' ')})`);
    }

    let roll = null; // the build's roll lane: { p, l }
    if (act?.id === 'build') {
      roll = buildBar(knobs, act, fixed);
      notes.push(roll.note);
    }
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

    for (const p of silent) for (let l = 1; l <= 4; l++) knobs[p].lanes[l].on = false;
    // live notes: the bar as Chronology would play it goes out as notes
    // (and Chronology rests), plus what only notes can play
    const events = [...extra];
    if (roll && !asNotes && knobs[roll.p].lanes[roll.l].on) {
      // The build's roll: the same Euclid pattern, sent as notes to the same
      // sound. A knob change reaches Live up to 100 ms late (measured), so a
      // roll that changes speed every few bars was loose on its bar lines;
      // notes land on the pulse. Chronology rests on that one lane.
      const { p, l } = roll;
      events.push(...knobNotes({ [p]: { ...knobs[p], lanes: { [l]: knobs[p].lanes[l] } } }, { seed: this.seed, i }));
      knobs[p].lanes[l] = { ...knobs[p].lanes[l], on: false };
    }
    if (asNotes) {
      events.push(...knobNotes(knobs, { seed: this.seed, i, to: grooveTo }));
      if (this.live && !act && genreOf(this.prog)?.id === 'breaks') events.push(...ornaments({ seed: this.seed, i, level: r.level ?? this.base, b: r.b }));
      for (const p of DRUM_PARTS) for (let l = 1; l <= 4; l++) knobs[p].lanes[l].on = false;
      notes.push('live notes');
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
    const shot = act ? { id: act.id, k: act.k, len: act.len, seed: act.seed, n: act.n ?? 0 } : null;
    // the bars of this cycle where a pressed move played (the groove bar keeps their colour)
    if (this.didCycle !== r.cycle) [this.didCycle, this.did] = [r.cycle, {}];
    if (shot) this.did[r.b] = shot.id;
    this.last = { out, note, b: r.b, cycle: r.cycle, level, knobs, act: shot, events, cut, i };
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
        return { id, name: p.name, short: p.short };
      }),
    };
  }

  // The melody the groove wants (programs.js melodyOf): its genre's, or for
  // "Yours" the genre on the genre row.
  melody() {
    return melodyOf(this.prog, this.genre);
  }

  // What the drummer plans for each of the 32 bars of the cycle that plays
  // (the groove bar on the iPad shows it): per bar null or
  // { kind: 'small' | 'big' | 'away' | 'answer' | 'turn', words }.
  ahead(plus = 0) {
    const p = this.program;
    const cycle = (this.last?.cycle ?? 0) + plus;
    if (!p) return Array.from({ length: CYCLE }, (_, b) => (b === CYCLE - 1 ? { kind: 'turn', words: 'turn' } : b % 8 === 7 ? { kind: 'big', words: 'big fill' } : null));
    const busy = crowdStep(this.crowd?.complexity);
    const key = `${this.prog}|${cycle}|${this.seed}|${this.cycleStart}|${busy}|${this.base}`;
    this.aheadCache = this.aheadCache ?? {};
    if (this.aheadCache[plus]?.key === key) return this.aheadCache[plus].plan;
    const plan = [];
    for (let b = 0; b < CYCLE; b++) {
      const notes = programBar(p, { i: this.cycleStart + cycle * CYCLE + b, base: this.base, seed: this.seed, cycleStart: this.cycleStart, busy }).notes;
      const find = (re) => notes.find((n) => re.test(n));
      let e = null;
      if (find(/^turn:/)) e = { kind: 'turn', words: 'turn' };
      else if (find(/^big fill$/)) e = { kind: 'big', words: 'big fill' };
      else if (find(/^small fill$/)) e = { kind: 'small', words: 'fill' };
      else if (find(/^take-away:/)) e = { kind: 'away', words: find(/^take-away:/).slice(11) };
      else if (find(/^answer:/)) e = { kind: 'answer', words: find(/^answer:/).slice(8) };
      plan.push(e);
    }
    this.aheadCache[plus] = { key, plan };
    return plan;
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
      bar: this.last ? this.last.b + 1 : 0,
      cycle: this.last ? this.last.cycle + 1 : 0,
      level: this.base,
      hold: !!this.hold,
      spices: [...this.spices],
      toggles: [...this.toggles],
      waiting: w ? { id: w.id, name: w.name, in: this.waitBars(), n: this.waiting.n ?? 0 } : null,
      active: this.active ? { id: this.active.id, name: this.active.name, k: (this.last?.i ?? this.active.start) - this.active.start, len: this.active.len } : null,
      waitLen: w ? lengthOf(w.id, this.bOf(this.i + (this.waitBars() ?? 0)), this.toLine, this.quant) : 0,
      did: { ...(this.did ?? {}) }, // bar (0-31) -> the pressed move that played there
      ahead: [...this.ahead(), ...this.ahead(1).slice(0, 8)], // this cycle's 32 bars and the next cycle's first 8
      live: this.live,
      note: this.last?.note ?? '',
    };
  }
}
