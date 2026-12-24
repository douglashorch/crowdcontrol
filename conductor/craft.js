// The drummer's note craft (2026-12-12, his "Build note craft"): WHERE a fill
// plays, when the drummer takes something away instead, and the answer bars.
//
// Before this, every program filled the same way: a small fill on every 4th
// bar, a big one on every 8th. Real drummers of these genres do not. Techno
// marks a phrase by taking the hats out for a bar; house fills now and then;
// only the breaks fill on every phrase. So the hierarchy is the one of the
// gestures: the genre sets the craft, the variation leans it.
//
// Three tools, all on the bar grid (Chronology's lanes play whole bars):
//   fill       the program's own small or big fill (programs.js), less often
//   take-away  a group of lanes goes silent for the bar before the line;
//              the floor (kick 1) and the snares never go
//   answer     bar 2 of a 4-bar phrase adds one hit (or takes the main hat
//              out). The same answer comes back through the cycle, so the
//              ear hears a call and its answer.
// The 32nd bar is the turn, as before. A fill button still plays at once.
//
// The room: Busier raises the chance of a fill, Simpler lowers it (through
// the same crowd step as the rest of the drummer).
import { rngFor } from './drummer.js';

// small: the chance of a small fill on bars 4, 12, 20, 28
// big:   the bars (0-31) that get the big fill; other 8th bars get a
//        take-away or a small fill
// away:  the chance a fill place with no fill takes something away
// answers: how many of the four 8-bar blocks have answer bars
export const GENRE_CRAFT = {
  // subtraction: the hats go out before the line, one big fill at the half
  techno: { small: 0.15, big: [15], away: 0.6, answers: 1, aways: ['hats', 'perc', 'low', 'tops'], answer: ['gap', 'noise', 'boom', 'rim', 'clave'] },
  // the drums mark time: almost no fills, soft take-aways
  melodic: { small: 0.2, big: [15], away: 0.5, answers: 1, aways: ['hats', 'perc', 'tops'], answer: ['clave', 'rim', 'open'] },
  // a fill now and then, an open hat or a ghost note as the answer
  house: { small: 0.45, big: [15, 23], away: 0.35, answers: 2, aways: ['hats', 'perc'], answer: ['open', 'ghost', 'clave'] },
  // the breaks fill on every phrase and answer themselves all the time
  breaks: { small: 0.85, big: [7, 15, 23], away: 0.2, answers: 3, aways: ['perc', 'hats'], answer: ['ghost', 'rim'] },
};

// What a variation changes of its genre's craft.
export const VARIATION_CRAFT = {
  minimal: { small: 0.05, big: [], away: 0.7 }, // nothing but take-aways
  dub: { small: 0.05, big: [], away: 0.5, answer: ['rim', 'clave', 'gap'] },
  hypnotic: { small: 0.05, big: [], away: 0.6 }, // the loop must not break
  organic: { small: 0.1, big: [], answer: ['clave', 'open', 'rim'], answers: 2 },
  rolling: { small: 0.1, answer: ['boom', 'gap', 'clave'] },
  hardgroove: { small: 0.35, big: [15, 23], answers: 2, answer: ['clave', 'rim', 'boom'] }, // funk answers
  peak: { small: 0.3, big: [15, 23] },
  peakmelodic: { big: [15, 23] },
  uplifting: { small: 0.3, big: [15, 23] }, // trance rolls into every other line
  progtrance: { small: 0.25 },
  deep: { small: 0.25, big: [15], away: 0.45 },
  progressive: { small: 0.25, big: [15], away: 0.5 },
  hardhouse: { small: 0.6, big: [7, 15, 23] },
  garage: { answers: 3, answer: ['ghost', 'open', 'rim'] }, // shuffled ghosts
  florida: { small: 0.6, away: 0.5 },
  broken: { small: 0.5, big: [15, 23], away: 0.4 },
  electro: { small: 0.5, big: [15, 23], answer: ['boom', 'clave', 'rim'] },
};

// The lanes a take-away silences. Never kick 1 (the floor), never a snare.
export const AWAYS = {
  hats: { name: 'the hats go out', lanes: ['cymbals.1', 'cymbals.2', 'cymbals.3'] },
  perc: { name: 'the percussion goes out', lanes: ['perc.1', 'perc.2', 'perc.3', 'perc.4'] },
  tops: { name: 'hats and percussion go out', lanes: ['cymbals.1', 'cymbals.2', 'cymbals.3', 'perc.1', 'perc.2', 'perc.3', 'perc.4'] },
  low: { name: 'the low end under the kick goes out', lanes: ['kick.2', 'kick.3', 'kick.4'] },
};

const one = (step) => {
  const g = Array(16).fill('.');
  g[step] = 'x';
  return g.join('');
};
// The answers: one hit on a lane that is silent in this bar (so no pattern
// is lost), or the main hat out. Steps count 0-15.
export const ANSWERS = {
  ghost: { name: 'a ghost snare before the line', part: 'snare', lane: 4, grid: one(15) },
  rim: { name: 'a rim shot after beat 3', part: 'snare', lane: 3, grid: one(11) },
  boom: { name: 'a tom before the line', part: 'kick', lane: 3, grid: one(14) },
  open: { name: 'an open hat before the line', part: 'cymbals', lane: 2, grid: one(14) },
  clave: { name: 'a clave before beat 4', part: 'perc', lane: 3, grid: one(11) },
  noise: { name: 'a noise stab before the line', part: 'perc', lane: 4, grid: one(14) },
  gap: { name: 'the open hat goes out', drop: ['cymbals.2'] },
};

export function craftOf(prog) {
  const g = GENRE_CRAFT[prog.genre] ?? GENRE_CRAFT.techno;
  return { ...g, ...(VARIATION_CRAFT[prog.id] ?? {}), ...(prog.craft ?? {}) };
}

// The craft of one cycle: a draw per fill place (compared with the chances
// when the bar plays, so the room can move them), the take-aways in order,
// the answer of this cycle and the blocks that have it.
export function craftPlan(prog, cycle, seed) {
  const c = craftOf(prog);
  const rng = rngFor(seed, cycle, 41);
  const draws = Array.from({ length: 8 }, () => [rng(), rng()]); // [fill, take-away] per 4th bar
  const aways = Array.from({ length: 8 }, () => c.aways[Math.floor(rng() * c.aways.length) % c.aways.length]);
  const first = Math.floor(rng() * c.answer.length) % c.answer.length;
  const answer = [...c.answer.slice(first), ...c.answer.slice(0, first)]; // the cycle's answer, then the others
  // the first 8 bars state the groove: answers start in the second block
  // (the breaks may answer from the start)
  const blocks = c.answers >= 3 ? [0, 1, 2, 3] : [1, 2, 3];
  const answerBlocks = [];
  const pool = [...blocks];
  for (let n = 0; n < Math.min(c.answers, blocks.length); n++) answerBlocks.push(...pool.splice(Math.floor(rng() * pool.length) % pool.length, 1));
  return { craft: c, draws, aways, answer, answerBlocks };
}

// What bar b (0-31) of the cycle wants: 'turn', 'big', 'small', 'away' or null.
// busy = the room's complexity as a step (-2..2).
export function fillAt(plan, b, busy = 0) {
  if (b === 31) return 'turn';
  if (b % 4 !== 3) return null;
  const c = plan.craft;
  const [f, a] = plan.draws[(b - 3) / 4];
  const lean = 0.12 * busy;
  if (b % 8 === 7) {
    if (c.big.includes(b)) return 'big';
    // a line with no big fill: mostly a take-away, else a small fill
    return a < Math.min(0.9, c.away + 0.25) - lean ? 'away' : 'small';
  }
  if (f < c.small + lean) return 'small';
  return a < c.away - lean ? 'away' : null;
}

// The take-away for bar b: the first group that silences something.
// The kick floor and the snares are in no group. hear = the lanes heard.
export function takeAway(plan, b, hear) {
  const first = plan.aways[(b - 3) / 4];
  const order = [first, ...plan.craft.aways.filter((k) => k !== first)];
  for (const k of order) {
    const lanes = AWAYS[k].lanes.filter((l) => hear.has(l));
    if (lanes.length) return { id: k, name: AWAYS[k].name, lanes };
  }
  return null;
}

// The answer for a bar: the cycle's answer if its lane is free, else the next.
export function answerFor(plan, hear) {
  for (const k of plan.answer) {
    const a = ANSWERS[k];
    if (a.drop) {
      if (a.drop.every((l) => hear.has(l))) return { id: k, ...a };
    } else if (!hear.has(`${a.part}.${a.lane}`)) return { id: k, ...a };
  }
  return null;
}

// The craft in words, for the panel and the build sheet.
export function craftWords(prog) {
  const c = craftOf(prog);
  const big = c.big.length ? `big fill before bar ${c.big.map((b) => b + 2).join(', ')}` : 'no big fill';
  return `small fill ${Math.round(c.small * 100)} % of the 4th bars, ${big}, take-away ${Math.round(c.away * 100)} %, answers in ${c.answers} of 4 blocks`;
}
