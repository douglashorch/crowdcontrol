// The Host's eight knobs (his ask 2026-12-22), in their order on the device
// and on Push. The Host, the bridge and the iPad's CROWD page all read them
// here (tools/build_host.py too, at build time).
//   crowd      the most the crowd can move any mood, 0-100 %
//   reaction   taps in one direction that push a mood all the way
//   fade       bars for a full push to drift back to neutral (0 = off)
//   the moods  the most the crowd can move that one mood, 0-100 %
// Reaction and Fade are steps in a list. Every knob runs from less (left) to
// full (right), his rule 2026-12-22: 1 tap to 512, 4 bars to Off (it stays).
import { AXES } from './axes.js';

export const REACTION = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
export const FADE = [4, 8, 16, 32, 64, 128, 0];
export const tapsText = (n) => `${n} tap${n === 1 ? '' : 's'}`;
export const fadeText = (n) => (n ? `${n} bars` : 'Off');

export const KNOBS = [
  { id: 'crowd', name: 'Crowd', about: 'The most the crowd can move any mood. 0 % = the crowd is out.' },
  { id: 'reaction', name: 'Reaction', steps: REACTION.map(tapsText), start: REACTION.indexOf(4), about: 'How many taps push a mood all the way. More people in the room = more taps.' },
  { id: 'fade', name: 'Fade', steps: FADE.map(fadeText), start: FADE.indexOf(0), about: 'How long a full push takes to drift back to neutral when nobody taps. Off = it stays.' },
  ...AXES.map((a) => ({ id: a.id, name: a.name, mood: true, about: `The most the crowd can move ${a.name} (${a.low} / ${a.high}). 0 % = it stays neutral.` })),
];

// The nearest step of a list to a number (an old settings file, a typed value).
export const stepOf = (list, n) => list.reduce((best, v, i) => (Math.abs(v - n) < Math.abs(list[best] - n) ? i : best), 0);
