// The cine writer: writes the CINE part for its Crowd Melody device as a
// 4-bar grid on the same chords as the bass and the lead (one chord root per
// bar, from the bass line), and keeps out of the lead's way.
//
// Five kinds, so every "new melody" can sound different:
//   pad      held chords that move by the nearest voicing (smooth voice
//            leading), in colours: plain, sus2, 7th, add9; the last bar can
//            hang on a sus4 that leans home
//   pulse    the chord in a rhythm (offbeats, 3+3+2, ...), not where the
//            lead plays
//   arp      the chord broken into single notes (up, down, up-down, ...),
//            resting where the lead plays, so the two lines interlock
// Under a lead on nearly every 8th (a pluck) the cine holds long notes
// instead (pad or counter-melody), so it never fights the lead.
//   counter  a slow second tune: 2-3 notes a bar on chord notes, each the
//            nearest one to the last, moved into the lead's rests
//   answer   chords only in the lead's rests (call and response); with no
//            lead it is a pulse
// (2026-12-10, his "on cinematic synth, those should be more sparse, pad-type
// melodies and harmonies that support what's going on at the lead synth"):
// a new song picks pad, counter or answer; pulse and arp are no longer chosen
// (still here for "cine pulse"-style steers and old saved parts). A pad plays
// at most 2 chords a bar, an answer 2, a counter 3 notes.
// Notes are scale steps from the key's home (as in leadwriter.js); the grid
// is made by gridOf (scalerplayer.js). Each kind also says the gate it needs
// (pads hold, arps are short).

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

export const CINE_KINDS = ['pad', 'pulse', 'arp', 'counter', 'answer'];

// Chord shapes in scale steps above the root.
const SHAPES = { plain: [0, 2, 4], sus2: [0, 1, 4], sus4: [0, 3, 4], seventh: [0, 2, 4, 6], add9: [0, 2, 4, 8] };

// Gate (% of a column) each kind wants: 400 = half a bar.
export const CINE_GATE = { pad: 400, pulse: 70, arp: 60, counter: 300, answer: 160 };

// The voicing of `shape` on `root` closest to `centre`: every inversion,
// an octave down / as is / up, kept inside the grid's 12 rows.
export function voice(root, shape, centre = 3) {
  const tones = shape.map((d) => root + d);
  let best = null;
  for (let inv = 0; inv < tones.length; inv++) {
    const v = tones.map((t, i) => (i < inv ? t + 7 : t)).sort((a, b) => a - b);
    for (const o of [-7, 0, 7]) {
      const c = v.map((t) => t + o);
      if (c[0] < -1 || c[c.length - 1] - c[0] > 11) continue;
      const mean = c.reduce((a, b) => a + b, 0) / c.length;
      const d = Math.abs(mean - centre);
      if (!best || d < best.d) best = { c, d, mean };
    }
  }
  return best ? best.c : tones;
}

// The 4 bars' voiced chords, moving smoothly; shape per bar.
function chords(roots, shapes) {
  let centre = 3;
  return roots.map((r, j) => {
    const v = voice(r, SHAPES[shapes[j]], centre);
    centre = v.reduce((a, b) => a + b, 0) / v.length;
    return v;
  });
}

function colours(rng) {
  const c = pick(['plain', 'sus2', 'seventh', 'add9', 'plain'], rng);
  const shapes = [c, c, c, c];
  if (rng() < 0.4) shapes[3] = 'sus4'; // hangs, then leans home on the next loop
  return shapes;
}

const leadAt = (leadMasks, col) => !!(leadMasks?.[col]);
const leadCount = (leadMasks) => (leadMasks ?? []).filter(Boolean).length;
// a lead with a real line (4+ notes): pulses and arps rest where it plays, so the two interlock
const leadBusy = (leadMasks) => leadCount(leadMasks) >= 4;
// a lead on nearly every 8th (a pluck ostinato): the cine goes long underneath it
const leadFull = (leadMasks) => leadCount(leadMasks) >= 20;

function pad(rng, roots) {
  const r = pick([
    { name: 'half bars', at: [0, 4] },
    { name: 'half bars', at: [0, 4] },
    { name: 'whole bars', at: [0] },
    { name: 'on 1 and the "and" of 3', at: [0, 5] },
  ], rng); // with Gate 400 (half a bar, the device's longest) the chords hold; whole bars need the synth's release
  const shapes = colours(rng);
  const ch = chords(roots, shapes);
  const hits = [];
  ch.forEach((v, j) => r.at.forEach((at) => v.forEach((deg) => hits.push({ col: j * 8 + at, deg }))));
  return { hits, name: `pad ${shapes[0] === 'plain' ? '' : `${shapes[0]} `}${r.name}` };
}

function pulse(rng, roots, leadMasks) {
  const rhythms = [
    { name: 'offbeats', at: [1, 3, 5, 7] },
    { name: '3+3+2', at: [0, 3, 6] },
    { name: 'gallop', at: [0, 2, 3, 5, 6] },
    { name: 'push', at: [1, 4, 7] },
    { name: 'off the beat pairs', at: [1, 2, 5, 6] },
  ];
  const r = pick(rhythms, rng);
  const ch = chords(roots, colours(rng));
  const busy = leadBusy(leadMasks);
  const hits = [];
  ch.forEach((v, j) => r.at.forEach((at) => {
    const col = j * 8 + at;
    if (busy && leadAt(leadMasks, col)) return;
    v.forEach((deg) => hits.push({ col, deg }));
  }));
  return { hits, name: `pulse ${r.name}` };
}

function arp(rng, roots, leadMasks) {
  const orders = [
    { name: 'up', of: (n) => [...Array(n).keys()] },
    { name: 'down', of: (n) => [...Array(n).keys()].reverse() },
    { name: 'up-down', of: (n) => [...Array(n).keys(), ...[...Array(n).keys()].reverse().slice(1, -1)] },
    { name: 'skip', of: (n) => [0, 2, 1, 3].filter((i) => i < n).concat(n > 3 ? [] : [0]) },
  ];
  const o = pick(orders, rng);
  const every = pick([1, 1, 2], rng); // 8ths, or quarters
  const ch = chords(roots, colours(rng)).map((v) => [...v, v[0] + 7].filter((d) => d - v[0] <= 11));
  const busy = leadBusy(leadMasks);
  const hits = [];
  let k = 0;
  ch.forEach((v, j) => {
    const seq = o.of(v.length);
    for (let at = 0; at < 8; at += every) {
      const col = j * 8 + at;
      const deg = v[seq[k % seq.length]];
      k += 1;
      if (busy && leadAt(leadMasks, col)) continue; // the lead speaks: rest
      hits.push({ col, deg });
    }
  });
  return { hits, name: `arp ${o.name}${every === 2 ? ' in quarters' : ''}` };
}

function counter(rng, roots, leadMasks) {
  const rhythm = pick([[0, 4], [0, 4], [0, 3, 6], [2, 6], [0, 6], [0]], rng);
  const ch = chords(roots, ['plain', 'plain', 'plain', 'plain']);
  let last = ch[0][pick([1, 2], rng) % ch[0].length]; // starts on the 3rd or the 5th
  const hits = [];
  ch.forEach((v, j) => rhythm.forEach((at, i) => {
    let col = j * 8 + at;
    // into the lead's rest: the next free column inside this beat pair (under a full lead it stays put)
    if (!leadFull(leadMasks)) for (let s = 0; s < 2 && leadAt(leadMasks, col) && (col % 8) < 7; s++) col += 1;
    const tones = [...v, ...v.map((t) => t + 7), ...v.map((t) => t - 7)];
    // the nearest chord note to the last one, not the same one twice in a row (a line moves)
    const options = tones.filter((t) => t !== last).sort((a, b) => Math.abs(a - last) - Math.abs(b - last));
    let deg = options[0];
    // the last note of the bar: a passing step toward the next bar's chord, sometimes
    if (i === rhythm.length - 1 && rhythm.length > 1 && rng() < 0.4) deg = last + (ch[(j + 1) % 4][0] > last ? 1 : -1);
    hits.push({ col, deg });
    last = deg;
  }));
  return { hits, name: `counter-melody ${rhythm.length} a bar` };
}

function answer(rng, roots, leadMasks) {
  if (!(leadMasks ?? []).some(Boolean)) return { ...pulse(rng, roots, leadMasks), name: 'answer (no lead: pulse)' };
  const ch = chords(roots, colours(rng));
  const hits = [];
  ch.forEach((v, j) => {
    let made = 0;
    for (let at = 0; at < 7 && made < 2; at++) {
      const col = j * 8 + at;
      // where a rest in the lead starts, the cine answers
      if (!leadAt(leadMasks, col) && (at === 0 || leadAt(leadMasks, col - 1))) {
        v.forEach((deg) => hits.push({ col, deg }));
        made += 1;
        at += 2;
      }
    }
  });
  return { hits, name: 'answers the lead' };
}

// The genre's cine style (programs.js: pad, stab, pulse) picks which kinds
// are likely; every call can give a different one.
// Sparse kinds only (his ask 2026-12-10): stab genres (techno, house) lean on
// answers, the rest on pads.
export const SPARSE_KINDS = ['pad', 'counter', 'answer'];
export function chooseKind(rng, style, room = 0) {
  if (room > 0) return pick(['pad', 'pad', 'pad', 'counter'], rng); // brighter: wide pads (his ask 2026-12-22)
  if (style === 'stab') return pick(['answer', 'answer', 'pad', 'counter'], rng);
  if (style === 'pulse') return pick(['pad', 'counter', 'counter', 'answer'], rng);
  return pick(['pad', 'pad', 'counter', 'answer', 'pad'], rng);
}

// A cine part: { kind, name, hits: [{ col, deg }], gate }.
export function writeCine(rng, { kind, roots, leadMasks = null }) {
  // under a lead that fills every 8th, parts that hide in its rests would vanish: hold long notes instead
  if (leadFull(leadMasks) && ['arp', 'pulse', 'answer'].includes(kind)) kind = pick(['pad', 'counter'], rng);
  const write = { pad, pulse, arp, counter, answer }[kind] ?? pad;
  const w = write(rng, roots, leadMasks);
  return { kind, name: w.name, hits: w.hits, gate: CINE_GATE[kind] ?? 100 };
}
