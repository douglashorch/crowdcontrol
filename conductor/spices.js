// Spices: the drum lab ideas he kept (2026-12-03 verdicts: keep poly,
// necklace, clap in 3, rain; maybe triplets, quintuplets, swing), laid over
// whatever groove plays. Each takes over one drum (its Main Clock, Steps,
// Reset and lanes) and leaves the others alone. apply(knobs, { i, b })
// changes the knob state of the bar (drummer.js) and returns a short note.
import { compileDrum } from '../shared/chronology.js';

const lane = (d, l, v) => Object.assign(d.lanes[l], { clock: 1, fills: 1, shift: 0, on: true, ...v });
const quiet = (d, keep = []) => {
  for (let l = 1; l <= 4; l++) if (!keep.includes(l)) d.lanes[l].on = false;
};

export const SPICES = [
  {
    id: 'poly',
    name: 'Polymeter 7/5',
    color: 'green',
    about: 'The percussion runs in 7-step cycles (then 5) that never restart at the bar line: it slides against the 4/4 and lines up again every 7 (then 5) bars.',
    apply(k, { b }) {
      const d = k.perc;
      const n = b < 16 ? 7 : 5;
      Object.assign(d, { steps: n, reset: 'none', main: '1/16', trig: Math.min(d.trig, 85) });
      quiet(d);
      lane(d, 1, { fills: 3 });
      lane(d, 3, { fills: 2, shift: 3 });
      lane(d, 4, { fills: 1, clock: 2 });
      return `percussion in ${n}`;
    },
  },
  {
    id: 'necklace',
    name: 'Necklace',
    color: 'green',
    about: 'Two percussion lanes play the tresillo (3 of 8) and the cinquillo (5 of 8); every 2 bars one turns its Shift a step forward and the other a step back.',
    apply(k, { i }) {
      const d = k.perc;
      const turn = Math.floor(i / 2) % 8;
      Object.assign(d, { steps: 8, reset: 'bar', main: '1/16', trig: Math.max(d.trig, 90) });
      quiet(d);
      lane(d, 1, { fills: 3, shift: turn });
      lane(d, 3, { fills: 5, clock: 2, shift: (8 - turn) % 8 });
      return `rotation ${turn + 1}/8`;
    },
  },
  {
    id: 'clap3',
    name: 'Clap in 3',
    color: 'green',
    about: 'The snare drum restarts every 3 beats: the clap lands every 3 beats over the 4/4 and comes back to beat 2 every 3 bars.',
    apply(k) {
      const d = k.snare;
      Object.assign(d, { steps: 8, reset: 3, main: '1/16', trig: 100 });
      quiet(d);
      lane(d, 4, { fills: 1, clock: 4, shift: 1 });
      lane(d, 3, { fills: 1, clock: 2, shift: 5 });
      return null;
    },
  },
  {
    id: 'rain',
    name: 'Rain',
    color: 'yellow', // a different drizzle every bar
    about: 'The hats run at 32nds at 35 % chance: a drizzle that is never the same twice.',
    apply(k) {
      const d = k.cymbals;
      Object.assign(d, { steps: 8, reset: 'bar', main: '1/32', swing: 0, trig: 35 });
      quiet(d);
      lane(d, 2, { fills: 5 });
      return null;
    },
  },
  {
    id: 'triplets',
    name: 'Triplet hats',
    color: 'green',
    about: 'The cymbals switch to triplet sixteenths (Main Clock 1/12): 12 rolling hats a bar at 75 % and a shuffled open hat.',
    apply(k) {
      const d = k.cymbals;
      Object.assign(d, { steps: 8, reset: 'bar', main: '1/12', swing: 0, trig: 75 });
      quiet(d);
      const c = compileDrum('cymbals', { 1: '..x..x..x..x', 2: 'xxxxxxxxxxxx' });
      d.steps = c.steps;
      for (const l of [1, 2]) lane(d, l, { clock: c.lanes[l].clock, fills: c.lanes[l].fills, shift: c.lanes[l].shift });
      return null;
    },
  },
  {
    id: 'quint',
    name: 'Quintuplets',
    color: 'green',
    about: 'The percussion plays in fives (Main Clock 1/20): 20 pulses a bar against the straight kick.',
    apply(k) {
      const d = k.perc;
      Object.assign(d, { steps: 5, reset: 'bar', main: '1/20', trig: 90 });
      quiet(d);
      lane(d, 1, { fills: 2 });
      lane(d, 3, { fills: 1, shift: 2 });
      lane(d, 4, { fills: 1, clock: 4, shift: 1 });
      return null;
    },
  },
  {
    id: 'swing',
    name: 'Swing',
    color: 'green',
    about: 'Shuffle on the hats, percussion and snare (30 %, snare 18 %).',
    apply(k) {
      k.cymbals.swing = 30;
      k.perc.swing = 30;
      k.snare.swing = 18;
      return null;
    },
  },
];
