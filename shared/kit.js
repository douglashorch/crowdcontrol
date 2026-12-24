// THE KIT: what each drum lane is, read from the names he gave the 16 VRAC+
// samplers (4 per drum track, his rebuild of 2026-12). A lane plays ONE
// sampler; the sampler holds 16 pads = 16 versions of that one sound.
// Lane l of every drum track is the l-th sampler: notes 16*(l-1) .. +15.
//
//   kick    1 Main Kick      the floor, every beat
//           2 Long Kick      808 weight: the second kick of a break, skip kicks (pad 1 is short)
//           3 Toms           fills and tribal gallops
//           4 Rumble         fills the space between the kicks (techno)
//   snare   1 Snare          the backbeat of breaks and big rooms, and the rolls
//           2 Clap           the backbeat of techno and house
//           3 Rim Shot       an off-beat groove, answers
//           4 Ghost Snare    very short quiet hits between the backbeats
//   cymbals 1 Closed Hi-hat  the 8ths and 16ths
//           2 Open Hi-hat    the pump on the offbeats
//           3 Ride           on the beat, in the big sections
//           4 Crash          the first beat of a new section, nothing else
//   perc    1 Shaker         soft 16ths, motion
//           2 Hand Drum      warmth, 3-3-2 figures (tabla)
//           3 Clave          a dry accent, the polyrhythms (3, 5, 7 against 4)
//           4 Noise          stabs of colour, techno first
//
// The drummer picks between four sounds a lane, 0-3 (smooth to big; for the
// hats dark to bright). `pads` says which of the 16 pads (0-15) those are,
// chosen from the pad settings in his set (length, pitch, tone): I read
// them, I did not hear them. `home` is the sound a lane starts on.
const L = (name, pads, home) => ({ name, pads, home });
export const KIT = {
  kick: [
    L('main kick', [0, 3, 12, 15], 0), // his own pick is pad 1
    L('long kick', [0, 3, 9, 15], 1), // 105 ms, 193 ms, 355 ms, a full second
    L('toms', [0, 4, 9, 15], 1), // high to low
    L('rumble', [0, 2, 3, 15], 0), // 250 ms, 388 ms, 742 ms
  ],
  snare: [
    L('snare', [2, 4, 8, 15], 2), // 113 ms (the rolls), 347, 571, 940
    L('clap', [1, 3, 6, 7], 1), // 173 ms, 248, 308, 316
    L('rim shot', [0, 2, 6, 7], 0),
    L('ghost snare', [1, 3, 5, 6], 1), // 21 ms, 35, 72, 119: always quiet and short
  ],
  cymbals: [
    L('closed hat', [11, 7, 3, 0], 2), // dark to bright
    L('open hat', [9, 5, 2, 0], 2),
    L('ride', [1, 2, 3, 7], 1),
    L('crash', [7, 9, 11, 15], 2), // half a second to a full second (the first pads are only ticks)
  ],
  perc: [
    L('shaker', [0, 1, 3, 7], 0),
    L('hand drum', [1, 3, 6, 9], 1),
    L('clave', [1, 2, 6, 11], 1),
    L('noise', [0, 2, 7, 14], 1),
  ],
};
export const PADS = 16;
export const soundName = (part, lane) => KIT[part]?.[lane - 1]?.name ?? `${part} ${lane}`;
export const homeSounds = (part) => KIT[part].map((x) => x.home);
export const firstNote = (lane) => PADS * (lane - 1);

// Sound (0-3, may lie between two) -> pad 0-15.
export function padOf(part, lane, sound) {
  const p = KIT[part][lane - 1].pads;
  const s = Math.max(0, Math.min(3, Number(sound) || 0));
  const i = Math.min(2, Math.floor(s));
  return Math.round(p[i] + (p[i + 1] - p[i]) * (s - i));
}
// Pad 0-15 -> the sound that plays exactly that pad, or the nearest one.
export function soundOf(part, lane, pad) {
  const p = KIT[part][lane - 1].pads;
  let best = [Infinity, 0];
  for (let i = 0; i < 3; i++) {
    const t = Math.max(0, Math.min(1, (pad - p[i]) / (p[i + 1] - p[i])));
    const miss = Math.abs(p[i] + (p[i + 1] - p[i]) * t - pad);
    if (miss < best[0]) best = [miss, i + t];
  }
  return best[1];
}
// The lane's Pitch macro (0-127) turns through all 16 pads.
export const padRaw = (pad) => Math.round((pad * 127) / (PADS - 1));
export const rawPad = (raw) => Math.max(0, Math.min(PADS - 1, Math.round((raw * (PADS - 1)) / 127)));
