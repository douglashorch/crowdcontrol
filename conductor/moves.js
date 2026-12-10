// The Drum Lab's move row (his design, 2026-12-03).
//
// One-shots wait for the place in the phrase where they fit, then play:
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
import { laneGrid, laneSteps } from '../shared/chronology.js';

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
  const n = laneSteps(p, l, d.steps);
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
    about: "The groove's own big fill, on the last bar of the next 4.",
    lands: (b) => b % 4 === 3,
  },
  {
    id: 'bigfill',
    name: 'Big Fill',
    color: 'yellow',
    about: "A new fill every press: one of the groove's fills plus a roll on a random snare lane, an open hat and a ghost kick, on the last bar of the 8.",
    lands: (b) => b % 8 === 7,
  },
  {
    id: 'build',
    name: 'Build',
    color: 'yellow',
    about: 'A roll that speeds up to the end of the 8 bars (/4, /2, then 16ths), the hats and percussion locking in, then a crash. A different lane and rotation every press.',
    lands: () => true,
  },
  {
    id: 'breakdown',
    name: 'Breakdown',
    color: 'green',
    about: 'From the next 8-bar line: 8 bars with the kick muted and only the first layer, a roll on bar 8, then the crash.',
    lands: (b) => b % 8 === 0,
  },
  {
    id: 'drop',
    name: 'Drop',
    color: 'green',
    about: 'The kick mutes on the last bar of the 8 under a roll, then everything comes in with a crash on the next line, one level up (at least 3) for 8 bars.',
    lands: (b) => b % 8 === 7,
  },
  {
    id: 'switch',
    name: 'Switch',
    color: 'yellow',
    about: 'A new cycle from the next 8-bar line: a new core loop and new moves.',
    lands: (b) => b % 8 === 0,
  },
];

// How many bars a one-shot plays once it lands on bar b (0-31 of the cycle).
export function lengthOf(id, b) {
  if (id === 'build') {
    const left = 8 - (b % 8); // this bar to the end of the 8
    return left < 3 ? left + 8 : left;
  }
  return { fill: 1, bigfill: 1, breakdown: 8, drop: 9, switch: 0 }[id] ?? 1;
}

// --- toggles -----------------------------------------------------------------

const GHOSTS = [3, 7, 6, 2, 5, 11, 10, 14];
const SKIPS = [14, 10, 7, 3, 11, 6];

export const TOGGLES = [
  {
    id: 'openhats',
    name: 'Open Hats',
    color: 'green',
    about: 'The first hat lane plays its most open sound.',
    apply(k) {
      k.cymbals.lanes[1].pitch = 3;
      return null;
    },
  },
  {
    id: 'hats16',
    name: 'Hats 16ths',
    color: 'green',
    about: 'The tight hats play every 16th.',
    apply(k) {
      return playLane(k, 'cymbals', 2, 'x'.repeat(16)) ? null : 'does not fit';
    },
  },
  {
    id: 'ride',
    name: 'Ride',
    color: 'green',
    about: 'The ride (long hats) plays on every offbeat.',
    apply(k) {
      return playLane(k, 'cymbals', 3, '..x...x...x...x.') ? null : 'does not fit';
    },
  },
  {
    id: 'ghosts',
    name: 'Ghost Snares',
    color: 'yellow',
    about: 'Two quiet snare ghosts that move every bar (the dark snare lane; the backbeat never moves).',
    apply(k, { i, fixed }) {
      const l = [2, 3].find((n) => !fixed.has(`snare.${n}`));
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
      const l = [2, 3].find((n) => !fixed.has(`kick.${n}`));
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
