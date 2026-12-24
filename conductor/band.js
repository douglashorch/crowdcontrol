// The whole band in a move (his ask 2026-12-10: "the melodic transitions,
// the drum transitions, and the filter modulations all work together").
//
// While a move-row one-shot plays (moves.js, the drums), this says what the
// rest of the band does on the same bars:
//   trig: the Crowd Melody Trigger of lead / cine / bass (crowd-trigger.js)
//   fx:   the front macros of each track's Crowd FX rack (crowd-fx.js, the crowd
//         effect group he builds and maps; his ruling: moves turn ONLY the
//         crowd's macros, never his 1-10 and never the return tracks)
// Each entry is a pull: { to, amt } = from where the knob is (the room, or
// his hand) toward `to`, by `amt` (0 = not at all, 1 = all the way). When
// the move ends every knob goes back to the room (or to his setting).
//
// The macros, by the build sheet (docs/crowd-fx.md, his five categories):
// (the old Tone / Space plan for the synths was replaced by Crowd FX copies,
// see below). The drums
// have their own layout (their Crowd FX rack, built 2026-12-10):
// 1 Colour Filter (0 low-pass, 64 clean, 127 high-pass), 4 Energy Push
// (tremolo pump), 6 Stutter (Beat Repeat chance), 7 Room (reverb + echo).
// The moves use those four so every move is heard in the effects too.
// Every synth track: macros 1-7 of its own Crowd FX rack, LOW and SAWWAVE
// too (2026-12-23: he removed the outer macros that used to drive them).
//
// A breakdown strips the band to one of four textures, the next one every
// press, in this order: bass alone, melody alone, pads only, everything
// thinned (act.n = which breakdown press this is).

export const TEXTURES = [
  { id: 'bass', name: 'Bass alone' },
  { id: 'melody', name: 'Melody alone' },
  { id: 'pads', name: 'Pads only' },
  { id: 'strip', name: 'Strip down' },
];

// Every synth track has its own crowd effects (his ask 2026-12-23: "put your
// crowd control effects on each of the tracks so they can all be controlled
// individually"). cine = the CINEMATICS group: pads, ambience and effects are
// sparse, so they share one set.
export const TRACKS = { bass: 'BASS SYNTH', low: 'LOW', lead: 'SAWWAVE', acid: 'ACID SYNTH', keys: 'KEYS', cine: 'CINEMATICS', drums: 'DRUMS' };
// the drums' crowd macros the moves pull (sets/crowd-fx.json, DRUMS)
export const DRUM_FX = { sweep: 1, calm: 2, smooth: 3, push: 4, grit: 5, stutter: 6, room: 7, throw: 8 };
// the Crowd FX rack of every other track (the same seven on each)
export const RACK_FX = { colour: 1, calm: 2, push: 3, grit: 4, smooth: 5, motion: 6, space: 7 };
export const PART_FX = { bass: RACK_FX, low: RACK_FX, lead: RACK_FX, acid: RACK_FX, keys: RACK_FX, cine: RACK_FX };
// A move (Build, Drop, Breakdown, Fill) takes a whole group along.
const GROUP = { bass: ['bass', 'low'], lead: ['lead', 'acid', 'keys'], cine: ['cine'], drums: ['drums'] };
const SWEEP = DRUM_FX.sweep;
const PUSH = DRUM_FX.push;
const STUTTER = DRUM_FX.stutter;
const ROOM = DRUM_FX.room;
// the filter a move sweeps: the drums' Sweep, the others' Colour Filter
export const FILTER = (part) => (part === 'drums' ? SWEEP : PART_FX[part].colour);
// the echo a move throws into
export const ECHO = (part) => PART_FX[part].space;

export const textureOf = (n) => TEXTURES[(n >>> 0) % TEXTURES.length];

const clamp01 = (x) => Math.max(0, Math.min(1, x));

// act = the one-shot playing ({ id, k: its bar 0.., len, seed }), frac = how
// far into this bar (0-1). Returns { name, texture, trig, fx } or null.
export function bandAt(act, frac = 0) {
  if (!act) return null;
  const trig = {};
  const fx = {};
  // macro = a number (the drums), or a function of the part (FILTER, ECHO)
  const knob = (group, macro, to, amt) => {
    if (amt <= 0) return;
    for (const part of GROUP[group]) (fx[TRACKS[part]] ??= {})[typeof macro === 'function' ? macro(part) : macro] = { to, amt: clamp01(amt) };
  };
  const thin = (part, amt) => {
    if (amt > 0) trig[part] = { to: 0, amt: clamp01(amt) };
  };
  const t = act.k + clamp01(frac); // bars into the move
  let texture = null;

  switch (act.id) {
    case 'fill':
    case 'bigfill': {
      // the lead breathes out under the roll; its last note throws into the echo
      thin('lead', 0.35 * clamp01(t * 2));
      knob('lead', ECHO, 127, frac >= 0.75 ? 0.7 : 0);
      // the drums stutter under the roll's last beat (harder on a big fill)
      knob('drums', STUTTER, 127, frac >= 0.75 ? (act.id === 'bigfill' ? 1 : 0.7) : 0);
      break;
    }
    case 'build': {
      // everything rises to the crash: melodies fill in, filters open, the wash grows
      const p = clamp01(t / Math.max(1, act.len));
      trig.lead = { to: 100, amt: p };
      trig.cine = { to: 100, amt: p };
      // bass, lead and cine thin into high-pass like the drums
      for (const part of ['bass', 'lead', 'cine']) knob(part, FILTER, 127, 0.6 * p);
      knob('drums', SWEEP, 127, 0.7 * p); // the drums rise into high-pass
      knob('drums', ROOM, 127, 0.6 * p); // and into the room
      knob('drums', STUTTER, 127, clamp01((t - (act.len - 2)) / 2)); // the last 2 bars stutter harder and harder
      knob('lead', ECHO, 127, 0.6 * p);
      knob('cine', ECHO, 127, 0.7 * p);
      break;
    }
    case 'drop': {
      // two bars before the line the bass and drums sink into the low-pass; the impact opens it all
      if (act.k === 2) knob('drums', PUSH, 127, frac < 0.5 ? 0.7 : 0); // the impact's first half-bar hits harder
      if (act.k >= 2) break;
      const p = clamp01(t / 2);
      knob('bass', FILTER, 0, 0.9 * p);
      knob('drums', SWEEP, 0, 0.6 * p);
      if (act.k === 1) knob('drums', ROOM, 127, 0.7); // the last bar before the impact: the roll washes into the room
      thin('bass', p);
      knob('lead', ECHO, 127, 0.4 * p);
      break;
    }
    case 'breakdown': {
      // bars 1-4 strip down (in over the first bar), 5-8 the rise brings it back, 9-12 the top
      if (act.k >= 8) break;
      const a = act.k < 4 ? clamp01(t) : 1 - clamp01((t - 4) / 4);
      texture = textureOf(act.n ?? 0);
      const out = (part, k = 1) => {
        thin(part, a * k);
        knob(part, FILTER, 0, a * k);
      };
      knob('drums', SWEEP, 0, 0.5 * a);
      knob('drums', ROOM, 127, 0.6 * a); // the drums sink into a low-passed hall
      if (texture.id === 'bass') {
        out('lead');
        out('cine');
      } else if (texture.id === 'melody') {
        out('bass');
        knob('lead', ECHO, 127, 0.6 * a);
        knob('cine', ECHO, 127, 0.5 * a);
      } else if (texture.id === 'pads') {
        out('bass');
        out('lead');
        knob('cine', ECHO, 127, 0.7 * a);
      } else {
        for (const part of ['bass', 'lead', 'cine']) out(part, 0.5);
      }
      break;
    }
    case 'switch': {
      // the new cycle lands with a room throw on the drums that dies over its first bar
      if (act.k === 0) knob('drums', ROOM, 127, 0.7 * (1 - clamp01(frac)));
      break;
    }
    default:
      return null;
  }
  const name = texture ? `Breakdown: ${texture.name}` : act.id;
  return { name, texture: texture?.id ?? null, trig, fx };
}

// A pull applied to a value: from v toward to, by amt.
export const pull = (v, p) => (p ? v + (p.to - v) * p.amt : v);

// The genres' and variations' own settings of the drums' crowd macros live
// in sounds.js (his ask 2026-12-11); the crowd moves them from there. The
// moves pull on top.
export function fxPulls(band = null) {
  const fx = {};
  for (const [track, knobs] of Object.entries(band?.fx ?? {})) fx[track] = { ...knobs };
  return Object.keys(fx).length ? fx : null;
}
