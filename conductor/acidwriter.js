// The acid writer: a 2-bar riff in 16ths for ACID SYNTH's own Crowd Melody
// (his call 2026-12-23: different melodies on different clocks). Few pitches,
// mostly the chord's home note, with octave jumps; the rhythm does the work.
// The second bar is the first with its end turned, so it loops as one riff.
// 32 columns (16 a bar), rows from the chord's root; bars move with the chords.
const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];
const RHYTHM = ['x..x..x.x..x..x.', 'x.xx..x.x.xx..x.', 'x..xx.x...x.x.x.', 'x.x..xx.x..x.xx.', 'x.x.x..xx.x.x...'];
const CELLS = [[0, 0, 7, 0], [0, 0, 2, 0, 7], [0, 7, 0, 4], [0, 0, 6, 7, 0], [0, 4, 0, 2]];
const TURNS = [[7, 6, 4], [2, 4, 7], [4, 2, 0], [0, 7, 0]];
export const ACID_GATE = 60; // % of a 16th

export function writeAcid(rng) {
  const rhythm = pick(RHYTHM, rng);
  const cell = pick(CELLS, rng);
  const turn = pick(TURNS, rng);
  const at = [...rhythm].flatMap((c, i) => (c === 'x' ? [i] : []));
  const masks = new Array(32).fill(0);
  at.forEach((c, i) => {
    masks[c] = masks[16 + c] = 1 << cell[i % cell.length];
  });
  at.slice(-3).forEach((c, i) => (masks[16 + c] = 1 << turn[i]));
  return { name: `acid ${rhythm}`, masks, gate: ACID_GATE };
}
