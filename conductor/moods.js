// INTENSITY, SPACE, MOTION and GRIT in the music itself (his ask 2026-12-22:
// "do the other four moods the same way" as Tone, tone.js). Each mood owns
// its own thing, so that five moods can be on at once and still be told apart:
//
//   Tone       WHICH drums play, how high the notes lie, the scale (tone.js)
//   Intensity  HOW MUCH: the level of the groove (drummer.js), a snare stacked
//              on the clap, 16th hats; more or fewer notes in bass and lead
//   Space      HOW LONG and how much air: short and dry with one part alone,
//              or long notes over a held chord, and fewer small drums
//   Motion     HOW IT MOVES: the same figure every bar, straight on the beat;
//              or hand drum and clave across the beat, notes off the beat,
//              lead and cine answering each other every 8 bars
//   Grit       WHAT IT IS MADE OF: the drum sounds, the noise, clipped notes
//
// Solid drums stay solid: the kick, the snares and the hats never move off
// their written steps. Pure functions; steps are the room's -3..3.
import { toneOf } from './tone.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const step = (n) => clamp(Math.round(Number(n) || 0), -3, 3);

// playable(part): can Chronology play this drum's heard lanes together?
// --- the drums: lanes in and out of one bar (programBar, before the fills) ------
const SIXTEENTHS = 'xxxxxxxxxxxxxxxx';
const HAND = 'x..x..x.x..x..x.'; // 3-3-2
const CLAVE = 'x..x..x..x..x..x'; // 3 against 4
const NOISE = '......x.......x.'; // a stab before beats 3 and 1
const GHOST = '.......x........'; // just before beat 3

export function moodDrums(bar, crowd = {}, { breaks = false, playable = () => true } = {}) {
  const [e, sp, m, g] = ['energy', 'space', 'complexity', 'texture'].map((id) => step(crowd[id]));
  const plain = (p) => bar.main[p] === '1/16' && bar.reset[p] === 'bar'; // a drum on its own clock keeps its figure
  const out = (...ids) => ids.forEach((id) => bar.hear.delete(id));
  const add = (p, l, grid) => {
    if (bar.hear.has(`${p}.${l}`)) return;
    if (!bar.lanes[p][l]) {
      if (!plain(p) || !grid) return;
      bar.lanes[p][l] = grid;
    }
    bar.hear.add(`${p}.${l}`);
    if (!playable(p)) bar.hear.delete(`${p}.${l}`); // Chronology cannot play it beside the others
  };
  // Harder: snare and clap hit together, then the hats run in 16ths
  if (e >= 2) {
    const back = breaks ? 1 : [2, 1].find((l) => bar.hear.has(`snare.${l}`));
    if (back && bar.hear.has(`snare.${back}`)) add('snare', back === 1 ? 2 : 1, bar.lanes.snare[back]);
  }
  if (e >= 3 && !breaks && plain('cymbals')) {
    bar.lanes.cymbals[1] = SIXTEENTHS;
    bar.hear.add('cymbals.1');
  }
  // Looser: ghosts, the hand drum, the clave; Tighter: they leave
  if (m >= 1) add('snare', 4, GHOST);
  if (m >= 2) add('perc', 2, HAND);
  if (m >= 3) add('perc', 3, CLAVE);
  if (m <= -1) out('perc.3');
  if (m <= -2) out('perc.2', 'snare.4', 'snare.3');
  // Dirtier: the noise; Cleaner: the noise and the rumble leave
  if (g >= 2) add('perc', 4, NOISE);
  if (g <= -1) out('perc.4');
  if (g <= -2) out('kick.4');
  // Bigger: the small drums make room; Smaller: nothing rings
  if (sp >= 2) out('perc.1', 'snare.4');
  if (sp >= 3 && bar.hear.has('cymbals.2')) out('cymbals.1');
  if (sp <= -2) out('cymbals.3', 'cymbals.4');
}

// --- the melody grids (32 eighths, tone.js) -----------------------------------------
// The room as steps -2..2 for the melody; key = one word to see a change.
export function moodsOf(crowd = {}) {
  const s = { energy: toneOf(crowd?.energy), space: toneOf(crowd?.space), motion: toneOf(crowd?.complexity), grit: toneOf(crowd?.texture) };
  return { ...s, key: `${s.energy},${s.space},${s.motion},${s.grit}` };
}
export const CALM = moodsOf();

const count = (masks) => masks.filter(Boolean).length;
const longestRest = (masks) => {
  let [best, run] = [0, 0];
  for (const m of [...masks, ...masks]) best = Math.max(best, (run = m ? 0 : run + 1));
  return best;
};
// at most n notes a bar: the first, then the strong beats
function fewer(masks, n) {
  const out = new Array(masks.length).fill(0);
  for (let b = 0; b < masks.length; b += 8) {
    const played = [0, 4, 6, 2, 3, 5, 1, 7].filter((c) => masks[b + c]);
    const first = Math.min(...played);
    for (const c of [first, ...played.filter((x) => x !== first)].slice(0, n)) if (Number.isFinite(c)) out[b + c] = masks[b + c];
  }
  return out;
}
// Harder on a line: a note is struck again an eighth later; it still breathes
function again(masks, most) {
  const out = [...masks];
  for (let c = 0, made = 0; c < out.length - 1 && made < most; c++) {
    if (!masks[c] || out[c + 1] || count(out) >= 20) continue;
    out[c + 1] = masks[c];
    if (longestRest(out) < 2) out[c + 1] = 0;
    else made += 1;
  }
  return out;
}
// Harder on the bass: the line's note on every beat, then on every eighth
function drive(masks, every) {
  let last = masks.find(Boolean) ?? 0;
  return masks.map((m, c) => (m ? (last = m) : c % every === 0 ? last : 0));
}
// every note of a column n scale steps up (or down), kept inside the 12 rows
export const move = (mask, n) => {
  let out = 0;
  for (let r = 0; r < 12; r++) if (mask & (1 << r)) {
    let to = r + n;
    while (to > 11) to -= 7;
    while (to < 0) to += 7;
    out |= 1 << to;
  }
  return out;
};
// Tighter: the first `n` bars again and again, on each bar's own chord
function loop(masks, n, roots) {
  return masks.map((_, c) => {
    const bar = Math.floor(c / 8);
    const from = bar % n;
    const by = ((((roots?.[bar] ?? 0) - (roots?.[from] ?? 0)) % 7) + 7) % 7;
    return move(masks[from * 8 + (c % 8)], by > 3 ? by - 7 : by);
  });
}
// Looser: notes on the beat (never the bar's first) come an eighth early or late
function push(masks, by, bars) {
  const out = [...masks];
  for (let c = 0; c < out.length; c++) {
    if (!masks[c] || c % 8 === 0 || c % 2 || !bars(Math.floor(c / 8)) || out[c + by] || masks[c + by]) continue;
    out[c + by] = out[c];
    out[c] = 0;
  }
  return out;
}

// one part's grid in the room's moods; roots = the 4 bars' chord steps
export function moodGrid(part, grid, s, { roots = null, held = false } = {}) {
  if (!grid.masks || s.key === CALM.key) return grid;
  let { masks, gate } = grid;
  const pad = part === 'cine' && held; // a held chord keeps its shape: only its length follows
  if (!pad) {
    if (s.motion < 0) masks = loop(masks, s.motion === -1 ? 2 : 1, roots);
    if (s.energy < 0) masks = fewer(masks, part === 'bass' ? (s.energy === -1 ? 3 : 2) : s.energy === -1 ? 4 : 3);
    if (s.energy > 0) masks = part === 'bass' ? drive(masks, s.energy === 1 ? 2 : 1) : part === 'lead' ? again(masks, 4 * s.energy) : masks;
    if (s.motion > 0) masks = push(masks, part === 'bass' ? -1 : 1, s.motion === 1 ? (b) => b % 2 === 1 : () => true);
  }
  if (gate) {
    let k = { [-2]: 0.45, [-1]: 0.7, 0: 1, 1: 1.5, 2: 2.2 }[s.space];
    if (!pad) k *= { [-2]: 1.4, [-1]: 1.2, 0: 1, 1: 0.7, 2: 0.5 }[s.grit] * { [-2]: 1.2, [-1]: 1.1, 0: 1, 1: 0.9, 2: 0.8 }[s.energy];
    gate = clamp(Math.round(gate * k), 15, 400);
  }
  return { ...grid, masks, gate };
}

// Bigger: a held chord under the lead, on each bar's own root
export function heldChord(roots) {
  const masks = new Array(32).fill(0);
  for (let b = 0; b < 4; b++) {
    const root = ((((roots?.[b] ?? 0) % 7) + 7) % 7);
    const chord = [0, 2, 4].reduce((m, d) => m | (1 << ((root + d) % 7)), 0);
    masks[b * 8] = masks[b * 8 + 4] = chord;
  }
  return { masks, gate: 400 };
}

// How long a turn of lead or cine lasts: they answer each other when Looser
export const turnBars = (s) => ({ [-2]: 16, [-1]: 8, 0: 8, 1: 8, 2: 8 })[s.motion];
