// The lead writer: writes the LEAD as a 4-bar phrase that sits on the chords
// the bass and cine play (the Scaler player gives it each bar's chord root).
// Strong beats land on chord notes; the notes in between step to them, often
// from above (a falling "sigh"), so the tune always agrees with the harmony.
//
// A note is stored by its place in the chord, not by its pitch:
//   ct   chord note: 0 = root, 1 = third, 2 = fifth, 3 = octave, 4 = the 3rd above
//   pass 0 = the chord note itself, -1 / +1 = the scale note below / above it
//   oct  octaves up or down
// so the same phrase follows the chords as they change (and Live's key).
//
// Three kinds of lead, after the kind of dark electronic writing he asked
// for (Nine Inch Nails, deadmau5):
//   pluck  an ostinato: a 3-4 note cell in 8ths, accented 3+3+2, that keeps
//          its shape while the chords move under it; the last bar lifts one note
//   slow   long notes that fall: 1-3 notes a bar, high chord note stepping down,
//          the phrase ends on the root (the "sigh" of a half step where the key has one)
//   hook   a short syncopated motif (3-5 notes) said twice on the moving chords,
//          again, then answered: the answer turns the contour over and lands home
// The style follows the genre (an arpeggio lead -> pluck) and the mood
// (darker -> slow more often).

const S = 6; // pulses per 16th
const BAR = 96;
export const CT = [0, 2, 4, 7, 9]; // chord notes in scale steps above the root
export const STYLES = ['pluck', 'slow', 'hook'];

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// A note's scale step on a chord root.
export const stepOf = (n, root) => root + CT[n.ct] + n.pass + 7 * (n.oct ?? 0);

function pluck(rng) {
  const cells = [
    [0, 2, 3, 2],
    [0, 1, 2, 3],
    [3, 2, 0, 2],
    [0, 2, 4, 2],
    [2, 3, 2, 0],
  ];
  const cell = pick(cells, rng);
  const accents = [0, 3, 6]; // 3+3+2 in eighths
  const gate = pick([3, 4], rng); // short plucks (in pulses: 3 = a 32nd, 4 a little longer)
  const bars = [];
  for (let b = 0; b < 4; b++) {
    const notes = [];
    for (let i = 0; i < 8; i++) {
      const ct = cell[i % cell.length];
      let pass = 0;
      if (b === 3 && i >= 6) pass = ct === 3 ? 1 : 0; // the last bar lifts at its end
      notes.push({ at: i * 2 * S, len: gate + (accents.includes(i) ? 2 : 0), ct, pass, oct: 0, vel: accents.includes(i) ? 100 : 78 });
    }
    bars.push(notes);
  }
  return bars;
}

function slow(rng) {
  const rhythms = [
    [[0, 16]],
    [[0, 8], [8, 8]],
    [[0, 12], [12, 4]],
    [[4, 12]],
    [[0, 6], [6, 10]],
  ];
  const start = pick([3, 4, 2], rng); // starts high
  const bars = [];
  let ct = start;
  for (let b = 0; b < 4; b++) {
    const r = b === 3 ? pick([[[0, 8], [8, 8]], [[0, 4], [4, 12]]], rng) : pick(rhythms, rng);
    const notes = r.map(([at, len], i) => {
      let n;
      if (b === 3 && i === r.length - 1) n = { ct: 0, pass: 0 }; // lands home
      else if (b === 3) n = { ct: 0, pass: 1 }; // the step above home, falling onto it
      else if (i === 0) n = { ct, pass: 0 }; // the bar's chord note
      else n = { ct, pass: -1 }; // then the sigh below it
      return { at: at * S, len: len * S - 2, ...n, oct: 0, vel: i === 0 ? 92 : 80 };
    });
    bars.push(notes);
    ct = Math.max(1, ct - (rng() < 0.6 ? 1 : 0)); // the line falls bar by bar
  }
  return bars;
}

function hook(rng) {
  const rhythms = [
    [0, 3, 6, 10],
    [0, 6, 8, 12],
    [2, 6, 10],
    [0, 4, 6, 10, 14],
    [0, 3, 8, 11],
  ];
  const r = pick(rhythms, rng);
  // the motif: chord notes on its first and strongest hits, steps between
  let ct = pick([1, 2, 3], rng);
  const motif = r.map((at, i) => {
    if (i > 0) ct = Math.max(0, Math.min(4, ct + pick([-1, -1, 1, 0], rng)));
    const pass = i > 0 && i < r.length - 1 && rng() < 0.35 ? pick([1, -1], rng) : 0;
    return { at: at * S, len: Math.max(2, ((r[i + 1] ?? 16) - at) * S - 2), ct, pass, oct: 0, vel: i === 0 ? 100 : 84 };
  });
  // the answer: the contour turned over, ending on the root
  const top = Math.max(...motif.map((n) => n.ct));
  const answer = motif.map((n, i) => ({ ...n, ct: i === motif.length - 1 ? 0 : Math.max(0, top - n.ct), pass: i === motif.length - 1 ? 0 : n.pass }));
  answer[answer.length - 1].len = BAR - answer[answer.length - 1].at - 4;
  return [motif, motif, motif, answer];
}

// A new lead: { style, bars: [4 bars of notes] }.
export function writeLead(rng, { leadStyle, tone = 0 } = {}) {
  let style;
  if (leadStyle === 'arp') style = 'pluck';
  else if (leadStyle === 'theme') style = tone < 0 && rng() < 0.5 ? 'slow' : 'hook';
  else style = tone < 0 ? pick(['slow', 'slow', 'hook', 'pluck'], rng) : pick(STYLES, rng);
  const bars = style === 'pluck' ? pluck(rng) : style === 'slow' ? slow(rng) : hook(rng);
  return { style, bars };
}

// A written lead as a Crowd Melody grid (devices/Crowd Melody.amxd): 32
// columns of 8th notes = the 4-bar phrase, each column a 12-bit number (bit 0
// = row 1 = the home note). roots = the chord root under each of the 4 bars.
// The phrase moves by whole octaves to sit in the grid's 12 rows.
export function leadGrid(written, roots) {
  const notes = [];
  written.bars.forEach((bar, b) => {
    for (const n of bar) notes.push({ col: b * 8 + Math.min(7, Math.floor(n.at / 12)), deg: stepOf(n, roots[b] ?? 0) });
  });
  const degs = notes.map((n) => n.deg);
  // the octave (multiple of 7) that keeps the most notes on the grid
  let base = 0;
  let best = -1;
  for (let b = 7 * Math.floor(Math.min(...degs) / 7); b <= Math.max(...degs); b += 7) {
    const fit = degs.filter((d) => d >= b && d < b + 12).length;
    if (fit > best) (best = fit), (base = b);
  }
  const masks = new Array(32).fill(0);
  for (const n of notes) {
    let r = n.deg - base;
    while (r >= 12) r -= 7;
    while (r < 0) r += 7;
    masks[n.col] |= 1 << r;
  }
  return masks;
}
