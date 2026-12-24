// TONE: what Darker and Brighter mean in the music, not only in the filter
// (his ask 2026-12-22: "when I say darker, it should be darker. The drums
// should be darker, the bass more pronounced, the melodic patterns darker ...
// more minor keys"; brighter the inverse, "the drums maybe just a tiny bit").
//
//   drums   Darker takes instruments away: percussion, then hats and ghosts,
//           then the clap; the kick stays, and its rumble comes in where the
//           groove has one. (Tone decides WHICH drums play, Intensity how hard
//           and how busy.) A break keeps its snare.
//   bass    Darker: long low roots, more drive. Brighter: short, octave jumps.
//   lead,   Darker: fewer, lower, longer notes. Brighter: higher, rising,
//   cine    a few more notes.
//   turns   lead and cine take turns ("those melodies shouldn't all be running
//           at the same time"): only a held pad plays under the lead.
//   scale   Phrygian - minor - Dorian - major, from the key HE set.
//
// Everything here is a coat of paint over the grids as written: at neutral the
// written notes come back exactly. Pure functions; `t` is -2..2.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const STEP = [-2, -1, -1, 0, 1, 1, 2];
// the room's steps (-3..3) as a tone (-2..2)
export const toneOf = (steps) => STEP[clamp(Math.round(steps ?? 0), -3, 3) + 3];

// --- the drums -----------------------------------------------------------------
const ALL = (p) => [1, 2, 3, 4].map((l) => `${p}.${l}`);
const DARK = [
  [],
  [...ALL('perc'), 'cymbals.3'], // the percussion and the ride
  [...ALL('perc'), ...ALL('cymbals'), 'snare.3', 'snare.4'], // the hats and the ghosts
  [...ALL('perc'), ...ALL('cymbals'), ...ALL('snare')], // the clap: the kick is left
];

// Take lanes out of a bar's knobs. steps = the room's -3..3; breaks = keep the
// snare; keepFill = lanes that stay (the turn at the end of a cycle). They are
// muted, all of them: a melody that followed one moves to a lane that still
// runs (melodyclock.js), and his Hub ports stay his. Returns what went quiet.
export function darkDrums(knobs, steps, { breaks = false, keepFill = new Set() } = {}) {
  const n = -Math.round(steps ?? 0);
  if (n < 1) return [];
  const on = (id) => {
    const [p, l] = id.split('.');
    return knobs[p].lanes[l].on;
  };
  const drop = new Set(DARK[Math.min(3, n)]);
  // a break whose ride is its hat keeps it for the first step
  if (n === 1 && !on('cymbals.1') && !on('cymbals.2')) drop.delete('cymbals.3');
  // ... and a groove whose only top is the shaker keeps that
  if (n === 1 && !ALL('cymbals').some(on)) drop.delete('perc.1');
  if (breaks && n >= 3) drop.delete(['snare.1', 'snare.2', 'snare.3'].find(on));
  // a bar whose kick is out (the turn) keeps one hat or clap: never silence
  if (!on('kick.1')) drop.delete(['cymbals.1', 'cymbals.2', 'snare.2', 'snare.1', 'perc.1'].find(on));
  const gone = [...drop].filter((id) => on(id) && !keepFill.has(id));
  if (!gone.length) return [];
  for (const id of gone) {
    const [p, l] = id.split('.');
    knobs[p].lanes[l].on = false;
  }
  return gone;
}

// --- the melody grids ------------------------------------------------------------
// A grid: 32 columns of 8ths, each a 12-bit number (bit 0 = the home note).
const LOW = 0b1111111; // rows 1-7, the lower octave
export const down = (m) => (m & LOW) | (m >> 7);
export const up = (m) => ((m & 0b11111) << 7) | (m & ~0b11111 & 0xfff);
const gateOf = (g, k) => (g ? clamp(Math.round(g * k), 10, 400) : g);

// keep at most n of each bar's columns: the first one, then the strong beats
function thin(masks, n) {
  const order = [0, 4, 6, 2, 3, 5, 1, 7];
  const out = new Array(masks.length).fill(0);
  for (let b = 0; b < masks.length; b += 8) {
    const played = order.filter((c) => masks[b + c]);
    const first = Math.min(...played);
    const keep = [first, ...played.filter((c) => c !== first)].slice(0, n);
    for (const c of keep) if (Number.isFinite(c)) out[b + c] = masks[b + c];
  }
  return out;
}

const longestRest = (masks) => {
  let best = 0;
  let run = 0;
  for (const m of [...masks, ...masks]) best = Math.max(best, (run = m ? 0 : run + 1));
  return best;
};
const top = (m) => 31 - Math.clz32(m);

// Brighter's extra notes: a step up answers a note that has room after it.
// The line keeps breathing: 18 columns at most, and a rest of 3 eighths.
function lift(masks, most) {
  const out = [...masks];
  for (let c = 0, made = 0; c + 2 < out.length && made < most; c++) {
    if (!masks[c] || out[c + 1] || out[c + 2] || (c % 8) > 4) continue;
    const row = top(out[c]) + 2;
    if (row > 11 || out.filter(Boolean).length >= 18) continue;
    out[c + 2] = 1 << row;
    if (longestRest(out) < 3) out[c + 2] = 0;
    else made += 1;
  }
  return out;
}

function lead({ masks, gate }, t) {
  if (t < 0) return { masks: thin(masks.map(down), t === -1 ? 3 : 2), gate: gateOf(gate, t === -1 ? 1.4 : 2) };
  // +1: the second half of the phrase rises; +2: all of it, with answers
  if (t === 1) return { masks: masks.map((m, c) => (c >= 16 ? up(m) : m)), gate };
  return { masks: lift(masks, 4).map(up), gate };
}

function cine({ masks, gate }, t) {
  if (t < 0) return { masks: t === -1 ? masks.map(down) : thin(masks.map(down), 1), gate: gateOf(gate, t === -1 ? 1.2 : 2) };
  return { masks: masks.map((m, c) => (t === 2 || c >= 16 ? up(m) : m)), gate };
}

function bass({ masks, gate }, t) {
  if (t < 0) return { masks: thin(masks.map(down), t === -1 ? 3 : 2), gate: gateOf(gate, t === -1 ? 1.4 : 2) };
  let i = 0;
  const out = masks.map((m) => (m && i++ % 2 ? up(m) : m)); // every second note jumps up
  if (t === 2) for (let b = 0; b < out.length; b += 8) if (out[b] && !out[b + 6]) out[b + 6] = up(down(out[b])); // beat 4: the octave
  return { masks: out, gate: gateOf(gate, t === 1 ? 0.8 : 0.6) };
}

export const toneGrid = (part, grid, t) => (t && grid.masks ? { ...grid, ...{ lead, cine, bass }[part](grid, t) } : grid);

// --- whose turn it is ------------------------------------------------------------
// Blocks of 8 bars. 'none' = the drums and the bass alone.
export const TURN_BARS = 8;
const TURNS = {
  '-2': ['lead', 'none', 'lead', 'cine'],
  '-1': ['lead', 'cine', 'lead', 'none'],
  0: ['lead', 'cine'],
  1: ['lead', 'cine', 'cine'],
  2: ['lead', 'cine', 'cine', 'cine'],
};
// with the acid on its own clock (melodylanes.js) three melodies take turns
const TURNS3 = {
  '-2': ['lead', 'none', 'acid', 'cine'],
  '-1': ['lead', 'cine', 'acid', 'none'],
  0: ['lead', 'acid', 'cine'],
  1: ['lead', 'cine', 'acid', 'cine'],
  2: ['lead', 'cine', 'cine', 'acid'],
};
// With KEYS in the set (his ask 2026-12-23: saw, acid and keys "should all play
// really well together"): scenes of one or two voices, never three. Each scene
// shares a voice with the next, so the music hands over instead of switching.
// Darker leaves the top end out, Brighter gives the keys more.
const SCENES = {
  '-2': ['lead', 'none', 'acid', 'none'],
  '-1': ['lead', 'lead+keys', 'lead', 'lead+acid', 'acid', 'none'],
  0: ['lead', 'lead+keys', 'keys+acid', 'acid', 'lead+acid'],
  1: ['lead', 'lead+keys', 'keys', 'lead+keys', 'keys+acid', 'lead+acid'],
  2: ['lead', 'lead+keys', 'keys', 'keys+acid', 'keys', 'lead+keys'],
};
// voices = the ones that can be heard (a muted track gets no scene of its own)
export function sceneAt(n, t, bars, voices) {
  const scenes = SCENES[t].map((s) => (s === 'none' ? s : s.split('+').filter((v) => voices.includes(v)).join('+'))).filter((s, i, all) => s && s !== all[i - 1]);
  return scenes.length ? scenes[Math.floor(Math.max(0, n) / bars) % scenes.length] : 'none';
}
export const turnAt = (n, t, bars = TURN_BARS, acid = false) => {
  const turns = (acid ? TURNS3 : TURNS)[t];
  return turns[Math.floor(Math.max(0, n) / bars) % turns.length];
};
// may this part play in this turn? (a held pad is no melody: it stays under the lead)
export const plays = (part, turn, cineKind) => part === 'bass' || turn === part || (turn === 'both' && part !== 'acid') || (part === 'cine' && (turn === 'lead' || turn === 'acid') && cineKind === 'pad');

// --- the scale ---------------------------------------------------------------------
const LADDER = ['Phrygian', 'Minor', 'Dorian', 'Major'];
const rung = (name) => LADDER.findIndex((x) => x.toLowerCase() === String(name).toLowerCase());
// The scale for tone t from his own scale; null when his is not on the ladder.
export function scaleFor(home, t) {
  const h = rung(home);
  return h < 0 ? null : LADDER[clamp(h + t, 0, LADDER.length - 1)];
}
// one rung at a time from `now` toward `want`
export function nextScale(now, want) {
  const a = rung(now);
  const b = rung(want);
  return a < 0 || b < 0 ? want : LADDER[a + Math.sign(b - a)];
}
