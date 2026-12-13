// Polymath controls on Bass / Lead / Cine, mapped in the set on the crowd
// channel (written by tools/als_map.py from sets/synth-mapping.json, the one
// source of truth). synthCC() turns a musical value into the CC to send.
//
//   seq1-seq4      sequencer I-IV on/off          true / false
//   shift1-shift4  rotate that sequencer's notes   1-32 (1 = as drawn)
//   clock          which Hub letter steps it       'A'-'Z', or '-' for none
//   octave         transpose everything           -4 to +4 octaves
//   vary           random note changes            0-100 %
//   density        chance each step plays         0-100 %
//   octjump        random octave jumps            0-100 %
//   ratchet        random repeats                 0-100 %
import { readFileSync } from 'node:fs';

const SPEC = JSON.parse(readFileSync(new URL('../sets/synth-mapping.json', import.meta.url), 'utf8'));
export const SYNTH_CHANNEL = SPEC.channel;
export const SYNTH_PARTS = [...new Set(SPEC.mappings.map((m) => m.part))];
const BY_KEY = new Map(SPEC.mappings.map((m) => [`${m.part}.${m.control}`, m]));

// A list control (Out, Clock Port, Offset) splits 0-127 into equal bins;
// send the middle of the bin so any rounding Live does lands on the right one.
const binCC = (index, steps) => Math.min(127, Math.round(((index + 0.5) * 128) / steps));
const LETTERS = '-ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function index(control, value) {
  if (/^seq\d$/.test(control)) return value === true || value === 'on' || value === 1 ? 1 : value === false || value === 'off' || value === 0 ? 0 : null;
  if (control === 'clock') {
    const i = LETTERS.indexOf(String(value).toUpperCase().replace('—', '-'));
    return i < 0 ? null : i;
  }
  if (control === 'octave') {
    const n = Number(value);
    return Number.isInteger(n) && n >= -4 && n <= 4 ? n + 4 : null;
  }
  return null;
}

export function synthCC(part, control, value) {
  const m = BY_KEY.get(`${part}.${control}`);
  if (!m) return null;
  if (m.steps) {
    const i = index(control, value);
    return i === null ? null : { cc: m.cc, value: binCC(i, m.steps) };
  }
  const v = Number(value);
  if (!Number.isFinite(v)) return null;
  const clamped = Math.max(m.min, Math.min(m.max, v));
  return { cc: m.cc, value: Math.round(((clamped - m.min) / (m.max - m.min)) * 127) };
}

export const SYNTH_CONTROLS = SPEC.mappings;
