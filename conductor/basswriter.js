// The bass writer: writes the BASS for its Crowd Melody device as a simple
// 4-bar bass part on the 4 chord roots (his ask 2026-12-10: "those bass parts
// should be simple bass parts ... play like a bass part"). The Scaler bass
// line still chooses the chords (scalerplayer.js deviceRoots); this writes
// what the bass plays on them.
//
// The rules:
//   - 1 to 4 notes a bar, never more. Rests are part of the line.
//   - the bar's first note is the chord's root, on the beat (or just after
//     it, for an offbeat bass).
//   - other notes: the root again, its octave, or its 5th. Nothing else,
//     except one step into the next loop's first root at the very end
//     (a walk-in), in some styles.
//
// Styles (columns are 8ths, 0-7 in a bar; the device's Gate = note length):
//   anchor   the root on beat 1, held                     1 a bar
//   half     the root on beats 1 and 3 (3: root or 5th)   2 a bar
//   four     the root on every beat, with the kick        4 a bar (techno, house)
//   push     the root on 1, again on the "and" of 2       2 a bar   } not chosen:
//   pulse    3+3+2: on 1, the "and" of 2, and 4           3 a bar   } notes between
//   offbeat  between the kicks: the "and" of every beat   4 a bar   } the kicks
// His ruling 2026-12-11: the bass device follows the kick lane (Z), so only
// the ON-BEAT styles are chosen (anchor, half, four), and the walk-in lands
// on beat 4. A liked melody with an older off-beat bass still plays it, on
// the lead's 8th-note lane (scalerplayer.js).
// How busy it may be follows the genre (plays.bass: 1 = sparse ... 3+ =
// busier) and the genre's lead style (techno riffs and melodic arps get the
// rolling styles, the rest the held ones).

const pick = (list, rng) => list[Math.floor(rng() * list.length) % list.length];

export const BASS_STYLES = {
  anchor: { at: [0], gate: 380 },
  half: { at: [0, 4], gate: 330 },
  four: { at: [0, 2, 4, 6], gate: 160 },
  push: { at: [0, 3], gate: 240 },
  pulse: { at: [0, 3, 6], gate: 190 },
  offbeat: { at: [1, 3, 5, 7], gate: 70 },
};
export const BASS_MAX_PER_BAR = 4;
export const ON_BEAT_STYLES = ['anchor', 'half', 'four'];

// Which styles a genre may get.
export function chooseBassStyle(rng, { plays = 2, leadStyle } = {}) {
  let pool;
  if (leadStyle === 'riff') pool = ['four', 'four', 'half']; // techno: driving
  else if (leadStyle === 'arp') pool = ['four', 'half', 'half', 'anchor']; // melodic techno
  else pool = ['half', 'anchor', 'four'];
  if (plays <= 1) pool = pool.filter((s) => BASS_STYLES[s].at.length <= 2);
  if (!pool.length) pool = ['half', 'anchor'];
  return pick(pool, rng);
}

// A bass part: { style, name, hits: [{ col, deg }], gate }.
// roots = the 4 bars' chord roots in scale steps (0-6 from the key's home).
export function writeBass(rng, { roots, style }) {
  const s = BASS_STYLES[style] ?? BASS_STYLES.half;
  const octaves = rng() < 0.5; // some lines jump to the octave on a weak note
  const fifth = rng() < 0.4; // some lines touch the 5th on beat 3
  const walk = rng() < 0.5; // some lines step into the next loop
  const hits = [];
  roots.forEach((r, b) => {
    s.at.forEach((at, i) => {
      let deg = r;
      if (i > 0 && at === 4 && fifth) deg = r + 4; // beat 3: the 5th
      else if (i > 0 && i % 2 === 1 && octaves && s.at.length >= 3) deg = r + 7; // a weak note: the octave
      hits.push({ col: b * 8 + at, deg });
    });
  });
  // the walk-in: the last note of the loop steps into bar 1's root
  if (walk && s.at.length <= 3) {
    const home = roots[0];
    const from = home >= 1 && rng() < 0.5 ? home - 1 : home + 1;
    const last = hits.filter((h) => h.col >= 24);
    const col = 30; // beat 4 of the last bar: on the kick
    if (!last.some((h) => h.col === col)) hits.push({ col, deg: from });
  }
  return { style, name: `bass ${style}${walk && s.at.length <= 3 ? ' walking in' : ''}`, hits, gate: s.gate };
}
