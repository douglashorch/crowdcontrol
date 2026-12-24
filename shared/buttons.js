// The audience's buttons: the five original moods (shared/axes.js), each a
// pair of opposites. With quick taps (conductor.quick, on for now) each
// press moves its mood 3/4 of a step at once, 4 presses all the way, and the
// music catches up at the next 8-bar line. With quick taps off the
// conductor gathers the presses of each 8-bar phrase and, scaled by the
// artist's Crowd amount, moves the song one small step the room's way. A
// press on one side also takes pressure off its opposite.
//   step   what one step changes in the conductor's scene ({} = macros only)
//   axis   the crowd macro that follows the room's steps, and which way (dir)
import { AXES } from './axes.js';

const STEPS = { colour: 'tone', energy: 'energy', complexity: 'busy' }; // Space and Texture move macros only

export const BUTTONS = AXES.flatMap((a) => {
  const low = { id: a.votes[0], label: a.low };
  const high = { id: a.votes[1], label: a.high };
  const step = (dir) => (STEPS[a.id] ? { [STEPS[a.id]]: dir } : {});
  return [
    { ...low, pair: high.id, step: step(-1), axis: a.id, dir: -1 },
    { ...high, pair: low.id, step: step(1), axis: a.id, dir: 1 },
  ];
});

export const BUTTON_IDS = BUTTONS.map((b) => b.id);

export const OPPOSITE = Object.fromEntries(BUTTONS.map((b) => [b.id, b.pair]));
