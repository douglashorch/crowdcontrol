// KEYS, AMBIENCE and CINEMATICS (his new tracks, 2026-12-23): "keys ... should
// focus on the top-end lead lines. The saw wave, the acid synth, and the key
// should all play really well together"; pads, ambience and cinematics "kind
// of sparse, but they're there".
//
//   keys  a high line on the same chords, in the saw's rests: a short figure
//         said in bars 1 and 3, a shorter answer in bar 2, one long note in
//         bar 4. Under a saw on nearly every 8th it holds long notes instead.
//   amb   a low open fifth on bar 1 and one high note in bar 3, held
//   fx    one hit on the first beat
// Grids: 32 eighths, 12-bit columns (bit 0 = the key's home).
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];
const mod7 = (s) => ((s % 7) + 7) % 7;
const LOWEST = 5; // rows 6-12: above the saw and the acid

const CELLS = [[3, 5, 7], [2, 3, 6], [1, 3, 6], [5, 6, 7], [3, 6], [2, 5], [2, 5, 7]];
export const isFull = (lead) => (lead ?? []).filter(Boolean).length >= 20;

export function writeKeys(rng, { roots, leadMasks = null }) {
  const full = isFull(leadMasks);
  const cell = pick(CELLS, rng);
  const masks = new Array(32).fill(0);
  let last = pick([7, 8, 9], rng);
  let way = pick([1, -1], rng);
  const rows = []; // the figure's steps, so bar 3 says bar 1 again on its own chord
  for (let b = 0; b < 4; b++) {
    const root = mod7(roots[b]);
    const chord = [0, 2, 4, 7, 9, 11].map((d) => root + d).flatMap((r) => [r, r - 7]).filter((r, i, all) => r >= LOWEST && r <= 11 && all.indexOf(r) === i).sort((x, y) => x - y);
    const at = full ? (b === 3 ? [0] : [0, 4]) : b === 1 ? cell.slice(0, -1) : b === 3 ? [cell[0]] : cell;
    at.forEach((want, i) => {
      let c = b * 8 + want;
      if (!full) for (let k = 0; k < 8 && (leadMasks?.[c] || masks[c]); k++) c = b * 8 + ((want + k + 1) % 8); // the saw speaks: the next free 8th
      if (!full && leadMasks?.[c] && i === 0) c = b * 8 + want; // no free 8th in the bar: one note with the saw, not none
      else if (masks[c] || (!full && leadMasks?.[c])) return;
      const near = chord.reduce((x, r) => (Math.abs(r - (b === 2 ? rows[i] ?? last : last + way)) < Math.abs(x - (b === 2 ? rows[i] ?? last : last + way)) ? r : x));
      if (near === last) way = -way;
      if (b === 0) rows.push(near);
      masks[c] = 1 << (last = near);
    });
  }
  return { name: full ? 'keys: long notes over the saw' : `keys: a figure of ${cell.length} in the saw's rests`, masks, gate: full ? 300 : pick([90, 120, 160], rng), full };
}

// Keep a painted line off the saw's notes: a bar that would lose all of its
// notes keeps its first one, on the nearest free 8th.
export function clearOf(masks, lead) {
  if (isFull(lead)) return [...masks];
  const out = masks.map((m, c) => (lead[c] ? 0 : m));
  for (let b = 0; b < masks.length; b += 8) {
    if (out.slice(b, b + 8).some(Boolean)) continue;
    const first = masks.findIndex((m, c) => m && c >= b && c < b + 8);
    if (first < 0) continue;
    const free = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => b + i).filter((c) => !lead[c]).sort((x, y) => Math.abs(x - first) - Math.abs(y - first));
    out[free[0] ?? first] = masks[first];
  }
  return out;
}

export function writeAmbience(rng, { roots }) {
  const masks = new Array(32).fill(0);
  const [low, high] = [mod7(roots[0]), mod7(roots[2])];
  masks[0] = (1 << low) | (1 << (low + 4));
  masks[16] = 1 << Math.min(11, high + pick([4, 7], rng));
  return { masks, gate: 95 * 8 };
}

export function writeEffect(rng) {
  const masks = new Array(32).fill(0);
  masks[0] = 1 << pick([0, 4, 7], rng);
  return { masks, gate: 95 * 8 };
}

// Which 4-bar blocks they play in (bar counts from 1); the rest of the time
// they are silent with their notes in view. moods = moodsOf().
const block = (bar) => Math.floor((bar - 1) / 4);
export function ambiencePlays(bar, { space }) {
  const every = space >= 1 ? 1 : space < 0 ? 4 : 2;
  return block(bar) % every === every - 1; // away from the effect's line
}
export function effectPlays(bar, { energy, grit }) {
  const every = energy >= 1 || grit >= 1 ? 2 : energy < 0 || grit < 0 ? 8 : 4; // 8, 32 or 16 bars
  return block(bar) % every === 0;
}
