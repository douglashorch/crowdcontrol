// The conductor's musical rules. Pure logic: a "scene" describes what should be
// playing; render() turns it into every drum lane and synth control; the form
// decides the next scene at each phrase. Nothing here sends MIDI.
//
// Units: a phrase is 8 bars, a section is 4 phrases (32 bars), a chapter is
// 16 phrases (128 bars, about 4 minutes at 129 BPM).

export const PHRASE = 8;
export const SECTION = 4; // phrases
export const CHAPTER = 16; // phrases

// Energy 0-5: which drum lanes play. Each sequencer steps on its own lane
// (sets/v1_5-melodies.json), so energy also decides how much melody sounds.
//   kick 1 -> bass I, cine I     cym 1 -> lead I     cym 2 -> lead II
//   kick 2 -> bass II, cine II   snare 1 -> cine III perc 1 -> lead III
//   kick 3 -> bass III, cine IV  perc 2 -> lead IV   kick 4 -> bass IV
export const LAYERS = [
  { cymbals: [1] },
  { kick: [1], cymbals: [1] },
  { kick: [1], snare: [1], cymbals: [1, 2] },
  { kick: [1, 2], snare: [1], cymbals: [1, 2], perc: [1] },
  { kick: [1, 2, 3], snare: [1], cymbals: [1, 2], perc: [1, 2] },
  { kick: [1, 2, 3, 4], snare: [1, 2], cymbals: [1, 2, 3], perc: [1, 2, 3] },
];

export const DRUM_PARTS = ['kick', 'snare', 'cymbals', 'perc'];
export const SYNTH_PARTS = ['bass', 'lead', 'cine'];

// Loop length of each sequencer (steps), from the V1_5 set.
const LOOPS = { bass: [4, 32, 32, 32], lead: [8, 16, 12, 32], cine: [16, 32, 8, 32] };
// How far each chapter rotates each sequencer. Chapter 0 = as drawn.
const STRIDES = { bass: [0, 9, 13, 7], lead: [3, 5, 4, 11], cine: [5, 9, 3, 13] };

export const home = () => ({
  energy: 1, // 0-5
  breakdown: false, // kicks and snare out
  mode: 'balanced', // 'techno' | 'balanced' | 'melodic'
  tone: 0, // -2 darkest .. +2 brightest
  busy: 1, // 0-3: random notes, octave jumps, repeats
  bias: 0, // -2..+2 added to the form's energy (from "fuller" / "simpler")
  chapter: 0,
  rest: null, // one sequencer resting this phrase: { part, seq }
  twist: null, // one sequencer rotated by half its loop this phrase: { part, seq }
});

// The drum lane that steps each sequencer (Polymath clock ports in V1_5).
const SEQ_LANE = {
  bass: ['kick.1', 'kick.2', 'kick.3', 'kick.4'],
  lead: ['cymbals.1', 'cymbals.2', 'perc.1', 'perc.2'],
  cine: ['kick.1', 'kick.2', 'snare.1', 'kick.3'],
};

// Sequencers that sound in a rendered state: switched on and their lane playing.
export function audible(out) {
  const list = [];
  for (const part of SYNTH_PARTS) {
    for (let k = 1; k <= 4; k++) if (out[`${part}.seq${k}`] && out[SEQ_LANE[part][k - 1]]) list.push({ part, seq: k });
  }
  return list;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Everything that should be playing, as { 'kick.1': true, 'lead.seq2': true, 'lead.octave': 0, ... }
export function render(s) {
  const out = {};
  const layer = LAYERS[clamp(s.energy, 0, 5)];
  for (const part of DRUM_PARTS) {
    for (let lane = 1; lane <= 4; lane++) {
      let on = (layer[part] ?? []).includes(lane);
      if (s.breakdown && (part === 'kick' || part === 'snare')) on = false;
      out[`${part}.${lane}`] = on;
    }
  }
  const seqs = {
    techno: { bass: [1, 2, 3, 4], lead: [1], cine: [1] },
    balanced: { bass: [1, 2, 3, 4], lead: [1, 2, 3, 4], cine: [1, 2, 3, 4] },
    melodic: { bass: [1, 2, 3, 4], lead: [1, 2, 3, 4], cine: [1, 2, 3, 4] },
  }[s.mode];
  for (const part of SYNTH_PARTS) {
    for (let k = 1; k <= 4; k++) {
      const resting = s.rest && s.rest.part === part && s.rest.seq === k;
      out[`${part}.seq${k}`] = seqs[part].includes(k) && !resting;
      const steps = LOOPS[part][k - 1];
      const twisted = s.twist && s.twist.part === part && s.twist.seq === k ? Math.floor(steps / 2) : 0;
      out[`${part}.shift${k}`] = 1 + ((s.chapter * STRIDES[part][k - 1] + twisted) % steps);
    }
  }
  const tone = clamp(s.tone, -2, 2);
  const busy = clamp(s.busy, 0, 3);
  const lift = s.breakdown && tone >= 0 ? 1 : 0; // breakdowns float the lead up
  out['bass.octave'] = 0;
  out['lead.octave'] = clamp((tone <= -1 ? -1 : tone >= 1 ? 1 : 0) + lift, -1, 1);
  out['cine.octave'] = tone <= -2 ? -1 : tone >= 2 ? 1 : 0;
  const melodic = s.mode === 'melodic';
  out['lead.vary'] = [0, 10, 25, 40][busy] + (s.breakdown ? 15 : 0);
  out['cine.vary'] = busy >= 2 || melodic ? 15 : 0;
  out['bass.vary'] = busy >= 3 ? 10 : 0;
  out['lead.octjump'] = busy >= 2 ? 15 : 0;
  out['lead.ratchet'] = busy >= 3 ? 30 : 0;
  out['bass.ratchet'] = 0;
  out['cine.ratchet'] = 0;
  out['bass.octjump'] = 0;
  out['cine.octjump'] = melodic ? 10 : 0;
  for (const part of SYNTH_PARTS) out[`${part}.density`] = 100;
  // techno thins the hats-driven lead to the hypnotic loop; melodic thins the drums
  if (melodic) out['cymbals.3'] = false;
  return out;
}

// Turn a desired state into moves, sending only what differs from `sent`.
export function diff(target, sent) {
  const moves = [];
  for (const [key, value] of Object.entries(target)) {
    if (sent[key] === value) continue;
    const [part, what] = key.split('.');
    if (DRUM_PARTS.includes(part)) moves.push({ type: 'drum', key, part, lane: Number(what), mute: !value });
    else moves.push({ type: 'synth', key, part, control: what, value });
  }
  return moves;
}

// The song form: each section is a shape over its 4 phrases.
//   energy: per phrase, relative (+/-) or absolute; breakdown: per phrase
const SHAPES = {
  intro: { energy: [1, 1, 2, 2] },
  build: { energy: ['+0', '+1', '+1', '+1'] },
  peak: { energy: [4, 4, 5, 4] },
  groove: { energy: [3, 3, 3, 3] },
  break: { energy: [3, 3, 3, 3], breakdown: [true, true, true, true], roll: true },
  drop: { energy: [5, 5, 4, 4] },
};
// What may follow each section.
const NEXT = {
  intro: ['build'],
  build: ['peak', 'break'],
  peak: ['groove', 'break'],
  groove: ['build', 'break'],
  break: ['drop'],
  drop: ['groove', 'peak'],
};

export function pick(list, rng) {
  return list[Math.floor(rng() * list.length) % list.length];
}

// Decide the scene for phrase number `phrase` (0-based since the conductor
// started). `section` is the name of the section this phrase belongs to;
// phrase % SECTION is the position in it. Returns { scene, section, roll }.
export function nextPhrase(prev, phrase, section, rng) {
  let sectionName = section;
  const pos = phrase % SECTION;
  if (pos === 0 && phrase > 0) sectionName = pick(NEXT[section], rng);
  const shape = SHAPES[sectionName];
  const s = { ...prev, rest: null, twist: null };
  const e = shape.energy[pos];
  const base = typeof e === 'string' ? prev.energy - (prev.bias ?? 0) + Number(e) : e;
  s.energy = clamp(base + (s.bias ?? 0), 0, 5);
  s.breakdown = !!shape.breakdown?.[pos];
  if (phrase > 0 && phrase % CHAPTER === 0) s.chapter = (prev.chapter + 1) % 4;
  // One small change every phrase so nothing sits still, on a sequencer you
  // can hear: it rests for 8 bars, or its pattern turns half a loop. Sequencer
  // I stays (it is the anchor), and the bass rests only when the lead and cine
  // have nothing else to give.
  const same = (a, b) => a && b && a.part === b.part && a.seq === b.seq;
  const playing = audible(render({ ...s })).filter((x) => x.seq > 1 && !same(x, prev.rest) && !same(x, prev.twist));
  const pool = playing.filter((x) => x.part !== 'bass').length ? playing.filter((x) => x.part !== 'bass') : playing;
  if (pool.length) {
    const target = pick(pool, rng);
    if (rng() < 0.5 && pos !== 0) s.rest = target;
    else s.twist = target;
  } else {
    s.busy = clamp(prev.busy + (prev.busy >= 2 ? -1 : 1), 0, 2);
  }
  // A snare roll over the last 4 bars of a break, into the drop.
  const roll = !!shape.roll && pos === SECTION - 1;
  return { scene: s, section: sectionName, roll };
}

// Spoken or typed steering. Returns the changed scene, plus flags.
export function steer(scene, word) {
  const s = { ...scene };
  const w = String(word).toLowerCase();
  const flags = {};
  if (/dark/.test(w)) s.tone = clamp(s.tone - 1, -2, 2);
  if (/bright|light|lift|uplift/.test(w)) s.tone = clamp(s.tone + 1, -2, 2);
  if (/full|bigger|energy|intens|harder/.test(w)) {
    s.bias = clamp((s.bias ?? 0) + 1, -2, 2);
    s.energy = clamp(s.energy + 1, 0, 5);
  }
  if (/simpl|strip|calm|minimal|softer/.test(w)) {
    s.bias = clamp((s.bias ?? 0) - 1, -2, 2);
    s.energy = clamp(s.energy - 1, 0, 5);
    s.busy = clamp(s.busy - 1, 0, 3);
  }
  if (/complex|busy|busier|wild|chaos/.test(w)) s.busy = clamp(s.busy + 1, 0, 3);
  if (/techno|underground|hypnotic/.test(w)) s.mode = 'techno';
  if (/melod|deadmau|progressive|prog\b/.test(w)) s.mode = 'melodic';
  if (/balanc|normal/.test(w)) s.mode = 'balanced';
  if (/drop/.test(w)) flags.drop = true;
  if (/break/.test(w)) flags.break = true;
  if (/home|reset/.test(w)) Object.assign(s, home(), { chapter: s.chapter });
  if (/new|change it up|next chapter|switch/.test(w)) s.chapter = (s.chapter + 1) % 4;
  flags.understood = JSON.stringify(s) !== JSON.stringify(scene) || !!flags.drop || !!flags.break;
  return { scene: s, flags };
}

// The crowd's lean, from the phone sliders (0..1, 0.5 = centre). Only a clear
// push counts: within 0.15 of the centre there is no lean. Energy and
// Complexity lean one step at most, Colour two (it has five shades).
export function crowdLean(values = {}) {
  const step = (x, most) => {
    const d = (typeof x === 'number' ? x : 0.5) - 0.5;
    if (Math.abs(d) < 0.15) return 0;
    return Math.sign(d) * Math.min(most, Math.ceil((Math.abs(d) - 0.15) / (0.35 / most)));
  };
  return { energy: step(values.energy, 1), tone: step(values.colour, 2), busy: step(values.complexity, 1) };
}

// A scene with the crowd's lean added on top of the form and the artist's steering.
export function withCrowd(scene, lean) {
  if (!lean) return scene;
  return {
    ...scene,
    energy: clamp(scene.energy + lean.energy, 0, 5),
    tone: clamp(scene.tone + lean.tone, -2, 2),
    busy: clamp(scene.busy + lean.busy, 0, 3),
  };
}
