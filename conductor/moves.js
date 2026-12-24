// The Drum Lab's move row (his design, 2026-12-03).
//
// One-shots follow Live's launch quantization (the transport bar's menu), his
// call 2026-12-04: the moment that matters lands on the next launch point.
// `lead` = bars a move plays before that moment: a fill plays the bar before
// it (the crash lands on it), a drop rolls 2 bars into it, a breakdown and a
// switch start on it, a build starts at once and crashes on it. With the
// quantization at 1 bar everything starts on the next bar.
// Without Live's quantization (the drummer alone, in tests) the old rule
// holds: one-shots wait for the place in the phrase where they fit, then play:
// fills on the last bar of a phrase, drops and breakdowns on a phrase line.
// Phrases count from the bar the groove started (the drummer's own bar 1, in
// 4s and 8s), not from Live's bar numbers, so a groove started on a djay
// phrase stays on djay's phrases even when Live's bars drift over Link.
//
// Toggles lay a change over whatever groove plays, until pressed again.
//
//   green  = a standard piece: it plays the same every time
//   yellow = it is different every press (or every bar)
//
// Toggles work on the knob state of a bar (drummer.js): a lane they bring in
// is fitted to the drum's Steps as they are, so nothing else moves.
import { laneGrid, stepsOf } from '../shared/chronology.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const at = (...steps) => {
  const g = Array(16).fill('.');
  for (const s of steps) g[s] = 'x';
  return g.join('');
};

// The Clock / Fills / Shift that make lane l of drum p play `grid`, with the
// drum's Steps as they are; null when no setting plays it exactly.
export function fitLane(d, p, l, grid) {
  if (d.main !== '1/16' || d.reset !== 'bar') return null;
  const n = stepsOf(d, p, l);
  for (let clock = 1; clock <= 16; clock++)
    for (let fills = 1; fills <= Math.min(8, n); fills++)
      for (let shift = 0; shift < 8; shift++) if (laneGrid({ steps: n, fills, shift, clock }) === grid) return { clock, fills, shift };
  return null;
}

// Bring lane l of drum p in, playing `grid`. Returns false if it cannot.
export function playLane(k, p, l, grid) {
  const fit = fitLane(k[p], p, l, grid);
  if (!fit) return false;
  Object.assign(k[p].lanes[l], fit, { on: true });
  return true;
}

// --- one-shots ---------------------------------------------------------------

export const ONE_SHOTS = [
  {
    id: 'fill',
    name: 'Fill',
    color: 'green',
    about: 'The groove stops halfway through the last bar of the next 4 and a snare roll takes over: 16ths, then 32nds, then a crash on the downbeat. Played as live notes.',
    lands: (b) => b % 4 === 3,
    lead: 1,
  },
  {
    id: 'bigfill',
    name: 'Big Fill',
    color: 'yellow',
    about: 'A new fill every press, three beats long: a ramp, triplets (24ths), stabs, a stutter or a tumble down the drums, always ending in 32nds and a crash. Played as live notes.',
    lands: (b) => b % 8 === 7,
    lead: 1,
  },
  {
    id: 'build',
    name: 'Build',
    color: 'yellow',
    about: 'A roll that speeds up to the end of the 8 bars (/4, /2, then 16ths), the hats and percussion locking in, then a crash. A different lane and rotation every press.',
    lands: () => true,
    lead: null, // starts at once; its crash lands on a launch point
  },
  {
    id: 'breakdown',
    name: 'Breakdown',
    color: 'green',
    about: 'From the next 8-bar line: 4 bars of hats and percussion only (no kick, no snare), then a snare that rises over 4 bars (quarters, 8ths, 16ths, 32nds) with one beat of silence at the end, then everything at the top level for 4 bars.',
    lands: (b) => b % 8 === 0,
    lead: 0,
  },
  {
    id: 'drop',
    name: 'Drop',
    color: 'green',
    about: 'Two bars before the 8-bar line the kick stops under a snare roll; the last bar is the roll alone (16ths, then 32nds) and one beat of full silence. Then a long 808, the crash and the top level for 8 bars.',
    lands: (b) => b % 8 === 6,
    lead: 2,
  },
  {
    id: 'switch',
    name: 'Switch',
    color: 'yellow',
    about: 'A new cycle from the next 8-bar line: a new core loop and new moves.',
    lands: (b) => b % 8 === 0,
    lead: 0,
  },
];

// How many bars a one-shot plays once it lands on bar b (0-31 of the cycle).
// toLine / quant: bars from this bar to Live's next launch point, and its
// size in bars (null = no quantization known: count in the drummer's phrases).
export function lengthOf(id, b, toLine = null, quant = null) {
  if (id === 'build' && quant) return 4 + ((((toLine - 4) % quant) + quant) % quant); // at least 4 bars, the crash on a launch point
  if (id === 'build') {
    const left = 8 - (b % 8); // this bar to the end of the 8
    return left < 3 ? left + 8 : left;
  }
  return { fill: 1, bigfill: 1, breakdown: 12, drop: 10, switch: 0 }[id] ?? 1;
}

// --- toggles -----------------------------------------------------------------

const GHOSTS = [3, 7, 6, 2, 5, 11, 10, 14];
const SKIPS = [14, 10, 7, 3, 11, 6];

export const TOGGLES = [
  {
    id: 'openhats',
    name: 'Open Hats',
    color: 'green',
    about: 'The open hat plays every offbeat, on its brightest sound.',
    apply(k) {
      if (!playLane(k, 'cymbals', 2, '..x...x...x...x.')) return 'does not fit';
      k.cymbals.lanes[2].pitch = 3;
      return null;
    },
  },
  {
    id: 'hats16',
    name: 'Hats 16ths',
    color: 'green',
    about: 'The closed hat plays every 16th.',
    apply(k) {
      return playLane(k, 'cymbals', 1, 'x'.repeat(16)) ? null : 'does not fit';
    },
  },
  {
    id: 'ride',
    name: 'Ride',
    color: 'green',
    about: 'The ride plays on every beat, with the kick.',
    apply(k) {
      return playLane(k, 'cymbals', 3, 'x...x...x...x...') ? null : 'does not fit';
    },
  },
  {
    id: 'ghosts',
    name: 'Ghost Snares',
    color: 'yellow',
    about: 'Two quiet snare ghosts that move every bar (the ghost snare; the backbeat never moves).',
    apply(k, { i, fixed }) {
      const l = [4, 3].find((n) => !fixed.has(`snare.${n}`));
      if (!l) return 'no free snare lane';
      const g = GHOSTS[(i * 3) % GHOSTS.length];
      const ok = playLane(k, 'snare', l, at(g, (g + 8) % 16)) || playLane(k, 'snare', l, at(g === 1 ? 3 : g));
      return ok ? `ghosts on ${g + 1} and ${((g + 8) % 16) + 1}` : 'does not fit';
    },
  },
  {
    id: 'kickskip',
    name: 'Kick Skip',
    color: 'yellow',
    about: 'One extra kick that moves every 2 bars (the floor never moves).',
    apply(k, { i, fixed }) {
      const l = [2].find((n) => !fixed.has(`kick.${n}`)); // the long kick; the toms and the rumble are not a kick
      if (!l) return 'no free kick lane';
      const s = SKIPS[Math.floor(i / 2) % SKIPS.length];
      return playLane(k, 'kick', l, at(s)) ? `skip kick on ${s + 1}` : 'does not fit';
    },
  },
  {
    id: 'percshuffle',
    name: 'Perc Shuffle',
    color: 'yellow',
    about: 'Swung percussion, and one percussion lane turns its rotation every 2 bars.',
    apply(k, { i }) {
      const d = k.perc;
      d.swing = Math.max(d.swing, 30);
      const on = [1, 2, 3, 4].filter((l) => d.lanes[l].on);
      if (!on.length) return null;
      const l = on[Math.floor(i / 2) % on.length];
      d.lanes[l].shift = (d.lanes[l].shift + 1 + (Math.floor(i / 2) % 3)) % 8;
      return `perc ${l} turns`;
    },
  },
  {
    id: 'thin',
    name: 'Thin',
    color: 'green',
    about: 'The hats and percussion play 25 % less often (Trigger).',
    apply(k) {
      for (const p of ['cymbals', 'perc']) k[p].trig = clamp(k[p].trig - 25, 20, 100);
      return null;
    },
  },
  {
    id: 'crunch',
    name: 'Crunch',
    color: 'green',
    off: ['clean'],
    about: 'Kick, snare and percussion two sounds up: more boom, crunch and grit (Pitch).',
    apply(k) {
      for (const p of ['kick', 'snare', 'perc']) for (let l = 1; l <= 4; l++) k[p].lanes[l].pitch = clamp(k[p].lanes[l].pitch + 2, 0, 3);
      return null;
    },
  },
  {
    id: 'clean',
    name: 'Clean',
    color: 'green',
    off: ['crunch'],
    about: 'Kick, snare and percussion on their cleanest sound (Pitch at the bottom).',
    apply(k) {
      for (const p of ['kick', 'snare', 'perc']) for (let l = 1; l <= 4; l++) k[p].lanes[l].pitch = 0;
      return null;
    },
  },
];

// --- the iPad page: colour by what a button affects (his rule, 2026-12-12) ----
// Hats and percussion each have a colour; kick and snare are two pinks;
// bass alone is purple, lead alone blue, the cinematic synth alone bright
// green; what affects everything is gold.
export const TARGETS = {
  hats: { name: 'HATS', hex: '#22d3ee' },
  perc: { name: 'PERCUSSION', hex: '#f97316' },
  kick: { name: 'KICK', hex: '#db2777' },
  snare: { name: 'SNARE', hex: '#f472b6' },
  bass: { name: 'BASS', hex: '#a855f7' },
  lead: { name: 'LEAD', hex: '#3b82f6' },
  cine: { name: 'CINE', hex: '#4ade80' },
  all: { name: 'EVERYTHING', hex: '#eab308' },
};

// The one row of on/off buttons the page shows (his ask: "keep it kind of
// minimal"): the eight that change a groove the most, grouped by drum. The
// other toggles and spices (Open Hats, Thin, Crunch, Clean, Necklace, Rain,
// Quintuplets, Swing) still work over their addresses; they are only off the page.
export const PAGE_ROW = [
  { id: 'hats16', target: 'hats' },
  { id: 'ride', target: 'hats' },
  { id: 'triplets', target: 'hats' },
  { id: 'ghosts', target: 'snare' },
  { id: 'clap3', target: 'snare' },
  { id: 'kickskip', target: 'kick' },
  { id: 'percshuffle', target: 'perc' },
  { id: 'poly', target: 'perc' },
];
