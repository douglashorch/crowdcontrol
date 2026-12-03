// The five moods the crowd can steer. `cc` is the MIDI controller number the
// bridge sends for that axis (20-24 are unassigned in the MIDI spec).
export const AXES = [
  { id: 'colour', name: 'Colour', low: 'Darker', high: 'Lighter', cc: 20 },
  { id: 'energy', name: 'Energy', low: 'Calmer', high: 'More intense', cc: 21 },
  { id: 'complexity', name: 'Complexity', low: 'Simpler', high: 'Busier', cc: 22 },
  { id: 'space', name: 'Space', low: 'Intimate', high: 'Vast', cc: 23 },
  { id: 'texture', name: 'Texture', low: 'Smoother', high: 'Grittier', cc: 24 },
];

export const AXIS_IDS = AXES.map((a) => a.id);
