// The audience's buttons: three pairs of opposites. Each press is a signal.
// The conductor gathers the presses of each 8-bar phrase and, scaled by the
// artist's Crowd amount, moves the song one small step the room's way.
// A press on one side also takes pressure off its opposite.
//   step   what one step changes in the conductor's scene
//   axis   the crowd macro (shared/axes.js) that follows the room's steps, and which way
export const BUTTONS = [
  { id: 'darker', label: 'Darker', pair: 'brighter', step: { tone: -1 }, axis: 'colour', dir: -1 },
  { id: 'brighter', label: 'Brighter', pair: 'darker', step: { tone: 1 }, axis: 'colour', dir: 1 },
  { id: 'chill', label: 'Chill', pair: 'intense', step: { energy: -1 }, axis: 'energy', dir: -1 },
  { id: 'intense', label: 'Intense', pair: 'chill', step: { energy: 1 }, axis: 'energy', dir: 1 },
  { id: 'simpler', label: 'Simpler', pair: 'busier', step: { busy: -1 }, axis: 'complexity', dir: -1 },
  { id: 'busier', label: 'Busier', pair: 'simpler', step: { busy: 1 }, axis: 'complexity', dir: 1 },
];

export const BUTTON_IDS = BUTTONS.map((b) => b.id);

export const OPPOSITE = Object.fromEntries(BUTTONS.map((b) => [b.id, b.pair]));
