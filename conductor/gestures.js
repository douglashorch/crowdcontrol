// The Hands: the drums' effect macros played like a drummer's free hand
// (his ask 2026-12-12: "the moves are the weakest part ... not using enough
// filters ... just in regular patterns"; step 1 of the drum plan, approved
// the same day, built first on Berlin techno, then for all 24 variations).
//
// Why: the research on the masters of each style says the same thing. The
// notes stay almost the same and the SOUND moves all the time: Jeff Mills
// rides the hats over 16 bars, a high-passed kick is a small breakdown that
// keeps the pulse, the first kick after a break gets extra reverb, the tops
// are thrown into an echo on the last beat of a phrase. Before this the
// drums' macros moved one step per 8 bars (sounds.js) and the filter only
// moved when he pressed a move button (band.js).
//
// A gesture is a pull on the drums' own Crowd FX rack, macros 1-8 (band.js
// DRUM_FX), never a macro of the rack around it: { macro: { to, amt } } = from where the knob is (the
// variation's sound, moved by the room, or his hand) toward `to`, by `amt`.
// When the gesture ends the knob is back where the room has it. His hand
// wins as always (bridge/crowd-fx.js). A move-row one-shot (Fill, Build,
// Drop, Breakdown) takes the macros over while it plays; HOLD rests them.
//
//   rides    slow: 2 to 8 bars up to the end of an 8-bar block, deepest in
//            the last bar, snapped back on the downbeat (techno has no
//            risers: a slow ramp, then a sudden cut on the phrase line)
//   accents  short: the end of a fill bar, with a tail into the next bar
//
// The interpreter (his ruling 2026-12-12: "the crowd does not touch the knobs
// directly. There's an interpretive layer"). For a program with hands the
// room's votes no longer turn the drums' macros (bridge/crowd-fx.js drops
// that line). The votes are a wish, and the hands play it:
//   which gestures   darker = more Dark rides and Low sinks, lighter = more
//                    Filter lifts, grittier = Drive rides, more intense =
//                    Pump swells, vaster = more echo throws, busier = fewer
//                    rests and more stutters (weights below)
//   how deep         energy: each step 10 %; space deepens the throws
//   where it rests   restLean(): the variation's sound leans a little the
//                    room's way, inside limits that always sound good. It
//                    takes the room's steps from the 8-bar line and glides.
//   each tap         flicksAt(): a short answer in the tap's direction, one
//                    bar long, so the room hears itself at once
//
// Every 32-bar cycle draws its own plan from the drummer's seed, so cycle 3
// is not cycle 1, and a cycle played again is the same. The room steers it:
// complexity = how often (busier = fewer rests, more small throws),
// energy = how deep (each step 10 %).
import { AXES } from '../shared/axes.js';
import { DRUM_FX as F, TRACKS } from './band.js';
import { rngFor, CYCLE } from './drummer.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (u) => u * u; // slow at first, most of the way in the last part

// --- the gestures ------------------------------------------------------------
// at(u) -> { macro name: { to, amt } }. A ride's u runs 0-1 over its bars.
// An accent's u is in bars from the start of its bar: 0-1 = the bar itself,
// 1-2 = the bar after (the tail).

export const RIDES = {
  dark: {
    name: 'Dark ride',
    len: 8,
    about: 'The top end closes slowly over 8 bars (the hats go dull), then snaps open on the downbeat.',
    at: (u) => ({ smooth: { to: 105, amt: 0.85 * ease(u) } }),
  },
  drive: {
    name: 'Drive ride',
    len: 8,
    about: 'The drive and crunch rise over 8 bars, then drop back on the downbeat.',
    at: (u) => ({ grit: { to: 115, amt: 0.7 * u } }),
  },
  sink: {
    name: 'Low sink',
    len: 4,
    about: 'The low-pass closes over 4 bars (the drums sink under water), then snaps open on the downbeat.',
    at: (u) => ({ sweep: { to: 0, amt: 0.55 * ease(u) } }),
  },
  pump: {
    name: 'Pump swell',
    len: 4,
    about: 'The pump and the 50 Hz boom swell over 4 bars, then let go on the downbeat.',
    at: (u) => ({ push: { to: 100, amt: 0.7 * u } }),
  },
  // --- melodic techno: halls and long ramps (raise the reverb, then cut) ---
  wash: {
    name: 'Room wash',
    len: 4,
    about: 'The reverb swells over 4 bars, then cuts dry on the downbeat.',
    at: (u) => ({ room: { to: 127, amt: 0.55 * ease(u) } }),
  },
  opening: {
    name: 'Slow opening',
    len: 8,
    about: 'The low-pass closes over the first bar of the block, then opens slowly over the other 7.',
    at: (u) => ({ sweep: { to: 0, amt: 0.55 * Math.min(1, u * 8) * (1 - u) } }),
  },
  shimmer: {
    name: 'Shimmer',
    len: 8,
    about: 'The chorus swells and the hits soften toward the middle of the block, and come back by its end. No snap.',
    at: (u) => ({ calm: { to: 110, amt: 0.7 * Math.sin(Math.PI * u) } }),
  },
  echo: {
    name: 'Echo ride',
    len: 8,
    about: 'The ping-pong echo grows over 8 bars, then cuts on the downbeat.',
    at: (u) => ({ throw: { to: 110, amt: 0.6 * u } }),
  },
  // --- house: the DJ's filter ---
  djclose: {
    name: 'DJ filter',
    len: 8,
    about: 'The low-pass closes over 8 bars, like a DJ turning the filter down, then snaps open on the downbeat.',
    at: (u) => ({ sweep: { to: 0, amt: 0.7 * ease(u) } }),
  },
  hold: {
    name: 'Low cut hold',
    len: 4,
    about: 'The lows are cut at once and held for 4 bars (the kick is thin), then released on the downbeat.',
    at: (u) => ({ sweep: { to: 127, amt: 0.5 * Math.min(1, u * 16) } }),
  },
  chop: {
    name: 'Filter chops',
    len: 2,
    about: 'For the last 2 bars the low-pass cuts in on beats 2 and 4 and lets go on 1 and 3, like a DJ playing the isolator.',
    at: (u) => (Math.floor(clamp01(u) * 8 - 1e-9) % 2 === 1 ? { sweep: { to: 0, amt: 0.6 } } : {}),
  },
  // --- breaks: the telephone ---
  telephone: {
    name: 'Telephone',
    len: 1,
    about: 'For the last bar the drums sound like a telephone (no lows, no top), cut in at once and gone on the downbeat.',
    at: () => ({ sweep: { to: 127, amt: 0.6 }, smooth: { to: 127, amt: 0.9 } }),
  },
  lift: {
    name: 'Filter lift',
    len: 2,
    about: 'The high-pass rises over the last 2 bars of the 8 (the kick thins but keeps the pulse), then the full kick is back on the downbeat.',
    at: (u) => ({ sweep: { to: 127, amt: 0.5 * u } }),
  },
};

export const ACCENTS = {
  throw: {
    name: 'Echo throw',
    about: 'The last beat of the bar is thrown into the ping-pong echo; the echo rings out over the first half of the next bar.',
    at: (u) => (u >= 0.75 && u < 1 ? { throw: { to: 127, amt: 0.9 } } : u >= 1 && u < 1.5 ? { throw: { to: 127, amt: 0.9 * (1 - (u - 1) * 2) } } : {}),
  },
  stutter: {
    name: 'Stutter flick',
    about: 'The last eighth of the bar stutters.',
    at: (u) => (u >= 0.875 && u < 1 ? { stutter: { to: 127, amt: 0.6 } } : {}),
  },
  roomthrow: {
    name: 'Room throw',
    about: 'The last beat of the bar (the clap or the snare) is thrown into the reverb, which dries up over the first half of the next bar.',
    at: (u) => (u >= 0.75 && u < 1 ? { room: { to: 127, amt: 0.6 } } : u >= 1 && u < 1.5 ? { room: { to: 127, amt: 0.6 * (1 - (u - 1) * 2) } } : {}),
  },
  crush: {
    name: 'Crush',
    about: 'The second half of the bar is driven and bit-crushed, clean again on the downbeat.',
    at: (u) => (u >= 0.5 && u < 1 ? { grit: { to: 127, amt: 0.8 } } : {}),
  },
  turnroom: {
    name: 'Turn: room',
    about: 'The cycle\'s last beat goes into the reverb, and the first kick of the new cycle lands in it; the reverb dries up over that bar.',
    at: (u) => (u >= 0.75 && u < 1 ? { room: { to: 127, amt: 0.6 } } : u >= 1 && u < 2 ? { room: { to: 127, amt: 0.6 * (2 - u) } } : {}),
  },
  turnstutter: {
    name: 'Turn: stutter',
    about: 'The cycle\'s last beat stutters, and the first hit of the new cycle lands in a little room.',
    at: (u) => (u >= 0.75 && u < 1 ? { stutter: { to: 127, amt: 0.8 } } : u >= 1 && u < 2 ? { room: { to: 127, amt: 0.4 * (2 - u) } } : {}),
  },
  turn: {
    name: 'Turn: throw and room',
    about: 'The cycle\'s last bar (the kick is out): its last beat is thrown into the echo, and the first kick of the new cycle lands in the room, which dries up over that bar.',
    at: (u) => ({
      ...(u >= 0.75 && u < 1 ? { throw: { to: 127, amt: 0.9 } } : {}),
      ...(u >= 1 && u < 2 ? { room: { to: 127, amt: 0.6 * (2 - u) }, throw: { to: 127, amt: 0.9 * clamp01(1 - (u - 1) * 2) } } : {}),
    }),
  },
};

// --- genre -> variation -> moves ----------------------------------------------
// (his words 2026-12-12: "Genre defines variation, and then moves are defined
// by the chosen variation.") A genre sets the vocabulary: how its phrases
// end, how its cycle turns, how often it rests. Each variation picks its own
// rides from that vocabulary, and may change a genre setting.
//   rides   the pool for blocks 1-3 (bars 1-24); an id listed twice is
//           picked twice as often
//   last    the pool for the block that ends on the turn (bar 32). Left out:
//           the rides without the ones that thin the lows or play with the
//           last bars (the kick is often out there already)
//   phrase  accents for the big-fill bars (8, 16, 24), null = none this time
//   small   the lighter accent that now and then lands on a small-fill bar
//   turn    the accent of bar 32
//   rest    added to the chance that a block rests (0.2; the first block 0.5)
// From the research (docs/crowd-fx.md lists the sources' findings):
const GENRE = {
  // dry and straight: slow rides and sudden cuts, no risers; the echo for the
  // phrase ends, the room only for the first kick after the turn
  techno: { phrase: ['throw', 'throw', 'stutter', null], small: 'throw', turn: 'turn', rest: 0 },
  // halls and long ramps: the reverb raised and cut, small fills, no stutter
  melodic: { phrase: ['throw', 'roomthrow', null, null], small: 'throw', turn: 'turnroom', rest: 0.05 },
  // the DJ's filter and a reverb throw on the last clap of the phrase
  house: { phrase: ['roomthrow', 'throw', null], small: 'throw', turn: 'turnroom', rest: 0.05 },
  // edits: the stutter, the crush and the telephone; the snare thrown into the room
  breaks: { phrase: ['stutter', 'crush', 'roomthrow', 'throw'], small: 'stutter', turn: 'turnstutter', rest: 0 },
};
const NOT_LAST = ['lift', 'hold', 'chop', 'telephone'];
const V = (genre, rides, more = {}) => ({ genre, ...GENRE[genre], rides, last: [...new Set(rides.filter((id) => !NOT_LAST.includes(id)))], ...more });

export const HANDS = {
  // ---- techno
  berlin: V('techno', ['dark', 'lift', 'sink', 'drive', 'lift'], { last: ['dark', 'sink', 'drive', 'pump'] }), // warehouse: the filter and the drive
  minimal: V('techno', ['echo', 'dark', 'sink', 'echo'], { phrase: ['throw', 'throw', null, null], rest: 0.15 }), // few moves, echoes that grow
  rolling: V('techno', ['pump', 'lift', 'dark', 'pump', 'sink']), // the pump rolls
  hardgroove: V('techno', ['drive', 'pump', 'lift', 'chop'], { phrase: ['stutter', 'throw', 'stutter', null], turn: 'turnstutter' }), // funk: chops and stutters
  peak: V('techno', ['drive', 'lift', 'pump', 'drive', 'hold'], { phrase: ['stutter', 'throw', 'crush', null] }), // hard: drive and cut lows
  dub: V('techno', ['echo', 'wash', 'dark', 'sink', 'echo'], { phrase: ['throw', 'roomthrow', 'throw', null], turn: 'turnroom', rest: 0.1 }), // echoes and rooms
  // ---- melodic techno
  afterlife: V('melodic', ['wash', 'opening', 'lift', 'dark']), // the dark hall
  hypnotic: V('melodic', ['echo', 'dark', 'opening', 'echo'], { rest: 0.1 }), // echoes that build
  peakmelodic: V('melodic', ['pump', 'lift', 'wash', 'drive'], { phrase: ['throw', 'roomthrow', 'throw', null] }), // pumping toward the peak
  organic: V('melodic', ['shimmer', 'dark', 'opening', 'sink', 'shimmer'], { rest: 0.15 }), // soft, it breathes
  progtrance: V('melodic', ['lift', 'wash', 'opening', 'pump', 'lift']), // rising
  uplifting: V('melodic', ['wash', 'lift', 'pump', 'opening', 'wash']), // the big hall
  // ---- house
  classic: V('house', ['djclose', 'hold', 'opening', 'pump']), // Chicago: the filter
  deep: V('house', ['dark', 'opening', 'shimmer', 'sink'], { rest: 0.15 }), // dusky, few moves
  techhouse: V('house', ['hold', 'pump', 'chop', 'sink', 'chop'], { phrase: ['stutter', 'throw', 'roomthrow', null] }), // tight: chops and low cuts
  garage: V('house', ['chop', 'sink', 'shimmer', 'chop'], { phrase: ['stutter', 'throw', null], small: 'stutter' }), // skippy
  progressive: V('house', ['opening', 'lift', 'wash', 'djclose']), // long openings
  hardhouse: V('house', ['drive', 'hold', 'pump', 'lift'], { phrase: ['stutter', 'throw', 'crush', null], turn: 'turnstutter' }), // hard and bright
  // ---- breaks
  nuskool: V('breaks', ['lift', 'drive', 'telephone', 'pump']), // the UK backbone
  amen: V('breaks', ['telephone', 'sink', 'drive', 'telephone'], { phrase: ['stutter', 'crush', 'roomthrow', 'stutter'] }), // the break chops itself up
  bigbeat: V('breaks', ['drive', 'pump', 'lift', 'telephone', 'drive'], { phrase: ['crush', 'stutter', 'crush', 'throw'] }), // fat and dirty
  florida: V('breaks', ['pump', 'lift', 'sink', 'pump'], { phrase: ['throw', 'stutter', 'throw', null] }), // bouncy
  broken: V('breaks', ['dark', 'sink', 'echo', 'shimmer'], { phrase: ['throw', 'roomthrow', null], small: 'throw', turn: 'turnroom', rest: 0.1 }), // soft, broken up
  electro: V('breaks', ['drive', 'lift', 'telephone', 'hold'], { last: ['drive', 'pump', 'sink'], phrase: ['throw', 'crush', 'stutter', null] }), // bright and gritty
};

const lean = (crowd, id) => Math.max(-3, Math.min(3, Number(crowd?.[id]) || 0));

// How much the room wants each gesture (1 = as the program has it).
// (Tone pulls the filter moves only half as hard since 2026-12-22: Darker is
// heard in the drums, the notes and the scale first, tone.js.)
export function wish(crowd = null) {
  const [c, e, x, sp, t] = ['colour', 'energy', 'complexity', 'space', 'texture'].map((id) => lean(crowd, id));
  return {
    dark: 1.2 ** -c * 1.3 ** -t * 1.2 ** -e, // darker, smoother, calmer
    sink: 1.2 ** -c * 1.2 ** -e, // darker, calmer
    lift: 1.2 ** c, // lighter
    drive: 1.6 ** t * 1.2 ** e, // grittier, more intense
    pump: 1.6 ** e, // more intense
    djclose: 1.2 ** -c, // darker
    opening: 1.15 ** -c, // darker
    hold: 1.2 ** c, // lighter
    telephone: 1.3 ** c * 1.3 ** t, // lighter, grittier
    wash: 1.5 ** sp, // vaster
    echo: 1.5 ** sp, // vaster
    shimmer: 1.4 ** -e * 1.3 ** -t, // calmer, smoother
    chop: 1.5 ** x, // busier
    roomthrow: 1.4 ** sp, // vaster
    crush: 1.5 ** t, // grittier
    throw: 1.4 ** sp, // vaster
    stutter: 1.5 ** x, // busier
    none: 1.4 ** -sp * 1.3 ** -x, // intimate, simpler: the phrase end stays plain
  };
}

// One of ids (an id listed twice counts twice), by the room's wish; r = 0-1.
function pickBy(ids, w, r) {
  const ws = ids.map((id) => w[id ?? 'none'] ?? 1);
  let at = r * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) if ((at -= ws[i]) < 0) return ids[i];
  return ids[ids.length - 1];
}

// The plan of one cycle: { rides: [{ id, start, len }], accents: { bar: { id, depth } } }.
// Every random number is drawn whatever the room says, so the room moving in
// the middle of a cycle changes only what its own wishes decide.
export function gesturePlan(prog, cycle, seed, crowd = null) {
  const h = HANDS[prog];
  if (!h) return null;
  const rng = rngFor(seed, cycle, 17);
  const busy = lean(crowd, 'complexity');
  const space = lean(crowd, 'space');
  const w = wish(crowd);
  const far = Math.max(0.6, Math.min(1.35, 1 + 0.12 * space)); // vaster = deeper throws
  const rides = [];
  const accents = {};
  let before = null;
  for (let block = 0; block < 4; block++) {
    const [rRest, rPick, rAcc, rSmall] = [rng(), rng(), rng(), rng()];
    // a rest: the first block of a cycle rests half the time, the others 1 in 5
    const rest = clamp01((block === 0 ? 0.5 : 0.2) + (h.rest ?? 0) - 0.1 * busy);
    const pool = (block === 3 ? h.last : h.rides).filter((id) => id !== before);
    if (rRest >= rest && pool.length) {
      const id = pickBy(pool, w, rPick);
      const len = RIDES[id].len;
      rides.push({ id, start: block * 8 + 8 - len, len });
      before = id;
    } else before = null;
    // the phrase end: the big-fill bar of the block; the last one is the turn
    if (block === 3) accents[CYCLE - 1] = { id: h.turn ?? 'turn', depth: far };
    else {
      const id = pickBy(h.phrase, w, rAcc);
      if (id) accents[block * 8 + 7] = { id, depth: id === 'throw' || id === 'roomthrow' ? far : 1 };
    }
    // the small-fill bar (the 4th of the block): now and then a lighter throw
    if (h.small && rSmall < clamp01(0.25 + 0.08 * busy + 0.06 * space)) accents[block * 8 + 3] = { id: h.small, depth: h.small === 'throw' ? 0.65 * far : 0.65 };
  }
  return { rides, accents };
}

// The pulls at bar b (0-31) of a cycle, frac (0-1) into the bar:
// { names: [...], fx: { DRUMS: { macro: { to, amt } } } }, or null when no
// gesture plays.
export function gesturesAt(prog, { b = 0, frac = 0, cycle = 0, seed = 1, crowd = null } = {}) {
  const plan = gesturePlan(prog, cycle, seed, crowd);
  if (!plan) return null;
  const depth = Math.max(0.6, Math.min(1.3, 1 + 0.1 * lean(crowd, 'energy')));
  const pulls = {};
  const names = [];
  const add = (name, got, k = 1) => {
    let any = false;
    for (const [m, p] of Object.entries(got)) {
      const amt = clamp01(p.amt * k * depth);
      if (amt <= 0.005) continue;
      any = true;
      const macro = F[m];
      if (!pulls[macro] || amt > pulls[macro].amt) pulls[macro] = { to: p.to, amt };
    }
    if (any) names.push(name);
  };
  const f = clamp01(frac);
  for (const r of plan.rides) if (b >= r.start && b < r.start + r.len) add(RIDES[r.id].name, RIDES[r.id].at((b - r.start + f) / r.len));
  // this bar's accent, and the tail of the bar before (the last bar of the cycle before, on bar 1)
  const here = plan.accents[b];
  if (here) add(ACCENTS[here.id].name, ACCENTS[here.id].at(f), here.depth);
  const prev = b > 0 ? plan.accents[b - 1] : cycle > 0 ? gesturePlan(prog, cycle - 1, seed, crowd).accents[CYCLE - 1] : null;
  if (prev) add(ACCENTS[prev.id].name, ACCENTS[prev.id].at(1 + f), prev.depth);
  if (!names.length) return null;
  return { names, fx: { [TRACKS.drums]: pulls } };
}

// A cycle in words, for the log and for him: one line per gesture.
export function planWords(prog, cycle, seed, crowd = null) {
  const plan = gesturePlan(prog, cycle, seed, crowd);
  if (!plan) return [];
  const out = plan.rides.map((r) => ({ bar: r.start, text: `bars ${r.start + 1}-${r.start + r.len}: ${RIDES[r.id].name}` }));
  for (const [bar, a] of Object.entries(plan.accents)) out.push({ bar: Number(bar) + 0.5, text: `bar ${Number(bar) + 1}: ${ACCENTS[a.id].name}${a.depth < 0.9 && !a.id.startsWith('turn') ? ' (light)' : ''}` });
  return out.sort((x, y) => x.bar - y.bar).map((x) => x.text);
}

// --- where the sound rests -----------------------------------------------------
// The variation's sound (sounds.js soundAt: { macro: 0-127 }) leaned the
// room's way. Per step of the room (-3..3): [macro, per step up, per step
// down, lowest, highest]. Small on purpose: the room colours the sound, the
// gestures do the moving. The filter stays within 20 of clean, the room
// reverb (an 8 s tail) under 45, the stutter under 10.
const REST = {
  colour: [['sweep', 2.5, 2.5, 54, 74], ['smooth', 0, 6, 0, 45]], // lighter: a little high-pass; darker: a little low-pass and a duller top
  texture: [['grit', 12, 10, 0, 90], ['smooth', 0, 10, 0, 60]],
  space: [['room', 8, 4, 0, 45], ['throw', 6, 0, 0, 40]],
  energy: [['push', 10, 0, 0, 60], ['calm', 0, 12, 0, 40]],
  complexity: [['stutter', 3, 0, 0, 10]],
};

export function restLean(prog, sound, crowd = null) {
  if (!HANDS[prog] || !sound) return sound;
  const out = { ...sound };
  for (const [mood, rows] of Object.entries(REST)) {
    const n = lean(crowd, mood);
    if (!n) continue;
    for (const [m, up, down, lo, hi] of rows) {
      // a bipolar macro (the filter) moves both ways; a one-sided one only on its side
      const d = m === 'sweep' ? n * (n > 0 ? up : down) : n > 0 ? n * up : -n * down;
      if (!d) continue;
      const was = out[F[m]] ?? 0;
      // never past the limit, but a variation that already sits past it stays where it is
      out[F[m]] = Math.round(d > 0 ? Math.max(was, Math.min(hi, was + d)) : Math.min(was, Math.max(lo, was + d)));
    }
  }
  return out;
}

// --- the answer to a tap -------------------------------------------------------
// Each tap on a phone is heard at once as a short pull in its direction: full
// for half a bar, gone after one. (The lasting change comes with the next
// 8-bar line.) Intimate and Simpler dry the drums for that bar, so they are
// only heard when there is echo, room or stutter to take away.
const FLICK = {
  colour: { 1: { sweep: { to: 127, amt: 0.18 } }, [-1]: { sweep: { to: 0, amt: 0.2 } } },
  energy: { 1: { push: { to: 127, amt: 0.5 } }, [-1]: { calm: { to: 127, amt: 0.5 } } },
  texture: { 1: { grit: { to: 127, amt: 0.45 } }, [-1]: { smooth: { to: 127, amt: 0.5 } } },
  space: { 1: { throw: { to: 127, amt: 0.5 } }, [-1]: { room: { to: 0, amt: 1 }, throw: { to: 0, amt: 1 } } },
  complexity: { 1: { stutter: { to: 127, amt: 0.5 } }, [-1]: { stutter: { to: 0, amt: 1 }, throw: { to: 0, amt: 1 } } },
};
export const FLICK_BARS = 1;
const FLICK_NAME = Object.fromEntries(AXES.map((a) => [a.id, [a.low, a.high]])); // the phones' words

// flicks: { mood: { dir: 1 | -1, age } } with age in bars since the tap.
// Returns { names, pulls: { macro: { to, amt } } } or null.
export function flicksAt(flicks = {}) {
  const pulls = {};
  const names = [];
  for (const [mood, fl] of Object.entries(flicks)) {
    const shape = FLICK[mood]?.[fl?.dir];
    if (!shape || !(fl.age >= 0) || fl.age >= FLICK_BARS) continue;
    const env = fl.age < FLICK_BARS / 2 ? 1 : 2 * (1 - fl.age / FLICK_BARS);
    for (const [m, p] of Object.entries(shape)) {
      const amt = clamp01(p.amt * env * (fl.gain ?? 1));
      if (amt <= 0.005) continue;
      if (!pulls[F[m]] || amt > pulls[F[m]].amt) pulls[F[m]] = { to: p.to, amt };
    }
    names.push(`the room: ${FLICK_NAME[mood][fl.dir > 0 ? 1 : 0]}`);
  }
  return names.length ? { names, pulls } : null;
}
