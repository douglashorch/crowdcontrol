// Where the performer's controls live in the FlowMaster set, reached over
// OSC through AbletonOSC (port 11000) and its Xcelon "nested" commands,
// which can set a parameter of a device inside a rack. Read from the open
// V1_5 set on 2026-12-02 with /live/xcelon/nested/params.
//
// Drums: the CHRONOLOGY track holds four Chronology devices (kick, snare,
// cymbals, perc), each with 4 Euclidean lanes. Each lane sends its hits on
// one Hub letter. The drum tracks' Hubs receive those letters and play them;
// the synths' Polymaths step on the same letters. So:
//   - a drum is SILENCED by switching its letter off on the drum track's Hub
//     ("hub"). The lane keeps running, so the synth it clocks keeps playing.
//   - a lane's pattern is its rack's Clock (speed) and Fills (hits) macros.
// Synths: each synth rack holds a Polymath with 4 sequencers (I-IV).

export const DRUM_PARTS = ['kick', 'snare', 'cymbals', 'perc'];
export const SYNTH_PARTS = ['bass', 'lead', 'cine'];

export const TRACKS = {
  chronology: 'CHRONOLOGY',
  kick: 'KICK',
  snare: 'SNARE',
  cymbals: 'CYMBALS',
  perc: 'PERCUSSION',
  bass: 'BASS SYNTH',
  lead: 'LEAD SYNTH',
  cine: 'CINE SYNTH',
};

// Hub letter of lane 1-4 of each part (Chronology Output Port 1-4).
export const LANE_LETTERS = { kick: 'ZYXW', snare: 'VUTS', cymbals: 'RQPO', perc: 'NMLK' };
// "Receive <letter>" parameter index on a drum track's Hub (device 0).
export const HUB_RECEIVE = { K: 22, L: 24, M: 26, N: 28, O: 31, P: 33, Q: 39, R: 41, S: 43, T: 45, U: 47, V: 49, W: 51, X: 53, Y: 55, Z: 57 };

// Inside CHRONOLOGY: device 0 is the DRM CHRONO rack; chain 0 holds the four
// part racks (KIK V3 ...), each holding one Chronology.
export const PART_RACK = { kick: '0/0/0', snare: '0/0/1', cymbals: '0/0/2', perc: '0/0/3' };
export const chronologyPath = (part) => `${PART_RACK[part]}/0/0`;
export const RACK_PARAM = { clock: [9, 10, 11, 12], fills: [13, 14, 15, 16] }; // part rack macros, per lane
export const CHRONO_PARAM = { mute: [15, 16, 17, 18], swing: 42 }; // on the Chronology itself

// Polymath: path inside the synth track, and parameter index per sequencer.
export const POLY_PATH = '0/0/1';
const POLY_OFFSET = { out: 62, oct: 52, shift: 47, steps: 48, interval: 87, dur: 16, inv: 74, octChance: 49, ratchetChance: 64, notesChance: 42 };
export const polyIndex = (seq, what) => 2 + 97 * (seq - 1) + POLY_OFFSET[what];
export const POLY_CONTROLS = Object.keys(POLY_OFFSET);

// Musical value -> raw parameter value.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clockRaw = (div) => Math.round(((16 - clamp(div, 1, 8)) * 127) / 15); // lane speed: every Nth 16th
export const fillsRaw = (hits) => Math.round(((clamp(hits, 1, 8) - 1) * 127) / 7); // hits per 8 steps
export const clockFromRaw = (raw) => 16 - Math.round((raw * 15) / 127);
export const fillsFromRaw = (raw) => Math.round((raw * 7) / 127) + 1;
export const octRaw = (semis) => clamp(4 + Math.round(semis / 12), 0, 8); // Octave Offset: 4 = 0 st, steps of 12
export const octFromRaw = (raw) => (raw - 4) * 12;

// Where a performer key ("hub.kick.1", "poly.lead.2.oct", ...) lives, and its
// raw value. Returns { track, path, index, value } or null. path null = a
// top-level device (index on device 0).
export function locate(key, value) {
  const [kind, part, a, b] = key.split('.');
  if (kind === 'hub') {
    const letter = LANE_LETTERS[part]?.[Number(a) - 1];
    return letter ? { track: TRACKS[part], path: null, device: 0, index: HUB_RECEIVE[letter], value: value ? 1 : 0 } : null;
  }
  if (kind === 'clock' || kind === 'fills') {
    const index = RACK_PARAM[kind][Number(a) - 1];
    if (index === undefined) return null;
    return { track: TRACKS.chronology, path: PART_RACK[part], index, value: kind === 'clock' ? clockRaw(value) : fillsRaw(value) };
  }
  if (kind === 'swing') return { track: TRACKS.chronology, path: chronologyPath(part), index: CHRONO_PARAM.swing, value: clamp(value, -100, 100) };
  if (kind === 'mute') return { track: TRACKS.chronology, path: chronologyPath(part), index: CHRONO_PARAM.mute[Number(a) - 1], value: value ? 1 : 0 };
  if (kind === 'poly') {
    const seq = Number(a);
    if (!POLY_OFFSET[b] || !(seq >= 1 && seq <= 4)) return null;
    const raw = b === 'oct' ? octRaw(value) : b === 'out' || b === 'inv' ? (value ? 1 : 0) : value;
    return { track: TRACKS[part], path: POLY_PATH, index: polyIndex(seq, b), value: raw };
  }
  return null;
}

// Every key the performer may touch, so the bridge can save his settings
// before playing and put them back afterwards.
export function allKeys() {
  const keys = [];
  for (const p of DRUM_PARTS) {
    for (let l = 1; l <= 4; l++) keys.push(`hub.${p}.${l}`, `clock.${p}.${l}`, `fills.${p}.${l}`, `mute.${p}.${l}`);
    keys.push(`swing.${p}`);
  }
  for (const s of SYNTH_PARTS) for (let q = 1; q <= 4; q++) for (const c of POLY_CONTROLS) keys.push(`poly.${s}.${q}.${c}`);
  return keys;
}

// Raw value read from Live -> the performer's musical value for that key.
export function fromRaw(key, raw) {
  const [kind, , , b] = key.split('.');
  if (kind === 'hub' || kind === 'mute') return raw >= 0.5;
  if (kind === 'clock') return clockFromRaw(raw);
  if (kind === 'fills') return fillsFromRaw(raw);
  if (kind === 'poly') {
    if (b === 'oct') return octFromRaw(raw);
    if (b === 'out' || b === 'inv') return raw >= 0.5;
    return Math.round(raw);
  }
  return raw;
}
