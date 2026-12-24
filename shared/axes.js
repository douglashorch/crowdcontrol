// The five moods the crowd can steer. `cc` is the MIDI controller number the
// bridge sends for that axis, on MIDI_CHANNEL.

// Channel 15: the FlowMaster set already uses channels 1, 3, 4, 9, 12 and 16
// for hardware mappings, and Live maps by channel + CC across every input.
export const MIDI_CHANNEL = 15;

// The names and words are the phone page's (web/app.js PAIRS; his call
// 2026-12-22: the Host and the iPad say what the phones say, in
// the phones' order: the Host's knobs and the iPad's rows follow it). The ids are the
// older names and stay: the code, the saved settings and the votes use them.
// `votes`: the vote ids of the two sides (relay/api.js counts them).
export const AXES = [
  { id: 'colour', name: 'Tone', low: 'Darker', high: 'Brighter', votes: ['darker', 'lighter'], cc: 20 },
  { id: 'energy', name: 'Intensity', low: 'Softer', high: 'Harder', votes: ['calmer', 'intense'], cc: 21 },
  { id: 'space', name: 'Space', low: 'Smaller', high: 'Bigger', votes: ['intimate', 'vast'], cc: 23 },
  { id: 'complexity', name: 'Motion', low: 'Tighter', high: 'Looser', votes: ['simpler', 'busier'], cc: 22 },
  { id: 'texture', name: 'Grit', low: 'Cleaner', high: 'Dirtier', votes: ['smoother', 'grittier'], cc: 24 },
];

export const AXIS_IDS = AXES.map((a) => a.id);
