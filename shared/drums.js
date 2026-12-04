// The Beatstep's mappings on the four drum Chronologies, read from
// FM-CrowdControl_V1_3.als. Live matches a mapping by channel + CC on any
// MIDI input with Remote on, so the bridge can move the same controls the
// Beatstep moves: whichever sent last wins.
//
// Mute: absolute mapping, value 0-63 = lane plays, 64-127 = lane muted.
// Fills: rack macros M13-M16 of KIK V3 / SNARE V3 / CYMBALS V3 / PERCUSSION V3.

export const DRUM_CHANNEL = 12;

export const DRUMS = {
  kick: { mute: [85, 86, 87, 88], fills: [20, 21, 22, 23] },
  snare: { mute: [104, 105, 106, 107], fills: [28, 29, 30, 31] },
  cymbals: { mute: [89, 90, 102, 103], fills: [24, 25, 26, 27] },
  perc: { mute: [108, 109, 110, 111], fills: [35, 41, 46, 47] },
};

export const DRUM_PARTS = Object.keys(DRUMS);

// Returns { cc, value } for one lane's mute, or null if the input is wrong.
export function muteCC(part, lane, muted) {
  const cc = DRUMS[part]?.mute[lane - 1];
  return cc === undefined ? null : { cc, value: muted ? 127 : 0 };
}

// Returns { cc, value } for one lane's Fills macro (value 0-127), or null.
export function fillsCC(part, lane, value) {
  const cc = DRUMS[part]?.fills[lane - 1];
  if (cc === undefined || !Number.isFinite(value)) return null;
  return { cc, value: Math.max(0, Math.min(127, Math.round(value))) };
}
