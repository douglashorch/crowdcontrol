// The groove bar: the strip at the top of the iPad page (his ask 2026-12-12:
// "those are really great visual cues ... to see what you're going to be
// doing next"; colour by the kind of move; large text, few words).
//
// Pure: conductor.state() -> what the strip shows.
//   sec     { text, color }  what plays now, in the colour of its kind
//   bar     '13 / 32'
//   next    { text, color }  the next thing that comes, and in how many bars
//   now     the groove's name and drum level
//   knobs   what the knob gestures do now (conductor/gestures.js, bandhands.js)
//   status  HOLD, or Live's bar and beat
//   cells   16 cells, one per bar: { color, now, past }: bars 1-16, then
//           17-32, so the bar that plays travels across the whole track.
//           Every bar has a colour (seen in TouchOSC 2026-12-12: a track
//           with dark bars to come reads as empty): green for the plain
//           groove, the colour of its kind where something happens. Played
//           bars are dimmed. The cells touch, so the bars of one move read
//           as one block.
//   numbers the bar numbers under cells 1, 5, 9 and 13
//
// One colour per kind of move, the same on the move buttons
// (build_crowd_lab.py reads COLORS and KIND from here):
export const COLORS = {
  g: { name: 'green', hex: '#22c55e', means: 'the groove' },
  y: { name: 'yellow', hex: '#facc15', means: 'fill' },
  o: { name: 'orange', hex: '#f97316', means: 'big fill, build' },
  c: { name: 'cyan', hex: '#22d3ee', means: 'take-away' },
  k: { name: 'pink', hex: '#f472b6', means: 'answer bar' },
  b: { name: 'blue', hex: '#3b82f6', means: 'breakdown' },
  r: { name: 'red', hex: '#ef4444', means: 'drop, turn' },
  p: { name: 'purple', hex: '#a855f7', means: 'switch' },
};
export const WHITE = 'w'; // text only: stopped, nothing coming
export const TEXT_COLORS = [...Object.keys(COLORS), WHITE];
export const CELLS = 16; // the track shows 16 bars at a time (his call 2026-12-12)
const CYCLE = 32;
const WINDOW_STEP = 16; // bars 1-16, then 17-32: the bar that plays travels across the whole track

// kind of move (drummer.ahead(), moves.js ids, the set's sections) -> colour
export const KIND = {
  groove: 'g', lab: 'g', intro: 'g',
  small: 'y', fill: 'y',
  big: 'o', bigfill: 'o', build: 'o',
  away: 'c',
  answer: 'k', peak: 'k',
  breakdown: 'b', break: 'b', strip: 'b',
  drop: 'r', turn: 'r',
  switch: 'p',
};

// Inside a section of the set, per 4 bars (his note 2026-12-12: a build is
// not 16 bars of fill colour). A build plays 8 bars of groove with more
// parts, then rises for 8 (performer.js SECTIONS: its energy goes up at bar
// 9). A drop is the impact, then 12 bars at peak level.
const QUARTERS = { build: ['g', 'g', 'o', 'o'], drop: ['r', 'k', 'k', 'k'] };
const colorAt = (section, k) => QUARTERS[section]?.[Math.floor(k / 4)] ?? KIND[section] ?? 'g';
const SECTION = { intro: 'INTRO', build: 'BUILD', groove: 'GROOVE', peak: 'PEAK', break: 'BREAKDOWN', strip: 'NO DRUMS', drop: 'DROP' };
const AFTER = { intro: ['build'], build: ['groove', 'peak'], groove: ['strip', 'break', 'build'], peak: ['strip', 'groove', 'break'], break: ['drop'], strip: ['build'], drop: ['groove', 'peak'] };
const EVENT = { small: 'FILL', big: 'BIG FILL', turn: 'TURN' };

const inBars = (n) => (n <= 1 ? 'NEXT BAR' : `${n} BARS`);
// 'the hats go out' -> 'HATS OUT'
function awayWords(words) {
  if (/hats and percussion/.test(words)) return 'TOPS OUT';
  if (/hats/.test(words)) return 'HATS OUT';
  if (/percussion/.test(words)) return 'PERC OUT';
  if (/kick/.test(words)) return 'LOW KICK OUT';
  return 'TAKE-AWAY';
}
const eventWords = (e) => (e.kind === 'away' ? awayWords(e.words) : EVENT[e.kind] ?? String(e.kind).toUpperCase());

const empty = (n = CELLS) => Array.from({ length: n }, () => ({ color: null, now: false, past: false }));
// the 16 bars to show, from a longer row of cells; at = the bar that plays (0-based)
function windowOf(cells, at, wrap = null) {
  const start = Math.max(0, Math.floor(Math.max(0, at) / WINDOW_STEP) * WINDOW_STEP);
  const shown = Array.from({ length: CELLS }, (_, k) => cells[start + k] ?? { color: null, now: false, past: false });
  const numbers = [0, 4, 8, 12].map((k) => (start + k < cells.length ? String(wrap ? ((start + k) % wrap) + 1 : start + k + 1) : ''));
  return { cells: shown, numbers };
}

export function grooveBar(st, clock = null) {
  const live = clock && clock.source !== 'none' ? (clock.playing ? `LIVE ${clock.bar}.${clock.beat}` : 'LIVE STOPPED') : 'NO CLOCK';
  const out = { sec: { text: 'STOPPED', color: WHITE }, bar: '', next: { text: '', color: WHITE }, now: '', knobs: '', status: live, cells: empty(), numbers: ['1', '5', '9', '13'] };
  const g = st?.lab;
  const launch = st?.launch?.next;
  const queued = launch ? { text: `${String(launch.name).toUpperCase()} · BAR ${launch.bar}`, color: 'g' } : null;

  if (g) {
    const b = (g.bar ?? 0) - 1; // 0-31, -1 before the first bar
    const ahead = g.ahead ?? [];
    const total = CYCLE + WINDOW_STEP; // this cycle and the first 8 bars of the next
    const cells = empty(total);
    for (let n = 0; n < total; n++) {
      const e = ahead[n];
      cells[n] = { color: e ? KIND[e.kind] : 'g', now: n === b, past: n < b };
    }
    // a one-shot (the move row) paints its own bars over the plan
    const paint = (from, len, id) => {
      for (let n = Math.max(0, from); n < Math.min(total, from + Math.max(1, len)); n++) cells[n].color = KIND[id] ?? 'p';
    };
    for (const [n, id] of Object.entries(g.did ?? {})) if (cells[n]) cells[n].color = KIND[id] ?? 'p'; // what a pressed move played stays
    const a = g.active;
    if (a) paint(b - (a.k ?? 0), a.len ?? 1, a.id);
    const w = g.waiting;
    if (w && w.in !== null && w.in !== undefined) paint(b + w.in + 1, g.waitLen ?? 1, w.id);

    const e = b >= 0 ? ahead[b] : null;
    if (a) out.sec = { text: `${String(a.name).toUpperCase()}${(a.len ?? 1) > 1 ? ` ${(a.k ?? 0) + 1}/${a.len}` : ''}`, color: KIND[a.id] ?? 'p' };
    else if (e && e.kind !== 'answer') out.sec = { text: eventWords(e), color: KIND[e.kind] };
    else out.sec = { text: 'GROOVE', color: 'g' };
    Object.assign(out, windowOf(cells, b, CYCLE));
    out.bar = b >= 0 ? `${b + 1} / ${CYCLE}` : '';

    // what comes next: a pressed move, a queued groove, else the drummer's plan
    if (w && w.in !== null && w.in !== undefined) out.next = { text: `${String(w.name).toUpperCase()} · ${inBars(w.in + 1)}`, color: KIND[w.id] ?? 'p' };
    else if (queued) out.next = queued;
    else {
      let n = b + 1;
      while (n < total && !(ahead[n] && ahead[n].kind !== 'answer')) n++;
      out.next = n < total ? { text: `${eventWords(ahead[n])} · ${inBars(n - b)}`, color: KIND[ahead[n].kind] } : { text: 'NEW CYCLE · NEXT BAR', color: 'g' };
    }
    out.now = `${String(g.name).toUpperCase()} · LEVEL ${g.level}`;
    out.knobs = st.hands?.now ? `KNOBS: ${st.hands.now}` : st.hands?.on === false ? 'KNOBS: hands off' : '';
    if (g.hold) out.status = 'HOLD';
    return out;
  }

  const m = st?.music;
  if (!m?.running) {
    if (queued) out.next = queued;
    return out;
  }
  // The set plays its own song form. The track rolls on across the sections
  // (his ask 2026-12-12: "it just keeps rolling"): 16 bars of the set's own
  // bar count, each bar in the colour of its section, so a section of 8 bars
  // is a block 8 bars wide. The page turns every 16 bars, not per section.
  const at = m.bar - 1; // 0-based bar in this section
  const color = colorAt(m.section, at);
  const played = Math.max(1, m.played ?? m.bar); // bars played so far, 1 = the first
  const start = Math.floor((played - 1) / CELLS) * CELLS + 1; // the page's first bar
  const trail = m.trail ?? [];
  const nx = m.next ?? null;
  const cells = [];
  const sectionBar = []; // the bar within its section, per cell (for the numbers)
  for (let a = start; a < start + CELLS; a++) {
    const d = a - played; // 0 = now, below 0 = played, above 0 = to come
    let c = null;
    let k = null;
    if (d < 0) {
      const t = trail[trail.length - 1 + d];
      if (t) [c, k] = [colorAt(t.section, t.k), t.k];
      else if (at + d >= 0) [c, k] = [colorAt(m.section, at + d), at + d];
    } else if (at + d < m.of) [c, k] = [colorAt(m.section, at + d), at + d];
    else if (nx && at + d - m.of < nx.len) [c, k] = [colorAt(nx.section, at + d - m.of), at + d - m.of];
    cells.push({ color: c, now: d === 0, past: d < 0 });
    sectionBar.push(k);
  }
  out.cells = cells;
  out.numbers = [0, 4, 8, 12].map((i) => (sectionBar[i] === null ? '' : String(sectionBar[i] + 1)));
  out.sec = { text: SECTION[m.section] ?? String(m.section).toUpperCase(), color };
  out.bar = `${m.bar} / ${m.of}`;
  const left = m.of - m.bar + 1;
  if (m.dropIn !== null && m.dropIn !== undefined) out.next = { text: `DROP · ${inBars(m.dropIn)}`, color: 'r' };
  else if (queued) out.next = queued;
  else if (nx) out.next = { text: `${SECTION[nx.section] ?? String(nx.section).toUpperCase()} · ${inBars(left)}`, color: KIND[nx.section] ?? 'g' };
  else {
    const opts = AFTER[m.section];
    out.next = opts ? { text: `${opts.map((x) => SECTION[x]).join(' / ')} · ${inBars(left)}`, color: opts.length === 1 ? KIND[opts[0]] : WHITE } : { text: '', color: WHITE };
  }
  out.now = 'THE SET PLAYS';
  return out;
}
