// The five buttons the audience sees. Each press is a vote. The conductor
// counts the votes of each 8-bar phrase and, scaled by the artist's Crowd
// amount, moves the song one small step the room's way (conductor/form.js
// `steer` does the step, with the same words the artist uses).
//   word   what the conductor hears
//   axis   the crowd macro (shared/axes.js) that follows the room's steps
//   dir    which way that macro moves for this button
export const BUTTONS = [
  { id: 'darker', label: 'Darker', word: 'darker', axis: 'colour', dir: -1 },
  { id: 'brighter', label: 'Brighter', word: 'brighter', axis: 'colour', dir: 1 },
  { id: 'harder', label: 'Harder', word: 'harder', axis: 'energy', dir: 1 },
  { id: 'calmer', label: 'Calmer', word: 'calmer', axis: 'energy', dir: -1 },
  { id: 'busier', label: 'Busier', word: 'busier', axis: 'complexity', dir: 1 },
];

export const BUTTON_IDS = BUTTONS.map((b) => b.id);

// Buttons that pull against each other: a vote for one also weakens the other.
export const OPPOSITE = { darker: 'brighter', brighter: 'darker', harder: 'calmer', calmer: 'harder' };
