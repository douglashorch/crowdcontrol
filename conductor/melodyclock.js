// The melody on the drums (his call 2026-12-22: "use only the drums for now",
// "you need to know what you're cutting off when you cut it off"). The Crowd
// Melody devices step once for every hit of one drum lane. Here each bar is
// planned with the exact hits of every lane that will run in it:
//   - each part sits on the lane that keeps most of its notes in place
//     (the bass on the kick where its line fits there);
//   - a lane about to go quiet, or to play another rhythm, is left on that
//     same bar line for the best lane that still runs;
//   - the phrase is written again for the new lane's hits, so it keeps its
//     4 bars and its chords: a note plays where it is written (at most a 16th
//     off) or it rests. A sparse lane thins the melody out; it never moves
//     the notes into another tune (his report 2026-12-22: "every time you're
//     switching clocks you're actually changing the entire melody too").
//
// The device counts hits and cannot be told where it is, so a move sets its
// count by the loop length: with Steps 1 the bar's first hit plays column 1
// and the count is 0 again; before the second hit it gets its real length
// and its grid, one column early (the bar's first note is the LAST column).
import { laneGrid, stepsOf } from '../shared/chronology.js';
import { DRUM_PARTS, LANE_LETTERS } from '../shared/live.js';

const PULSE = 3; // ticks in a 1/32 note (96 a bar)
const COLS = 32;
const NEAR = 2; // a note may move this far (1/32s) and still be the same tune
const STICK = 0.25; // another lane must be this much better before a part moves by choice
export const PARKED = 'A'; // a Hub letter nothing sends on: a resting part keeps its notes in view and does not play
export const letterClock = (letter) => letter.charCodeAt(0) - 64;

// The lanes that run in a bar: { letter: { hits: [1/32s from the downbeat], sure } }.
// sure = every hit comes (Trigger 100). target = what goes to Live (Main Clock 1/32).
// before / live = the last bar's plan and what Live really held: a lane that
// Live has muted against the plan (his hand, a Selfie) is not used.
export function laneHitsAt(target, { before = null, live = null, drifting = new Set() } = {}) {
  const out = {};
  for (const p of DRUM_PARTS) {
    if (target[`main.${p}`] !== '1/32' || (target[`reset.${p}`] ?? 'bar') !== 'bar') continue;
    for (let l = 1; l <= 4; l++) {
      const letter = LANE_LETTERS[p][l - 1];
      const fills = target[`fills.${p}.${l}`];
      if (target[`mute.${p}.${l}`] !== false || !fills || drifting.has(letter)) continue;
      if (before && live && before[`mute.${p}.${l}`] === false && live[`mute.${p}.${l}`] === true) continue;
      const steps = target[`steps.${p}.${l}`] ?? stepsOf({ steps: target[`steps.${p}`] ?? 8 }, p, l);
      const shift = target['shiftall.drums'] ?? target[`shift.${p}.${l}`] ?? 0;
      const grid = laneGrid({ steps, fills, shift, clock: target[`clock.${p}.${l}`] ?? 1 }, COLS);
      const hits = [...grid].flatMap((c, i) => (c === 'x' ? [i] : []));
      if (hits.length >= 2 && hits.length <= 16) out[letter] = { hits, sure: (target[`trig.${p}`] ?? 100) >= 100 };
    }
  }
  return out;
}

// One bar (8 eighth-note columns) on a lane's hits: each note on its own hit,
// or one at most NEAR away, the closest note first; the others rest.
// { cols, exact, moved, notes }
export function fitBar(bar, hits) {
  const cols = new Array(hits.length).fill(0);
  let exact = 0;
  let moved = 0;
  const notes = bar.flatMap((mask, e) => {
    if (!mask) return [];
    const at = e * 4;
    const slot = hits.reduce((best, h, i) => (Math.abs(h - at) < Math.abs(hits[best] - at) ? i : best), 0);
    return [{ mask, e, slot, off: Math.abs(hits[slot] - at) }];
  });
  for (const n of [...notes].sort((a, b) => a.off - b.off || a.e - b.e)) {
    if (n.off > NEAR || cols[n.slot]) continue; // too far, or taken by a note that sits closer
    cols[n.slot] = n.mask;
    if (n.off === 0) exact += 1;
    else moved += 1;
  }
  return { cols, exact, moved, notes: notes.length };
}
const barOf = (masks, bar) => masks.slice(((((bar - 1) % 4) + 4) % 4) * 8).slice(0, 8);
// bars that fit the device's 32 columns: 4, 2 or 1
export const pageBars = (n) => (n <= 8 ? 4 : n <= 16 ? 2 : 1);

// How well a 4-bar phrase sits on a lane, 0..1 and a little more.
export function score(part, masks, letter, lane) {
  let [good, all] = [0, 0];
  for (let b = 1; b <= 4; b++) {
    const f = fitBar(barOf(masks, b), lane.hits);
    good += f.exact + f.moved * 0.4;
    all += f.notes;
  }
  const s = all ? good / all : 0.5;
  return s - (pageBars(lane.hits.length) < 4 ? 0.1 : 0) - (lane.sure ? 0 : 0.6) + (part === 'bass' && letter === LANE_LETTERS.kick[0] ? 0.15 : 0);
}

export class MelodyClock {
  constructor() {
    this.reset();
  }

  // The devices' count is unknown from here: the next bar sets it again.
  reset() {
    this.parts = {}; // part -> { letter, sig, from (the bar its count began), sent, gate }
    this.last = null; // the last bar planned
    this.lost = false;
    this.active = false;
  }

  // Hits went missing (a fill cut the lanes off): count again next bar.
  lose() {
    this.lost = true;
  }

  // One bar. music = { part: { masks (32 eighths), gate, shape } }: shape =
  // the part's line even while it rests. Returns { now: [msgs], later:
  // [{ tick, msg }], notes }: now = before the bar's first hit.
  // own = { part: letter }: each part's own lane (melodylanes.js) instead of
  // the best drum lane; then m.cols(bar, hits) gives a bar's columns itself.
  bar(bar, music, lanes, own = null) {
    const out = { now: [], later: [], notes: [] };
    const again = this.lost || this.last !== bar - 1;
    this.last = bar;
    this.lost = false;
    this.active = true;
    const names = Object.keys(lanes);
    for (const [part, m] of Object.entries(music)) {
      const was = this.parts[part];
      if (!names.length) {
        if (was?.letter) out.notes.push(`${part} rests: no drum lane runs`);
        this.parts[part] = { letter: null };
        continue;
      }
      if (own && m.rest) {
        // its turn is over: the grid stays as it is written, the clock is parked
        // (his report 2026-12-23: "they appear and disappear kind of at random")
        const { hits } = lanes[own[part]];
        const cols = [];
        for (let b = 1; b <= pageBars(hits.length); b++) cols.push(...m.cols(b, hits));
        const masks = [...cols, ...new Array(COLS - cols.length).fill(0)];
        if (again || !was?.rest || was.sent !== `${masks}`) out.now.push({ type: 'melody', part, masks, steps: cols.length, clock: letterClock(PARKED), rest: true });
        this.parts[part] = { letter: null, rest: true, sent: `${masks}` };
        continue;
      }
      const shape = m.shape ?? m.masks;
      let letter = own?.[part];
      if (!letter) {
        const rated = names.map((x) => [x, score(part, shape, x, lanes[x])]);
        let best;
        [letter, best] = rated.reduce((a, b) => (b[1] > a[1] ? b : a));
        const stay = rated.find(([x]) => x === was?.letter);
        if (stay && stay[1] >= best - STICK) [letter, best] = stay;
      }
      const { hits, sure } = lanes[letter];
      const sig = `${letter}:${hits}`;
      const n = hits.length;
      const page = pageBars(n);
      const sync = again || was?.sig !== sig || !sure || (!!own && (bar - 1) % 8 === 0); // an unsure lane can lose hits: count again every bar
      const s = sync ? { letter, sig, from: bar } : was;
      this.parts[part] = s;
      const start = s.from + Math.floor((bar - s.from) / page) * page; // the first bar of the page
      const cols = [];
      for (let b = 0; b < page; b++) cols.push(...(m.cols ? m.cols(start + b, hits) : fitBar(barOf(m.masks, start + b), hits).cols));
      const steps = cols.length;
      const pad = (list) => [...list, ...new Array(COLS - list.length).fill(0)];
      const masks = pad([...cols.slice(1), cols[0]]); // one column early (see above)
      const gate = m.gate ? Math.max(10, Math.min(400, Math.round((m.gate * n) / (m.res ?? 8)))) : null; // written as % of an 8th (m.res = 16: of a 16th); the device counts from hit to hit
      const msg = { type: 'melody', part, masks, steps, clock: letterClock(letter), ...(gate ? { gate } : {}) };
      const key = `${masks}|${gate}`;
      if (sync) {
        out.now.push({ ...msg, masks: pad(cols), steps: 1 }); // Steps 1: only column 1 plays; the rest stays in view
        out.later.push({ tick: Math.floor(((hits[0] + (hits[1] ?? 32)) / 2) * PULSE), msg });
        if (was?.letter !== letter) out.notes.push(`${part} ${was?.letter ? `${was.letter} -> ` : 'on '}${letter} (${n} hits a bar)`);
      } else if (key !== s.sent) out.now.push(msg);
      s.sent = key;
    }
    return out;
  }
}
