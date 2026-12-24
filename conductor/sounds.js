// The drums' own sound per variation (his ask 2026-12-11: "the genres and
// the variations would want different settings of these macros, and you
// modulate them as you move through different drum changes ... and then the
// user is affecting what you're modulating").
//
// For every program on the genre and variation rows this sets the drums'
// Crowd FX macros 1-8 (the front of the drums' own Crowd FX rack):
//   base  where each macro sits when the variation starts (0-127; a macro
//         not named sits clean: 64 for the filter, 0 for the rest)
//   arc   where a macro gets to by the last 8-bar block of the 32-bar
//         cycle. It climbs one step per block (0, 1/3, 2/3, all the way), so
//         each new block of the drums is heard in the effects too; the next
//         cycle starts back at base.
// The bridge glides every change (crowd-fx.js), so a new variation or block
// eases in over a few seconds. The crowd moves each macro from here: 4 taps
// one way take it all the way to its end, whatever the sound has it at. The
// moves (band.js) pull on top for their few bars, and his hand wins.
//
//   1 sweep    Colour Filter: 64 clean, below = low-pass, above = high-pass
//   2 calm     chorus + softer hits      3 smooth    top end rolled down
//   4 push     tremolo pump + 50 Hz boom 5 grit      drive + bitcrusher
//   6 stutter  Beat Repeat chance        7 room      reverb + dotted echo
//   8 throw    3/16 ping-pong delay
import { DRUM_FX as F } from './band.js';
import { GENRES } from './programs.js';
import { CYCLE } from './drummer.js';

export const CLEAN = { [F.sweep]: 64, [F.calm]: 0, [F.smooth]: 0, [F.push]: 0, [F.grit]: 0, [F.stutter]: 0, [F.room]: 0, [F.throw]: 0 };

const v = (o) => Object.fromEntries(Object.entries(o).map(([k, x]) => [F[k], x]));
const S = (base, arc = {}) => ({ base: v(base), arc: v(arc) });

export const SOUNDS = {
  // Techno: dry and driven
  berlin: S({ grit: 30, room: 12 }, { grit: 45, sweep: 74 }), // warehouse grit, opening up
  minimal: S({ smooth: 30, throw: 20, room: 15 }, { throw: 45 }), // soft top, echoes growing
  rolling: S({ push: 25, grit: 15 }, { push: 50, room: 30 }), // the pump rolls harder
  hardgroove: S({ grit: 40, push: 20 }, { stutter: 20 }), // crunchy, starts to stutter
  peak: S({ grit: 55, push: 35 }, { grit: 75, sweep: 72 }), // hard: drive to the top
  dub: S({ room: 45, throw: 35, smooth: 40, sweep: 54 }, { throw: 65 }), // dark, deep echoes
  // Melodic techno: halls and shimmer
  afterlife: S({ room: 35, calm: 25, sweep: 58 }, { room: 60, throw: 20 }), // dark hall, widening
  hypnotic: S({ throw: 30, room: 25 }, { throw: 55 }), // echoes that build
  peakmelodic: S({ push: 25, room: 25 }, { push: 50, sweep: 72 }), // pumping toward the peak
  organic: S({ calm: 35, smooth: 30, room: 30 }, { calm: 55 }), // soft and shimmering
  progtrance: S({ room: 30, throw: 20, push: 15 }, { sweep: 76, room: 50 }), // rising, brighter
  uplifting: S({ room: 40, calm: 20, push: 20 }, { room: 65, sweep: 76 }), // big hall, lifting
  // House: warm rooms
  classic: S({ room: 20, calm: 15 }, { push: 20 }), // warm, a little pump later
  deep: S({ smooth: 40, room: 30, sweep: 56 }, { throw: 20 }), // soft and dusky
  techhouse: S({ push: 25, grit: 15 }, { push: 45, stutter: 15 }), // tight pump, a few stutters
  garage: S({ room: 15, throw: 15, calm: 10 }, { stutter: 15 }), // light, skippy
  progressive: S({ room: 30, throw: 20 }, { sweep: 74, room: 50 }), // opening up
  hardhouse: S({ grit: 35, push: 30 }, { grit: 50, sweep: 72 }), // hard and bright
  // Breaks: crunch and squash
  nuskool: S({ grit: 25, push: 20 }, { throw: 20 }), // crunchy, throws later
  amen: S({ grit: 20, room: 15 }, { stutter: 25 }), // the break chops itself up
  bigbeat: S({ grit: 45, push: 30 }, { grit: 65 }), // fat and dirty
  florida: S({ push: 30, room: 15 }, { throw: 20 }), // bouncy
  broken: S({ smooth: 25, throw: 25 }, { stutter: 20 }), // soft, broken up
  electro: S({ grit: 35, throw: 15, sweep: 70 }, { grit: 55 }), // bright and gritty
};

// The macros for a program at bar b of its cycle (0-31): { macro: 0-127 }
// for all eight. "Yours" and programs with no sound: null (the config's
// home stays).
export function soundAt(prog, b = 0) {
  const s = SOUNDS[prog];
  if (!s) return null;
  const block = Math.max(0, Math.min(3, Math.floor((((b % CYCLE) + CYCLE) % CYCLE) / 8)));
  const k = block / 3;
  const out = { ...CLEAN, ...s.base };
  for (const [m, to] of Object.entries(s.arc)) out[m] = Math.round(out[m] + (to - out[m]) * k);
  return out;
}

// Every program on the rows has a sound (the test checks it).
export const ROW_PROGRAMS = GENRES.flatMap((g) => g.programs);
