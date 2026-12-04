// The five moods the crowd can steer. `cc` is the MIDI controller number the
// bridge sends for that axis, on MIDI_CHANNEL.

// Channel 15: the FlowMaster set already uses channels 1, 3, 4, 9, 12 and 16
// for hardware mappings, and Live maps by channel + CC across every input.
export const MIDI_CHANNEL = 15;

export const AXES = [
  { id: 'colour', name: 'Colour', low: 'Darker', high: 'Lighter', cc: 20 },
  { id: 'energy', name: 'Energy', low: 'Calmer', high: 'More intense', cc: 21 },
  { id: 'complexity', name: 'Complexity', low: 'Simpler', high: 'Busier', cc: 22 },
  { id: 'space', name: 'Space', low: 'Intimate', high: 'Vast', cc: 23 },
  { id: 'texture', name: 'Texture', low: 'Smoother', high: 'Grittier', cc: 24 },
];

export const AXIS_IDS = AXES.map((a) => a.id);
