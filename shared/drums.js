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

// Pitch (which of a lane's 16 pads, kit.js): his own MIDI path, read from
// FM-CrowdControl_V1_7.als (saved 2026-12-04). Channel 1, CC 32-47 turn the
// macros "Kick 1".."Perc 4" on the drum tracks; a Mapr16x2 device under each
// passes them on to the part racks' Pitch 1-4. Those Pitch macros are locked
// for OSC (the mapper holds them), so this is the only way to turn them.
// The bridge only SENDS on these existing mappings; it maps nothing new.
//
// Does the conductor turn Pitch? OFF since 2026-12-22 (his ask: "I don't want
// it changing pitches at this particular time"; the programming stays). The
// grooves, the evolution, Grit, Tone and the moves still work out a sound for
// each lane, but the bridge sends none of them. true = as before.
export const CONDUCTOR_PITCH = false;
export const PITCH_CHANNEL = 1;
export const PITCH_CC = { kick: [32, 33, 34, 35], snare: [36, 37, 38, 39], cymbals: [40, 41, 42, 43], perc: [44, 45, 46, 47] };

// Returns { cc, value } for one lane's Pitch (value 0-127), or null.
export function pitchCC(part, lane, value) {
  const cc = PITCH_CC[part]?.[lane - 1];
  if (cc === undefined || !Number.isFinite(value)) return null;
  return { cc, value: Math.max(0, Math.min(127, Math.round(value))) };
}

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
