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
//   - a lane's pattern is its rack's Clock (speed) and Fills (hits) macros;
//     its sound is its rack's Pitch macro; Steps, Shift, Trigger and Reset
//     are per drum on the DRM CHRONO rack. See docs/chronology.md.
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
export const RACK_PARAM = { pitch: [1, 2, 3, 4], clock: [9, 10, 11, 12], fills: [13, 14, 15, 16] }; // part rack macros, per lane
// On the Chronology itself. Shift 1-4 are each lane's own Shift (1-8, 1 = none),
// free of macros since 2026-12-03 so each lane rotates on its own.
export const CHRONO_PARAM = { mainClock: 10, mute: [15, 16, 17, 18], shift: [32, 33, 34, 35], swing: 42 };
// The DRM CHRONO rack (device 0 on CHRONOLOGY): macros per drum, in
// DRUM_PARTS order. Steps and Shift move all four lanes of that drum.
export const TOP_PATH = '0';
export const TOP_PARAM = { trig: [1, 2, 3, 4], steps: [9, 10, 11, 12], reset: [13, 14, 15, 16] }; // macros 5-8 are free (Shift moved to the lanes)
// Chronology's Main Clock choices and Reset Interval choices, in order.
export const MAIN_CLOCKS = ['1/32', '1/24', '1/20', '1/16', '1/12', '1/10', '1/8', '1/6', '1/5', '1/4', '1/3', '1/2', '1/1'];
const RESET_NAMES = ['none', 'bar', 'rnd']; // then 1..16 beats

// Polymath: path inside the synth track, and parameter index per sequencer.
export const POLY_PATH = '0/0/1';
// morph = Scale Morph 0-100 (toward Scale 2, the inverted scale: inversions);
// clk1-clk4 = which of the device's four Clock Ports step this sequencer
// (Clock 1 sits apart, after the Main controls). Read from V1_7 2026-12-03.
// pos = Notes Position (where the notes loop starts, 1-32), dir = Playback
// Direction (0 stop, 1 forward, 2 backward, 3 back and forth, 4 random, 5 ?),
// trig = Trigger (chance a step plays, 0-100), interval = Trigger Interval
// (1-8), off1/off2 = Scale 1/2 Offset (-100..100). These sit apart too.
const POLY_OFFSET = { out: 62, oct: 52, shift: 47, steps: 48, interval: 87, dur: 16, inv: 74, octChance: 49, ratchetChance: 64, notesChance: 42, morph: 76, trig: 86, clk1: null, clk2: 9, clk3: 10, clk4: 11, pos: null, dir: null, off1: null, off2: null };
const POLY_APART = { clk1: [426, 9], pos: [429, 9], dir: [466, 3], off1: [467, 3], off2: [468, 3] }; // [index for I, stride]
export const polyIndex = (seq, what) => (POLY_APART[what] ? POLY_APART[what][0] + POLY_APART[what][1] * (seq - 1) : 2 + 97 * (seq - 1) + POLY_OFFSET[what]);
// Main - Clock Port 1-4: the Hub letter each of the device's four clock ports listens to.
export const POLY_PORT_INDEX = (n) => 398 + n;
export const PORT_LETTERS = '-ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const POLY_SWITCHES = new Set(['out', 'inv', 'clk1', 'clk2', 'clk3', 'clk4']);
export const POLY_CONTROLS = Object.keys(POLY_OFFSET);

// Musical value -> raw parameter value.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const clockRaw = (div) => Math.round(((16 - clamp(div, 1, 16)) * 127) / 15); // lane speed: every Nth pulse
export const fillsRaw = (hits) => Math.round(((clamp(hits, 1, 8) - 1) * 127) / 7); // hits per 8 steps
export const clockFromRaw = (raw) => 16 - Math.round((raw * 15) / 127);
export const fillsFromRaw = (raw) => Math.round((raw * 7) / 127) + 1;
// Top-rack and pitch macros (0-127) -> Chronology values, checked in Live 2026-12-03.
export const stepsRaw = (n) => Math.round(((clamp(n, 1, 8) - 1) * 127) / 7); // Steps 1-8
export const trigRaw = (pct) => Math.round(clamp(pct, 0, 100) * 1.27); // Trigger 0-100 %
export const resetIndex = (r) => (typeof r === 'number' ? clamp(Math.round(r), 1, 16) + 2 : Math.max(0, RESET_NAMES.indexOf(r)));
export const resetRaw = (r) => Math.round((resetIndex(r) * 127) / 18); // None, Bar, Rnd, 1-16 beats
export const resetFromRaw = (raw) => {
  const i = Math.round((raw * 18) / 127);
  return i < 3 ? RESET_NAMES[i] : i - 2;
};
export const pitchRaw = (i) => Math.round((clamp(i, 0, 3) * 127) / 3); // which of the lane's 4 sounds
export const mainIndex = (name) => Math.max(0, MAIN_CLOCKS.indexOf(name));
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
  if (kind === 'clock' || kind === 'fills' || kind === 'pitch') {
    const index = RACK_PARAM[kind][Number(a) - 1];
    if (index === undefined || !PART_RACK[part]) return null;
    const raw = { clock: clockRaw, fills: fillsRaw, pitch: pitchRaw }[kind](value);
    return { track: TRACKS.chronology, path: PART_RACK[part], index, value: raw };
  }
  if (TOP_PARAM[kind]) {
    const index = TOP_PARAM[kind][DRUM_PARTS.indexOf(part)];
    if (index === undefined) return null;
    const raw = { trig: trigRaw, steps: stepsRaw, reset: resetRaw }[kind](value);
    return { track: TRACKS.chronology, path: TOP_PATH, index, value: raw };
  }
  if (kind === 'main') return PART_RACK[part] ? { track: TRACKS.chronology, path: chronologyPath(part), index: CHRONO_PARAM.mainClock, value: mainIndex(value) } : null;
  if (kind === 'swing') return { track: TRACKS.chronology, path: chronologyPath(part), index: CHRONO_PARAM.swing, value: clamp(value, -100, 100) };
  if (kind === 'mute') return { track: TRACKS.chronology, path: chronologyPath(part), index: CHRONO_PARAM.mute[Number(a) - 1], value: value ? 1 : 0 };
  if (kind === 'shift') {
    // a lane's own Shift: rotate by 0-7 steps = Chronology's 1-8
    const index = CHRONO_PARAM.shift[Number(a) - 1];
    return PART_RACK[part] && index !== undefined ? { track: TRACKS.chronology, path: chronologyPath(part), index, value: clamp(Math.round(value), 0, 7) + 1 } : null;
  }
  if (kind === 'polyport') {
    // polyport.lead.2 = 'R': the lead Polymath's clock port 2 listens to Hub letter R
    const n = Number(a);
    const i = typeof value === 'number' ? Math.round(value) : PORT_LETTERS.indexOf(String(value).toUpperCase()); // a letter, or the raw list index
    return TRACKS[part] && n >= 1 && n <= 4 && i >= 0 ? { track: TRACKS[part], path: POLY_PATH, index: POLY_PORT_INDEX(n), value: i } : null;
  }
  if (kind === 'poly') {
    const seq = Number(a);
    if (!(b in POLY_OFFSET) || !(seq >= 1 && seq <= 4)) return null;
    const raw = b === 'oct' ? octRaw(value) : POLY_SWITCHES.has(b) ? (value ? 1 : 0) : value;
    return { track: TRACKS[part], path: POLY_PATH, index: polyIndex(seq, b), value: raw };
  }
  return null;
}

// Every key the performer may touch, so the bridge can save his settings
// before playing and put them back afterwards.
export function allKeys() {
  const keys = [];
  for (const p of DRUM_PARTS) {
    for (let l = 1; l <= 4; l++) keys.push(`hub.${p}.${l}`, `clock.${p}.${l}`, `fills.${p}.${l}`, `pitch.${p}.${l}`, `mute.${p}.${l}`, `shift.${p}.${l}`);
    keys.push(`swing.${p}`, `steps.${p}`, `trig.${p}`, `reset.${p}`, `main.${p}`);
  }
  for (const s of SYNTH_PARTS) for (let q = 1; q <= 4; q++) for (const c of POLY_CONTROLS) keys.push(`poly.${s}.${q}.${c}`);
  for (const s of SYNTH_PARTS) for (let n = 1; n <= 4; n++) keys.push(`polyport.${s}.${n}`);
  return keys;
}

// Raw value read from Live -> the performer's musical value for that key.
export function fromRaw(key, raw) {
  const [kind, , , b] = key.split('.');
  if (kind === 'hub' || kind === 'mute') return raw >= 0.5;
  if (kind === 'clock') return clockFromRaw(raw);
  if (kind === 'fills') return fillsFromRaw(raw);
  if (kind === 'pitch') return Math.round((raw * 3) / 127);
  if (kind === 'steps') return Math.round((raw * 7) / 127) + 1;
  if (kind === 'shift') return Math.max(0, Math.round(raw) - 1);
  if (kind === 'trig') return Math.round(raw / 1.27);
  if (kind === 'reset') return resetFromRaw(raw);
  if (kind === 'main') return MAIN_CLOCKS[Math.round(raw)] ?? '1/16';
  if (kind === 'polyport') return PORT_LETTERS[Math.round(raw)] ?? '-';
  if (kind === 'poly') {
    if (b === 'oct') return octFromRaw(raw);
    if (POLY_SWITCHES.has(b)) return raw >= 0.5;
    return Math.round(raw);
  }
  return raw;
}
