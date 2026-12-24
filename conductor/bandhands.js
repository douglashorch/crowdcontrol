// THE BAND'S HANDS: every synth track plays its own crowd macros
// through the regular groove, the way gestures.js plays the drums' (his
// words 2026-12-12: "we've done this for all the melodic stuff as well,
// because all these things have to work together in the end").
//
// The same hierarchy: the drum GENRE sets each part's vocabulary, the drum
// VARIATION leans it, and the moves come from there. The parts work with the
// drums:
//   - one filter at a time: in a block where the drums ride their filter, no
//     part rides its own; and only one part rides its filter per block
//   - room: at most three of the six parts ride in one block, and never the
//     whole bass or the whole lead group: one of LOW and BASS SYNTH, two of
//     saw, acid and keys (2026-12-23: every track its own effects)
//   - a track he muted takes no ride away from the others
//   - a ride ends on the 8-bar line and is gone on the downbeat, as on the drums
// Only the crowd's macros (band.js, PART_FX), never his.
// Pull model as band.js: { track: { macro: { to, amt } } }.

import { PART_FX as FX, TRACKS } from './band.js';
import { rngFor, CYCLE } from './drummer.js';
import { HANDS, gesturePlan } from './gestures.js';

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (u) => u * u;
const lean = (crowd, id) => Math.max(-3, Math.min(3, Number(crowd?.[id]) || 0));
export const PARTS = ['bass', 'lead', 'cine', 'low', 'acid', 'keys'];
const NAME = { bass: 'Bass synth', low: 'Low', lead: 'Saw', acid: 'Acid', keys: 'Keys', cine: 'Cinematics' };
export const MAX_RIDING = 3;
const GROUP = { bass: 'bass', low: 'bass', lead: 'lead', acid: 'lead', keys: 'lead', cine: 'cine' };
const GROUP_MAX = { bass: 1, lead: 2, cine: 1 };
const isBass = (part) => GROUP[part] === 'bass';

// u = 0-1 through the ride. Macro names as band.js: colour (64 = clean,
// 0 = low-pass, 127 = high-pass), calm, push, grit, smooth, motion, space.
export const PART_RIDES = {
  veil: { name: 'veil', len: 8, about: 'The top end rolls off slowly, then is back on the downbeat.', at: (u) => ({ smooth: { to: 127, amt: 0.8 * ease(u) } }) },
  close: { name: 'filter close', len: 4, about: 'The low-pass closes over 4 bars, then snaps open.', at: (u) => ({ colour: { to: 0, amt: 0.5 * ease(u) } }) },
  open: { name: 'slow opening', len: 8, about: 'The low-pass closes over the first bar, then opens over the other 7.', at: (u) => ({ colour: { to: 0, amt: 0.5 * Math.min(1, u * 8) * (1 - u) } }) },
  thin: { name: 'thin out', len: 2, about: 'The high-pass thins the part over 2 bars; the full sound is back on the downbeat.', at: (u) => ({ colour: { to: 127, amt: 0.5 * u } }) },
  growl: { name: 'growl', len: 8, about: 'The drive rises over 8 bars, then drops back.', at: (u) => ({ grit: { to: 115, amt: 0.6 * u } }) },
  duck: { name: 'pump', len: 4, about: 'The part ducks under the kick more and more over 4 bars, then lets go.', at: (u) => ({ push: { to: 110, amt: 0.7 * u } }) },
  wobble: { name: 'wobble', len: 4, about: 'The 1/16 filter wobble grows over 4 bars, then stops.', at: (u) => ({ motion: { to: 110, amt: 0.6 * ease(u) } }) },
  echo: { name: 'echo ride', len: 8, about: 'The ping-pong echo grows over 8 bars, then cuts.', at: (u) => ({ space: { to: 115, amt: 0.7 * u } }) },
  shimmer: { name: 'shimmer', len: 8, about: 'The chorus swells toward the middle of the block and comes back by its end. No snap.', at: (u) => ({ calm: { to: 110, amt: 0.7 * Math.sin(Math.PI * u) } }) },
};
const COLOUR_RIDES = ['close', 'open', 'thin'];
// the drums' rides that play the drums' filter (gestures.js)
const DRUM_FILTER_RIDES = ['dark', 'sink', 'lift', 'opening', 'djclose', 'hold', 'chop', 'telephone'];

// u = 0-1 through the accent's bar, on to 2 for a tail.
export const PART_ACCENTS = {
  throw: { name: 'echo throw', about: 'The last beat of the bar goes into the echo; it rings out over the next half bar.', at: (u) => (u >= 0.75 && u < 1 ? { space: { to: 127, amt: 0.9 } } : u >= 1 && u < 1.5 ? { space: { to: 127, amt: 0.9 * (1 - (u - 1) * 2) } } : {}) },
  flutter: { name: 'wobble flick', about: 'The second half of the bar wobbles.', at: (u) => (u >= 0.5 && u < 1 ? { motion: { to: 127, amt: 0.7 } } : {}) },
  bite: { name: 'bite', about: 'The second half of the bar is driven.', at: (u) => (u >= 0.5 && u < 1 ? { grit: { to: 127, amt: 0.6 } } : {}) },
};

// --- genre -> variation -> moves ------------------------------------------------
// rides: each part's pool; phrase: its accents for bars 8/16/24 (null = none);
// turn: the lead's accent on bar 32 (null = none); rest: the chance a part rests in a block.
const GENRE = {
  // techno: the bass growls and closes to the sub, the lead is veiled and wobbles
  techno: { bass: ['growl', 'close', 'duck'], lead: ['veil', 'wobble', 'echo'], cine: ['veil', 'duck', 'close'], low: ['growl', 'duck'], acid: ['growl', 'close', 'wobble'], keys: ['veil', 'echo'], phrase: { bass: [null], lead: ['throw', null, null], cine: [null], low: [null], acid: ['flutter', null, null], keys: ['throw', null, null] }, turn: null, rest: 0.45 },
  // melodic techno: echoes and slow openings; the pads breathe
  melodic: { bass: ['duck', 'veil'], lead: ['echo', 'open', 'thin'], cine: ['open', 'shimmer', 'echo'], low: ['duck', 'veil'], acid: ['open', 'wobble', 'close'], keys: ['echo', 'shimmer', 'veil'], phrase: { bass: [null], lead: ['throw', 'throw', null], cine: ['throw', null, null], low: [null], acid: [null], keys: ['throw', null] }, turn: 'throw', rest: 0.35 },
  // house: everything pumps with the kick; the lead gets the DJ's filter
  house: { bass: ['duck', 'wobble', 'close'], lead: ['open', 'echo', 'wobble'], cine: ['shimmer', 'duck', 'open'], low: ['duck', 'veil'], acid: ['open', 'wobble', 'growl'], keys: ['echo', 'shimmer', 'duck'], phrase: { bass: [null], lead: ['throw', null], cine: [null], low: [null], acid: ['flutter', null, null], keys: ['throw', null, null] }, turn: 'throw', rest: 0.4 },
  // breaks: a growling, wobbling bass; the lead bites
  breaks: { bass: ['growl', 'wobble', 'close'], lead: ['growl', 'thin', 'echo'], cine: ['echo', 'veil', 'wobble'], low: ['growl', 'duck'], acid: ['growl', 'wobble', 'close'], keys: ['echo', 'thin', 'veil'], phrase: { bass: ['flutter', null, null], lead: ['throw', 'bite', null], cine: [null], low: [null], acid: ['bite', null, null], keys: ['throw', null, null] }, turn: null, rest: 0.4 },
};
// The variation's lean: rides added to a part's pool (so they are picked more
// often, or at all), and more or less rest.
const VARIATION = {
  berlin: { bass: ['growl'], lead: ['veil'] },
  minimal: { lead: ['echo'], rest: 0.15 },
  rolling: { bass: ['duck'], cine: ['duck'] },
  hardgroove: { bass: ['wobble'], lead: ['wobble'] },
  peak: { bass: ['growl'], lead: ['growl'] },
  dub: { lead: ['echo'], cine: ['echo'] },
  afterlife: { cine: ['open'], lead: ['echo'] },
  hypnotic: { lead: ['echo', 'wobble'] },
  peakmelodic: { bass: ['duck'], cine: ['duck'] },
  organic: { cine: ['shimmer'], rest: 0.1 },
  progtrance: { lead: ['thin'], cine: ['open'] },
  uplifting: { cine: ['echo'], lead: ['open'] },
  classic: { lead: ['open'], bass: ['duck'] },
  deep: { cine: ['shimmer'], bass: ['veil'], rest: 0.1 },
  techhouse: { bass: ['wobble'], lead: ['wobble'] },
  garage: { bass: ['wobble'], lead: ['thin'] },
  progressive: { lead: ['open'], cine: ['open'] },
  hardhouse: { bass: ['growl'], lead: ['growl'] },
  nuskool: { bass: ['growl'], lead: ['thin'] },
  amen: { bass: ['wobble'], lead: ['growl'] },
  bigbeat: { bass: ['growl'], lead: ['growl'], cine: ['duck'] },
  florida: { bass: ['duck'], lead: ['echo'] },
  broken: { cine: ['shimmer'], lead: ['echo'], rest: 0.1 },
  electro: { bass: ['wobble'], lead: ['wobble'], cine: ['wobble'] },
};

// What the three parts reach for under a drum program, or null (no hands).
export function bandHands(prog) {
  const g = GENRE[HANDS[prog]?.genre];
  if (!g) return null;
  const v = VARIATION[prog] ?? {};
  const has = (part, id) => Object.keys(PART_RIDES[id].at(0.5)).every((m) => FX[part][m] !== undefined);
  const out = { genre: HANDS[prog].genre, phrase: g.phrase, turn: g.turn, rest: g.rest + (v.rest ?? 0) };
  // the acid leans with the saw; the low end keeps its genre's moves
  for (const part of PARTS) out[part] = [...g[part], ...(v[part] ?? (part === 'acid' ? v.lead : null) ?? [])].filter((id) => has(part, id));
  return out;
}

// How much the room wants each gesture (1 = as the program has it).
export function partWish(crowd = null) {
  const [c, e, x, sp, t] = ['colour', 'energy', 'complexity', 'space', 'texture'].map((id) => lean(crowd, id));
  return {
    veil: 1.2 ** -c * 1.3 ** -t, // darker, smoother
    close: 1.2 ** -c, // darker
    open: 1.15 ** -c, // darker
    thin: 1.2 ** c, // lighter
    growl: 1.6 ** t * 1.2 ** e, // grittier, more intense
    duck: 1.6 ** e, // more intense
    wobble: 1.5 ** x, // busier
    echo: 1.5 ** sp, // vaster
    shimmer: 1.4 ** -e * 1.3 ** -t, // calmer, smoother
    throw: 1.4 ** sp,
    flutter: 1.5 ** x,
    bite: 1.5 ** t,
    none: 1.4 ** -sp * 1.3 ** -x,
  };
}
function pickBy(ids, w, r) {
  const ws = ids.map((id) => w[id ?? 'none'] ?? 1);
  let at = r * ws.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ids.length; i++) if ((at -= ws[i]) < 0) return ids[i];
  return ids[ids.length - 1];
}

// The plan of one cycle: { bass: { rides: [{ id, start, len }], accents: { bar: { id, depth } } }, lead, ... }.
// Every random number is drawn whatever the room says.
// silent = the parts he muted: no rides there, so the parts that sound get them.
export function partPlan(prog, cycle, seed, crowd = null, silent = []) {
  const h = bandHands(prog);
  if (!h) return null;
  const drums = gesturePlan(prog, cycle, seed, crowd);
  const rng = rngFor(seed, cycle, 23);
  const busy = lean(crowd, 'complexity');
  const w = partWish(crowd);
  const far = Math.max(0.6, Math.min(1.35, 1 + 0.12 * lean(crowd, 'space')));
  const plan = Object.fromEntries(PARTS.map((p) => [p, { rides: [], accents: {} }]));
  const before = {};
  for (let block = 0; block < 4; block++) {
    const draws = Object.fromEntries(PARTS.map((p) => [p, [rng(), rng(), rng()]]));
    const drumRide = drums.rides.find((r) => Math.floor(r.start / 8) === block)?.id;
    let filterTaken = DRUM_FILTER_RIDES.includes(drumRide);
    let riding = 0;
    const inGroup = {};
    // the part that chooses first changes from block to block
    for (let i = 0; i < PARTS.length; i++) {
      const part = PARTS[(i + block + cycle) % PARTS.length];
      const [rRest, rPick, rAcc] = draws[part];
      const rest = clamp01(h.rest + (block === 0 ? 0.15 : 0) - 0.08 * busy);
      const pool = h[part].filter((id) => id !== before[part] && !(filterTaken && COLOUR_RIDES.includes(id)) && !(block === 3 && id === 'thin'));
      const group = GROUP[part];
      if (rRest >= rest && riding < MAX_RIDING && (inGroup[group] ?? 0) < GROUP_MAX[group] && pool.length && !silent.includes(part)) {
        const id = pickBy(pool, w, rPick);
        const len = PART_RIDES[id].len;
        plan[part].rides.push({ id, start: block * 8 + 8 - len, len });
        before[part] = id;
        riding += 1;
        inGroup[group] = (inGroup[group] ?? 0) + 1;
        if (COLOUR_RIDES.includes(id)) filterTaken = true;
      } else before[part] = null;
      // the phrase end
      const bar = block * 8 + 7;
      if (block === 3) {
        if (part === 'lead' && h.turn) plan.lead.accents[CYCLE - 1] = { id: h.turn, depth: far };
      } else {
        const id = pickBy(h.phrase[part], w, rAcc);
        if (id) plan[part].accents[bar] = { id, depth: id === 'throw' ? far : 1 };
      }
    }
  }
  return plan;
}

// The pulls at this moment of the cycle: { names, fx: { track: { macro: { to, amt } } } } or null.
export function partsAt(prog, { b = 0, frac = 0, cycle = 0, seed = 1, crowd = null, silent = [] } = {}) {
  const plan = partPlan(prog, cycle, seed, crowd, silent);
  if (!plan) return null;
  const depth = Math.max(0.6, Math.min(1.3, 1 + 0.1 * lean(crowd, 'energy')));
  const f = clamp01(frac);
  const fx = {};
  const names = [];
  const prevPlan = b === 0 && cycle > 0 ? partPlan(prog, cycle - 1, seed, crowd, silent) : null;
  for (const part of PARTS) {
    const pulls = {};
    const add = (name, got, k = 1) => {
      let any = false;
      for (const [m, p] of Object.entries(got)) {
        const macro = FX[part][m];
        const amt = clamp01(p.amt * k * depth);
        if (macro === undefined || amt <= 0.005) continue;
        any = true;
        if (!pulls[macro] || amt > pulls[macro].amt) pulls[macro] = { to: p.to, amt };
      }
      if (any) names.push(`${NAME[part]} ${name}`);
    };
    for (const r of plan[part].rides) if (b >= r.start && b < r.start + r.len) add(PART_RIDES[r.id].name, PART_RIDES[r.id].at((b - r.start + f) / r.len));
    const here = plan[part].accents[b];
    if (here) add(PART_ACCENTS[here.id].name, PART_ACCENTS[here.id].at(f), here.depth);
    const prev = b > 0 ? plan[part].accents[b - 1] : prevPlan?.[part].accents[CYCLE - 1];
    if (prev) add(PART_ACCENTS[prev.id].name, PART_ACCENTS[prev.id].at(1 + f), prev.depth);
    if (Object.keys(pulls).length) fx[TRACKS[part]] = pulls;
  }
  return names.length ? { names, fx } : null;
}

export function partPlanWords(prog, cycle, seed, crowd = null) {
  const plan = partPlan(prog, cycle, seed, crowd);
  if (!plan) return [];
  const out = [];
  for (const part of PARTS) {
    for (const r of plan[part].rides) out.push({ bar: r.start, text: `bars ${r.start + 1}-${r.start + r.len}: ${NAME[part]} ${PART_RIDES[r.id].name}` });
    for (const [bar, a] of Object.entries(plan[part].accents)) out.push({ bar: Number(bar) + 0.5, text: `bar ${Number(bar) + 1}: ${NAME[part]} ${PART_ACCENTS[a.id].name}` });
  }
  return out.sort((x, y) => x.bar - y.bar).map((x) => x.text);
}

// --- the interpreter for the parts ------------------------------------------------
// Where each part's macros rest, leaned a little the room's way (as of the
// last 8-bar line). [macro, per step up, per step down, low limit, high limit];
// the bass leans less (the low end stays).
const REST = {
  colour: [['colour', 2.5, 2.5, 54, 74], ['smooth', 0, 4, 0, 45]],
  texture: [['grit', 10, 0, 0, 60], ['smooth', 0, 10, 0, 45]],
  space: [['space', 8, 0, 0, 45]],
  energy: [['push', 10, 0, 0, 50], ['calm', 0, 10, 0, 40]],
  complexity: [['motion', 6, 0, 0, 30]],
};
// Darker on the bass: no filter, more drive (his ask 2026-12-22: "the bass more pronounced and dark")
const BASS_COLOUR = [['colour', 2.5, 0, 54, 74], ['grit', 0, 12, 0, 45]];
const HOME = { colour: 64 };
const BASS_REST = { colour: [54, 74], space: [0, 20], motion: [0, 20] };
export function partRest(prog, crowd = null) {
  if (!bandHands(prog)) return null;
  const out = {};
  for (const part of PARTS) {
    const s = {};
    for (const [mood, rows] of Object.entries(REST)) {
      const n = lean(crowd, mood);
      if (!n) continue;
      for (const [m, up, down, lo0, hi0] of isBass(part) && mood === 'colour' ? BASS_COLOUR : rows) {
        const macro = FX[part][m];
        if (macro === undefined) continue;
        const [lo, hi] = (isBass(part) && BASS_REST[m]) || [lo0, hi0];
        const k = isBass(part) && BASS_REST[m] ? 0.5 : 1;
        const d = (m === 'colour' ? n * (n > 0 ? up : down) : n > 0 ? n * up : -n * down) * k;
        if (!d) continue;
        const was = s[macro] ?? HOME[m] ?? 0;
        s[macro] = Math.round(Math.max(lo, Math.min(hi, was + d)));
      }
    }
    if (Object.keys(s).length) out[TRACKS[part]] = s;
  }
  return Object.keys(out).length ? out : null;
}

// The quick answer to one tap, on every part (as flicksAt on the drums).
const FLICK = {
  colour: { 1: { colour: { to: 127, amt: 0.15 } }, [-1]: { colour: { to: 0, amt: 0.18 } } },
  energy: { 1: { push: { to: 127, amt: 0.5 } }, [-1]: { calm: { to: 127, amt: 0.5 } } },
  texture: { 1: { grit: { to: 127, amt: 0.45 } }, [-1]: { smooth: { to: 127, amt: 0.5 } } },
  space: { 1: { space: { to: 127, amt: 0.5 } }, [-1]: { space: { to: 0, amt: 1 } } },
  complexity: { 1: { motion: { to: 127, amt: 0.5 } }, [-1]: { motion: { to: 0, amt: 1 } } },
};
export function partFlicksAt(flicks = {}, bars = 1) {
  const fx = {};
  for (const [mood, fl] of Object.entries(flicks)) {
    const shape = FLICK[mood]?.[fl?.dir];
    if (!shape || !(fl.age >= 0) || fl.age >= bars) continue;
    const env = fl.age < bars / 2 ? 1 : 2 * (1 - fl.age / bars);
    for (const part of PARTS) for (const [m, p] of Object.entries(isBass(part) && mood === 'colour' && fl.dir < 0 ? { grit: { to: 127, amt: 0.3 } } : shape)) {
      const macro = FX[part][m];
      const amt = clamp01(p.amt * env * (fl.gain ?? 1) * (isBass(part) && (m === 'colour' || m === 'space') ? 0.5 : 1));
      if (macro === undefined || amt <= 0.005) continue;
      const pulls = (fx[TRACKS[part]] ??= {});
      if (!pulls[macro] || amt > pulls[macro].amt) pulls[macro] = { to: p.to, amt };
    }
  }
  return Object.keys(fx).length ? fx : null;
}
