// Chronology's Main Clock stays on 1/32 (his call 2026-12-22): every pattern
// is written in 16ths or 32nds, and half-time, 8ths and quarters come from
// each lane's own Clock. A Selfie he saves at 1/32 and the drummer's patterns
// then count the same way. Only the triplet (1/12, 1/24) and quintuplet
// (1/20) spices leave it: 32 does not divide by 3 or 5.
//
// The drummer goes on thinking in 16ths; this turns one bar's knobs into
// what goes out to Live:
//   - Main Clock 1/16 -> 1/32, each lane's Clock doubled (the same pattern
//     and the same swing);
//   - SWING ON ONE GRID: Chronology delays every second step of a LANE. A
//     lane that steps in 8ths then puts its offbeats late while the kick is on
//     time (two drums a little apart). So with swing a lane steps in 16ths
//     where it can: the 8ths stay on the beat and only the 16ths between them
//     lean. Where it cannot, that drum plays the bar straight;
//   - LOCKED SHIFT: a drum whose lane Shifts are driven by a macro in Live
//     (his V4 racks: "Shift Kick" on the top rack moves all sixteen lanes)
//     cannot be shifted lane by lane. Then all those drums share one Shift:
//     the one that keeps the most of the groove exact, the floor, the clap
//     and the hats first. A lane that cannot play its own pattern there rests
//     (a wrong hit is worse than none).
import { laneGrid, laneSteps } from '../shared/chronology.js';
import { DRUM_PARTS } from '../shared/live.js';

export const HOME_CLOCK = '1/32';
// what to keep first when not every lane fits (the lanes: shared/kit.js):
// kick 1 = the floor, snare 2 = the clap, 1 = the snare, 3 = the rim (dub's
// backbeat), the hats, and the crash that marks a new section
const WEIGHT = { kick: [40, 8, 3, 4], snare: [20, 30, 6, 1], cymbals: [10, 12, 6, 14], perc: [3, 4, 2, 2] };

const perBar = (main) => Number(String(main).split('/')[1] ?? 16);
const lanesOf = (t, p) => [1, 2, 3, 4].map((l) => ({ l, on: t[`mute.${p}.${l}`] !== true && t[`hub.${p}.${l}`] !== false, clock: t[`clock.${p}.${l}`], fills: t[`fills.${p}.${l}`], shift: t[`shift.${p}.${l}`] ?? 0, steps: t[`steps.${p}.${l}`] ?? laneSteps(p, l, t[`steps.${p}`] ?? 8) }));

// How many Main Clock pulses decide whether two settings sound the same.
function span(reset, n, steps) {
  if (reset === 'bar') return n;
  if (typeof reset === 'number') return Math.max(1, Math.round((reset * n) / 4));
  return n * steps * 2; // never restarts: long enough for the lanes' own cycles
}

const optionCache = new Map();
// grid -> { clock, fills } for a lane at these steps and this shift; `like`
// (the clock it had) wins when several settings play the same grid.
function setting(p, l, steps, shift, length, grid, like) {
  const key = `${p}|${l}|${steps}|${shift}|${length}`;
  let m = optionCache.get(key);
  if (!m) {
    m = new Map();
    const n = laneSteps(p, l, steps);
    for (let clock = 1; clock <= 16; clock++)
      for (let fills = 1; fills <= n; fills++) {
        const g = laneGrid({ steps: n, fills, shift, clock }, length);
        if (!m.has(g)) m.set(g, []);
        m.get(g).push({ clock, fills });
      }
    optionCache.set(key, m);
  }
  const all = m.get(grid);
  return all ? (all.find((o) => o.clock === like) ?? all[0]) : null;
}

// One drum: what each heard lane should play, counted in the new Main Clock.
function wanted(t, p) {
  const main = t[`main.${p}`] ?? '1/16';
  const k = main === '1/16' ? 2 : 1;
  const steps = t[`steps.${p}`] ?? 8;
  const reset = t[`reset.${p}`] ?? 'bar';
  const swung = (main === '1/16' || main === HOME_CLOCK) && !!t[`swing.${p}`];
  const n = perBar(main) * k;
  const length = span(reset, n, Math.max(...lanesOf(t, p).map((L) => L.steps)));
  const lanes = lanesOf(t, p).map((L) => {
    const g = laneGrid({ steps: L.steps, fills: L.fills, shift: L.shift, clock: L.clock }, Math.ceil(length / k));
    return { ...L, clock: swung ? 2 : L.clock * k, was: L.clock * k, grid: k === 2 ? [...g].map((c) => `${c}.`).join('').slice(0, length) : g };
  });
  return { main: k === 2 ? HOME_CLOCK : main, steps, length, lanes, swung };
}

// Would swing put an 8th late, or lean on 32nds? (a lane that does not step in 16ths and hits on a second step)
const leans = (w, lanes) => w.lanes.some((L) => lanes[L.l] && lanes[L.l].clock !== 2 && [...L.grid].some((c, i) => c === 'x' && Math.floor(i / lanes[L.l].clock) % 2));

// The best Steps for one drum at one shared shift (null = that lane keeps its own).
const fitCache = new Map();
function fitDrum(p, w, shift) {
  const heard = w.lanes.filter((L) => L.on);
  const id = `${p}|${w.swung}|${shift}|${w.steps}|${w.length}|${heard.map((L) => `${L.l}:${L.clock}:${L.shift}:${L.grid}`).join('|')}`;
  if (fitCache.has(id)) return fitCache.get(id);
  let best = null;
  for (const steps of [w.steps, 8, 7, 6, 5, 4, 3, 2, 1]) {
    const lanes = {};
    let score = 0;
    let full = true;
    for (const L of heard) {
      for (const s of shift === null ? [L.shift, 0, 1, 2, 3, 4, 5, 6, 7] : [shift]) {
        const o = setting(p, L.l, steps, s, w.length, L.grid, L.clock);
        if (!o) continue;
        lanes[L.l] = { ...o, shift: s };
        score += WEIGHT[p][L.l - 1] + (o.clock === L.clock ? 0.01 : 0); // the same clock = the same swing
        break;
      }
      if (!lanes[L.l]) full = false;
    }
    if (w.swung && !leans(w, lanes)) score += 0.9; // swing holds here: worth less than any lane
    if (!best || score > best.score) best = { steps, lanes, score, full };
    if (full && heard.every((L) => lanes[L.l].clock === L.clock)) break;
  }
  if (fitCache.size > 4000) fitCache.clear();
  fitCache.set(id, best);
  return best;
}

// Every lane on its own Steps and Shift (his racks since 2026-12-22): each
// keeps its pattern exactly; with swing it steps in 16ths where any Steps can.
function fitFree(p, w) {
  const lanes = {};
  for (const L of w.lanes.filter((x) => x.on)) {
    const tries = [L.steps, 8, 7, 6, 5, 4, 3, 2, 1].flatMap((steps) => [L.shift, 0, 1, 2, 3, 4, 5, 6, 7].map((shift) => ({ steps, shift })));
    let any = null;
    for (const t of tries) {
      const o = setting(p, L.l, t.steps, t.shift, w.length, L.grid, L.clock);
      if (!o) continue;
      any ??= { ...o, ...t };
      if (o.clock !== L.clock) continue;
      any = { ...o, ...t };
      break;
    }
    if (any) lanes[L.l] = any;
  }
  return { steps: w.steps, lanes };
}

// One bar's target -> what to send. locked = the drums whose lane Shifts a
// macro holds. Returns { target, rests: ['kick.2', ...], shift }.
export function toMainClock(target, { locked = [] } = {}) {
  const out = { ...target };
  const rests = [];
  const parts = DRUM_PARTS.filter((p) => `steps.${p}` in target && [1, 2, 3, 4].every((l) => `clock.${p}.${l}` in target && `fills.${p}.${l}` in target));
  const want = Object.fromEntries(parts.map((p) => [p, wanted(target, p)]));
  const gang = parts.filter((p) => locked.includes(p));
  let shift = null;
  if (gang.length) {
    let top = -1;
    for (let s = 0; s < 8; s++) {
      const score = gang.reduce((a, p) => a + fitDrum(p, want[p], s).score, 0);
      if (score > top) [top, shift] = [score, s];
    }
    out['shiftall.drums'] = shift;
  }
  for (const p of parts) {
    const w = want[p];
    const held = gang.includes(p);
    const fit = held ? fitDrum(p, w, shift) : fitFree(p, w);
    out[`main.${p}`] = w.main;
    out[`steps.${p}`] = fit.steps;
    if (w.swung && leans(w, fit.lanes)) out[`swing.${p}`] = 0;
    for (const L of w.lanes) {
      const o = fit.lanes[L.l];
      out[`steps.${p}.${L.l}`] = o?.steps ?? (held ? fit.steps : L.steps); // each lane's own Steps knob
      if (held) delete out[`shift.${p}.${L.l}`];
      if (o) {
        out[`clock.${p}.${L.l}`] = o.clock;
        out[`fills.${p}.${L.l}`] = o.fills;
        if (!held) out[`shift.${p}.${L.l}`] = o.shift;
      } else {
        out[`clock.${p}.${L.l}`] = Math.min(16, L.was);
        if (L.on) {
          out[`mute.${p}.${L.l}`] = true;
          rests.push(`${p}.${L.l}`);
        }
      }
    }
  }
  return { target: out, rests, shift };
}

// The other way, for "Yours": his drums read at 1/32 in the drummer's 16ths,
// when nothing he plays needs the 32nds. (Else they stay at 1/32.)
export function fromMainClock(v) {
  const out = { ...v };
  for (const p of DRUM_PARTS) {
    if (v[`main.${p}`] !== HOME_CLOCK) continue;
    const heard = lanesOf(v, p).filter((L) => v[`mute.${p}.${L.l}`] !== true && v[`hub.${p}.${L.l}`] !== false);
    if (heard.some((L) => (L.clock ?? 1) % 2)) continue;
    out[`main.${p}`] = '1/16';
    for (let l = 1; l <= 4; l++) out[`clock.${p}.${l}`] = Math.max(1, Math.round((v[`clock.${p}.${l}`] ?? 2) / 2));
  }
  return out;
}

