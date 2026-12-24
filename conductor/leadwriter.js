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
// Five kinds of lead, after the kind of dark electronic writing he asked
// for (Nine Inch Nails, deadmau5):
//   pluck  an ostinato: a 3-4 note cell in 8ths, accented 3+3+2, that keeps
//          its shape while the chords move under it; the last bar lifts one note
//   slow   long notes that fall: 1-3 notes a bar, high chord note stepping down,
//          the phrase ends on the root (the "sigh" of a half step where the key has one)
//   hook   a short syncopated motif (3-5 notes) said twice on the moving chords,
//          again, then answered: the answer turns the contour over and lands home
//   call   a call and its echo: bar 1 says a short phrase, bar 2 answers with
//          one long note (space), bar 3 says it again on the new chord, bar 4
//          falls home through the note above the root (in a Phrygian key that
//          is the dark half step down onto home)
//   pedal  one note that does NOT follow the chords (the key's 5th, or its
//          home), in a slow steady rhythm, leaning on the note above it at the
//          end of bars 2 and 4; the chords move under it (the tension of a
//          held note against a moving bass), and it ends home
//   riff   techno: a short rhythmic figure of 1-3 notes (the home note, its
//          octave, the 5th or the 3rd) in a syncopated 8th-note rhythm,
//          said the same way every bar so it locks with the drums; the
//          last bar turns it a little. Rhythm first, tune second (his ask
//          2026-12-04: techno's lead and cine do rhythmic things, not big
//          melodies)
// A note can also carry abs: a scale step from the key's home, not the chord.
// The style follows the genre (an arpeggio lead -> pluck) and the mood
// (darker -> slow more often).

const S = 6; // pulses per 16th
const BAR = 96;
export const CT = [0, 2, 4, 7, 9]; // chord notes in scale steps above the root
export const STYLES = ['pluck', 'slow', 'hook', 'call', 'pedal', 'riff'];
// The note length each style wants on its Crowd Melody device (% of an 8th,
// the device's Gate): plucks and riffs short, slow lines held.
export const LEAD_GATE = { pluck: 55, slow: 300, hook: 110, call: 120, pedal: 160, riff: 45 };

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

// A note's scale step on a chord root.
export const stepOf = (n, root) => (n.abs ?? root + CT[n.ct] + n.pass) + 7 * (n.oct ?? 0);

function pluck(rng) {
  // (2026-12-10, his "good lead lines", thinner): the cell plays on the 3+3+2
  // accents and one or two notes between, not every 8th; bars 2 and 4 stop
  // before their last accent (a breath), the last bar lifts at its end.
  const cells = [
    [0, 2, 3, 2],
    [0, 1, 2, 3],
    [3, 2, 0, 2],
    [0, 2, 4, 2],
    [2, 3, 2, 0],
  ];
  const cell = pick(cells, rng);
  const accents = [0, 3, 6]; // 3+3+2 in eighths
  const at = pick([[0, 1, 3, 6], [0, 3, 4, 6], [0, 2, 3, 6], [0, 3, 6, 7]], rng);
  const gate = pick([3, 4], rng); // short plucks (in pulses: 3 = a 32nd, 4 a little longer)
  const bars = [];
  for (let b = 0; b < 4; b++) {
    const notes = [];
    at.forEach((i, k) => {
      if ((b === 1 || b === 3) && i >= 5) return; // the breath
      const ct = cell[k % cell.length];
      const pass = b === 3 && k === at.filter((x) => x < 5).length - 1 && ct === 3 ? 1 : 0; // the last bar lifts
      notes.push({ at: i * 2 * S, len: gate + (accents.includes(i) ? 2 : 0), ct, pass, oct: 0, vel: accents.includes(i) ? 100 : 78 });
    });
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

function call(rng) {
  // the call: 3-4 notes in the first half of the bar, or pushed off the beat
  const rhythms = [
    [[0, 2], [2, 2], [4, 4]],
    [[0, 3], [3, 3], [6, 2]],
    [[2, 2], [4, 2], [6, 6]],
    [[0, 2], [3, 1], [4, 2], [6, 4]],
  ];
  const r = pick(rhythms, rng);
  const shapes = [
    [2, 1, 0, 0],
    [3, 2, 1, 1],
    [0, 1, 2, 1],
    [1, 2, 1, 0],
  ];
  const sh = pick(shapes, rng);
  const say = r.map(([at, len], i) => ({ at: at * S, len: len * S - 2, ct: sh[i], pass: 0, oct: 0, vel: i === 0 ? 100 : 86 }));
  // the echo: one long note, late in the bar (space before it)
  const echo = [{ at: pick([4, 8], rng) * S, len: 8 * S - 4, ct: pick([1, 2], rng), pass: 0, oct: 0, vel: 80 }];
  // the end: the call's first notes, then the step above home falling onto it
  const end = [
    ...say.slice(0, 2),
    { at: 8 * S, len: 4 * S - 2, ct: 0, pass: 1, oct: 0, vel: 90 },
    { at: 12 * S, len: 4 * S - 4, ct: 0, pass: 0, oct: 0, vel: 84 },
  ];
  return [say, echo, say, end];
}

function pedal(rng) {
  const note = pick([4, 4, 0, 7], rng); // the key's 5th (most), its home, or home an octave up
  const rhythms = [
    [0, 6, 12], // dotted quarters: on 1, the and of 2, and 4 (in 16ths)
    [0, 4, 8, 12], // quarters
    [0, 8], // halves
    [2, 6, 10, 14], // off the beat
  ];
  const r = pick(rhythms, rng);
  const bars = [];
  for (let b = 0; b < 4; b++) {
    const notes = r.map((at, i) => {
      const last = i === r.length - 1;
      const len = ((r[i + 1] ?? 16) - at) * S - 3;
      if (b === 3 && last) return { at: at * S, len, ct: 0, pass: 0, oct: 0, vel: 88 }; // ends home
      if ((b === 1 || b === 3) && last) return { at: at * S, len, ct: 0, pass: 0, abs: note + 1, oct: 0, vel: 92 }; // leans on the note above
      return { at: at * S, len, ct: 0, pass: 0, abs: note, oct: 0, vel: i === 0 ? 96 : 80 };
    });
    bars.push(notes);
  }
  return bars;
}

function riff(rng) {
  // where it hits in the bar's eight 8ths: off the beat and against the four
  // (at most 4 hits a bar: a lead line, not a wall of notes)
  const rhythms = [
    [0, 3, 6],
    [0, 3, 5, 6],
    [1, 3, 4, 6],
    [0, 1, 4, 6],
    [0, 3, 4, 7],
    [2, 3, 6, 7],
    [1, 4, 7],
  ];
  const r = pick(rhythms, rng);
  // what it says: chord notes (it follows the chords) or notes of the key (it does not)
  const follow = rng() < 0.5;
  const cells = follow
    ? [[0], [0, 0, 3], [0, 2, 0, 2], [0, 1, 2, 1], [3, 0, 0], [0, 2, 3, 2]].map((c) => c.map((ct) => ({ ct })))
    : [[0], [0, 0, 7], [0, 4, 0, 4], [0, 2, 4, 2], [7, 0, 0], [0, 4, 7, 4]].map((c) => c.map((abs) => ({ ct: 0, abs })));
  const cell = pick(cells, rng);
  const bars = [];
  for (let b = 0; b < 4; b++) {
    const notes = r.map((at, i) => {
      const n = cell[i % cell.length];
      return { at: at * 2 * S, len: 2 * S - 4, ...n, pass: 0, oct: 0, vel: i === 0 ? 104 : 84 };
    });
    // the last bar turns: its last hit goes up a step (a pickup into the loop)
    if (b === 3) notes[notes.length - 1] = { ...notes[notes.length - 1], pass: 1, vel: 96 };
    bars.push(notes);
  }
  return bars;
}

// The columns (8ths, 0-31) a phrase plays on.
export const leadCols = (bars) => {
  const cols = new Set();
  bars.forEach((bar, b) => bar.forEach((n) => cols.add(b * 8 + Math.min(7, Math.floor(n.at / 12)))));
  return cols;
};
// The longest run of empty columns, round the loop.
export function longestRest(cols) {
  let best = 0;
  let run = 0;
  for (let i = 0; i < 64; i++) {
    run = cols.has(i % 32) ? 0 : run + 1;
    best = Math.max(best, run);
  }
  return Math.min(best, 32);
}
export const LEAD_BREATH = 3; // every phrase rests at least this many 8ths in a row somewhere
export const LEAD_MAX_COLS = 18; // and plays on at most this many of its 32

// A lead line breathes (his ask 2026-12-10): if the phrase never rests 3
// eighths in a row, bar 2 drops the notes between its first half and its
// last note (a pedal's lean, a call's turn stay); if that is not enough, bar
// 2 stops after its first 5 eighths. Too full still: bar 4 does the same
// (its last note, the one that lands home, stays). A techno riff is a loop,
// not a tune: it keeps its rhythm every bar (it has at most 4 hits a bar).
function breathe(bars) {
  const half = (b) => {
    const last = bars[b][bars[b].length - 1];
    const keep = bars[b].filter((n) => n.at < 4 * 12 || n === last);
    if (keep.length) bars[b] = keep;
  };
  const front = (b) => {
    const keep = bars[b].filter((n) => n.at < 5 * 12);
    if (keep.length) bars[b] = keep;
  };
  if (longestRest(leadCols(bars)) < LEAD_BREATH) half(1);
  if (longestRest(leadCols(bars)) < LEAD_BREATH) front(1);
  if (leadCols(bars).size > LEAD_MAX_COLS) half(1);
  if (leadCols(bars).size > LEAD_MAX_COLS) half(3);
  return bars;
}

// A new lead: { style, bars: [4 bars of notes] }.
export function writeLead(rng, { leadStyle, tone = 0 } = {}) {
  let style;
  // more space than notes: the busy pluck is the rarest pick
  // (tone here: only a room or a genre that is all the way dark or bright turns the riff and arp genres)
  if (leadStyle === 'riff') style = pick(tone <= -2 ? ['riff', 'pedal', 'pedal'] : ['riff', 'riff', 'riff', 'pedal', 'pluck'], rng);
  else if (leadStyle === 'arp') style = pick(tone <= -2 ? ['call', 'slow'] : ['pluck', 'call'], rng);
  else if (leadStyle === 'theme') style = pick(tone < 0 ? ['slow', 'call', 'pedal'] : ['hook', 'call'], rng);
  else style = tone < 0 ? pick(['slow', 'call', 'pedal', 'hook'], rng) : pick(['call', 'pedal', 'slow', 'hook', 'call', 'pluck'], rng);
  const write = { pluck, slow, hook, call, pedal, riff }[style];
  const raw = write(rng).map((bar) => [...bar]);
  const bars = style === 'riff' ? raw : breathe(raw);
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
