// TouchOSC -> the bridge, over OSC. The CROWD CONTROL layout ("Crowd Control.tosc"
// next to his set, built by ~/dev/touchosc-ableton/scripts/build_crowd_lab.py;
// it was the Drum Lab page until 2026-12-03) has two pages: CONTROL (the
// grooves, moves and melody) and CROWD (what the browser panel shows: the
// relay, the votes and the five crowd macros, 2026-12-04). It sends here, and
// the bridge answers on the sender's receive port so its labels show what plays.
//
// In (CONTROL page):
//      /groove/genre/<id> (the genre row: techno, melodic, house, breaks),
//      /groove/var/<n> (the variation row: the genre's programs),
//      /groove/move/<id> (the move row: moves.js one-shots and toggles,
//      spices.js), /groove/yours (evolve the drums the Chronology devices
//      hold now), /groove/onoff (GROOVE ON/OFF: off, or the last groove again), /groove/more (more drums), /groove/less (fewer
//      drums), /groove/hold (freeze the drum pattern as it is),
//      /groove/prog/<id> (any program by id), /conductor/start,
//      /conductor/stop. A button sends 1 when pressed; only the press counts.
//      The MELODY row: /set/newmelody (new bass, lead and cine together, at
//      the top of the next 4-bar loop), /set/evolve (EVOLVE on or off),
//      /set/restore (CROWD TO NEUTRAL: the moods return over 8 bars), /set/crowd/up, /set/crowd/down
//      (the Crowd knob, 10 % steps), /set/like (save the bass, lead and
//      cine that play now as a favorite), /set/dislike (ban them; a new
//      melody comes in), /set/favorite (the next favorite, at the top of the
//      next 4-bar loop) (his ask 2026-12-10, favorites.js), /set/autotrigger
//      (the bridge rides the Crowd Melody Trigger knobs; crowd-trigger.js).
// In (CROWD page): /crowd/<axis>/freeze, /crowd/<axis>/inf/up|down
//      (the mood's limit, 10% steps), /crowd/reaction/up|down, /crowd/fade/up|down
//      (one step of the Host's knob), /crowd/reset, /crowd/glide/up|down (1 s steps).
// Out (CONTROL): /groove/hold (text), /groove/genreon/<id>,
//      /groove/varname/<n>, /groove/varon/<n>, /groove/moveon/<id>,
//      /set/crowd, /set/newmelodyon, /set/evolveon, /set/likeon,
//      /set/dislikeon, /set/mixon, /set/autotriggeron,
//      the groove bar at the top (groovebar.js): /song/sec/<colour> and
//      /song/nx/<colour> (text: what plays, what comes next), /song/bar,
//      /song/now, /song/knobs, /song/status, the 16 cells
//      /song/c/<1-16>/<colour>, /now, /past (1 or 0) and their bar
//      numbers /song/n/<1-4>.
// Out (CROWD): /crowd/relay, /crowd/voting, /crowd/last (text),
//      /crowd/k/crowd|reaction|fade|glide (the knobs' values, text),
//      /crowd/<axis>/room and /crowd/<axis>/out (0-1, 0.5 = neutral: what the
//      crowd asks for, and what the limits let through), /crowd/<axis>/info, /crowd/<axis>/inf,
//      /crowd/<axis>/freezeon.
// Out (every button): "/lit" + the button's own address, 1 or 0: the light
//      over the button. On for a moment when the bridge receives the press
//      (so he sees it arrived), blinking while the press waits for its bar,
//      on while the thing plays or is switched on.
import dgram from 'node:dgram';
import { appendFile } from 'node:fs/promises';
import { saveFile } from './savefile.js';
import { readFileSync } from 'node:fs';
import { decode, encode, f } from './osc.js';
import { GENRES, VARIATIONS } from '../conductor/programs.js';
import { SPICES } from '../conductor/spices.js';
import { ONE_SHOTS, TOGGLES } from '../conductor/moves.js';
import { textureOf } from '../conductor/band.js';
import { BUTTONS } from '../shared/buttons.js';
import { REACTION, FADE, tapsText, fadeText } from '../shared/crowdknobs.js';
import { grooveBar, COLORS, TEXT_COLORS, CELLS } from './groovebar.js';

export const TOUCHOSC_PORT = 9110; // the bridge listens here
export const TOUCHOSC_REPLY_PORT = 9111; // TouchOSC's receive port

// Keep each verdict, so the next session can read what he liked.
export function saveVerdict(file, verdict) {
  if (!verdict) return Promise.resolve();
  const line = JSON.stringify({ at: new Date().toISOString(), ...verdict });
  return appendFile(file, line + '\n').catch((err) => console.log(`[groove] could not save the verdict: ${err.message}`));
}

// Break long text into lines (TouchOSC labels do not wrap on their own).
export function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

const WORDS = ['off', 'more', 'less', 'fill', 'drop', 'switch', 'hold'];

// The song strip, as the browser panel shows it (bridge/panel/index.html).
const NAMES = { intro: 'INTRO', build: 'BUILD', groove: 'GROOVE', peak: 'PEAK', break: 'BREAKDOWN', strip: 'NO DRUMS', drop: 'DROP', lab: 'GROOVE' };
const NEXT = { intro: ['build'], build: ['groove', 'peak'], groove: ['no drums', 'breakdown', 'build'], peak: ['no drums', 'groove', 'breakdown'], break: ['drop'], strip: ['build'], drop: ['groove', 'peak'] };

export function songStrip(m, clock) {
  const live = clock && clock.source !== 'none' ? `Live: bar ${clock.bar} · beat ${clock.beat}${clock.playing ? '' : ' (stopped)'}` : 'Live: no clock yet (press Play)';
  if (!m?.running) return { section: 'STOPPED', bar: '', next: '', drop: '', live, phrases: [0, 0, 0, 0], labels: ['', '', '', ''] };
  const q = m.of / 4;
  const left = m.of - m.bar + 1;
  const bars = `${left} bar${left === 1 ? '' : 's'}`;
  return {
    section: NAMES[m.section] ?? String(m.section).toUpperCase(),
    bar: `bar ${m.bar} of ${m.of}`,
    next: m.section === 'lab' ? `the groove's cycle starts again in ${bars}` : `then ${(NEXT[m.section] ?? []).join(' or ')} in ${bars}`,
    drop: m.dropIn !== null && m.dropIn !== undefined ? (m.dropIn <= 1 ? 'DROP NOW' : `DROP IN ${m.dropIn} BARS`) : '',
    live,
    phrases: [0, 1, 2, 3].map((i) => Math.max(0, Math.min(1, (m.bar - i * q) / q))),
    labels: [0, 1, 2, 3].map((i) => `bars ${i * q + 1}-${(i + 1) * q}`),
  };
}

const pct = (v) => `${Math.round((v ?? 0) * 100)}%`;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

export function startTouchOsc({ conductor, actions, verdictFile, panel = null, port = TOUCHOSC_PORT, replyPort = TOUCHOSC_REPLY_PORT, addressFile = null, starting = () => false, ending = () => false }) {
  const sock = dgram.createSocket('udp4');
  let ipad = null; // the address the last message came from
  // ... kept in a file: after a restart of the bridge the page moves on by
  // itself, without a press first (his report 2026-12-22)
  if (addressFile) {
    try {
      ipad = JSON.parse(readFileSync(addressFile, 'utf8')).address ?? null;
    } catch {
      // first time
    }
  }
  let shown = {};
  const flashed = new Map(); // button address -> the time its press-flash ends
  const waitingFor = new Map(); // words waiting in conductor.later -> the button that sent them
  let launchBtn = null; // the genre or variation button whose groove waits for its bar
  const FLASH_MS = 350;

  // value: text, or a number 0-1 (sent as a float, for the bars)
  const say = (address, value) => {
    const key = String(value);
    if (!ipad || shown[address] === key) return;
    shown[address] = key;
    sock.send(encode(address, [typeof value === 'number' ? f(value) : value]), replyPort, ipad);
  };

  // The 16 cells are 160 lamps: they go out only when they change, and all
  // again every few seconds (so a page opened later fills in), not after
  // every press like the labels.
  let cellShown = {};
  const cellSay = (address, value) => {
    if (!ipad || cellShown[address] === value) return;
    cellShown[address] = value;
    sock.send(encode(address, [f(value)]), replyPort, ipad);
  };
  // (the labels too: a page opened or reloaded fills in by itself, without a press)
  const cellTimer = setInterval(() => {
    cellShown = {};
    shown = {};
  }, 4000);
  cellTimer.unref();

  const show = () => {
    const st = conductor.state();
    const ps = panel?.() ?? null;
    const g = st.lab;
    const next = st.launch?.next;
    say('/pin/frozen', st.frozen ? 'FROZEN: nothing changes by itself' : st.freezeDue ? 'freezing on the next plain bar' : '');
    say('/pin/level', st.thick ? `${st.thick > 0 ? 'THICKER' : 'THINNER'} ${Math.abs(st.thick)} of 6` : 'as written');
    // the groove bar at the top (groovebar.js): large words in the colour of
    // their kind (one label per colour, stacked: only one holds the text),
    // and 16 cells, one per bar (one lamp per colour, stacked)
    const gb = grooveBar(st, ps?.conductor?.clock);
    if (starting()) {
      gb.sec = { text: 'STARTING', color: 'g' };
      gb.now = 'reading your settings';
    }
    if (ending()) {
      gb.sec = { text: 'ENDING', color: 'g' };
      gb.now = 'your own settings come back, one track a bar';
    }
    if (st.running && !st.section) gb.sec = { text: 'READY', color: 'g' }; // on, waiting for Live's Play
    // the drum tracks do not hear the live notes: a fill would only be a hole (bridge.js checkDrumIns)
    if (ps?.drumNotes?.ok === false) gb.status = 'FILLS SILENT: DRUM TRACKS HAVE NO INPUT';
    for (const c of TEXT_COLORS) {
      say(`/song/sec/${c}`, gb.sec.color === c ? gb.sec.text : '');
      say(`/song/nx/${c}`, gb.next.color === c ? gb.next.text : '');
    }
    say('/song/bar', gb.bar);
    say('/song/now', gb.now);
    say('/song/knobs', gb.knobs);
    say('/song/status', gb.status);
    gb.numbers.forEach((n, i) => say(`/song/n/${i + 1}`, n));
    gb.cells.forEach((cell, i) => {
      for (const c of Object.keys(COLORS)) cellSay(`/song/c/${i + 1}/${c}`, cell.color === c ? 1 : 0);
      cellSay(`/song/c/${i + 1}/now`, cell.now ? 1 : 0);
      cellSay(`/song/c/${i + 1}/past`, cell.past ? 1 : 0);
    });
    // the genre row and the variation row (the genre shown may not be the one that plays yet)
    const rows = conductor.performer.drummer.rows();
    for (const x of GENRES) say(`/groove/genreon/${x.id}`, g?.genre === x.id ? '● PLAYING' : rows.genre === x.id ? 'SHOWN BELOW' : '');
    for (let n = 1; n <= VARIATIONS; n++) {
      const v = rows.variations[n - 1];
      say(`/groove/varname/${n}`, v ? v.short : '');
      say(`/groove/varon/${n}`, !v ? '' : g?.id === v.id ? '● PLAYING' : next?.name === v.name ? `NEXT · bar ${next.bar}` : '');
    }
    // the move row
    // (the breakdown also says which texture the band strips to: conductor/band.js)
    const band = conductor.state().band ?? {};
    for (const m of ONE_SHOTS) {
      const w = g?.waiting?.id === m.id ? g.waiting : null;
      let line = g?.active?.id === m.id ? '● NOW' : w ? (w.in === 0 ? 'NEXT BAR' : `IN ${w.in + 1} BARS`) : '';
      if (m.id === 'breakdown') {
        const tex = g?.active?.id === 'breakdown' && band.now?.startsWith('Breakdown: ') ? band.now.slice(11) : w ? textureOf(w.n ?? 0).name : `next: ${band.nextBreakdown ?? ''}`;
        line = line ? `${line} · ${tex}` : tex;
      }
      say(`/groove/moveon/${m.id}`, line);
    }
    for (const t of TOGGLES) say(`/groove/moveon/${t.id}`, g?.toggles.includes(t.id) ? 'ON' : '');
    for (const sp of SPICES) say(`/groove/moveon/${sp.id}`, g?.spices.includes(sp.id) ? 'ON' : '');
    // the light over every button (see the top of this file)
    const nowMs = Date.now();
    const blink = Math.floor(nowMs / 250) % 2 === 0;
    const done = new Set();
    const lit = (address, { on = false, waiting = false } = {}) => {
      done.add(address);
      say(`/lit${address}`, (flashed.get(address) ?? 0) > nowMs ? 1 : waiting ? (blink ? 1 : 0) : on ? 1 : 0);
    };
    for (const w of [...waitingFor.keys()]) if (!conductor.later?.includes(w)) waitingFor.delete(w);
    const queued = new Set(waitingFor.values());
    if (!next) launchBtn = null;
    for (const x of GENRES) lit(`/groove/genre/${x.id}`, { on: g?.genre === x.id, waiting: launchBtn === `/groove/genre/${x.id}` });
    for (let n = 1; n <= VARIATIONS; n++) lit(`/groove/var/${n}`, { on: !!rows.variations[n - 1] && g?.id === rows.variations[n - 1].id, waiting: launchBtn === `/groove/var/${n}` });
    for (const m of ONE_SHOTS) lit(`/groove/move/${m.id}`, { on: g?.active?.id === m.id, waiting: g?.waiting?.id === m.id });
    for (const t of [...TOGGLES, ...SPICES]) lit(`/groove/move/${t.id}`, { on: !!(g?.toggles.includes(t.id) || g?.spices.includes(t.id)), waiting: queued.has(`/groove/move/${t.id}`) });
    lit('/groove/hold', { on: !!st.frozen, waiting: !!st.freezeDue });
    lit('/pin/thin', { on: st.thick < 0 });
    lit('/pin/thick', { on: st.thick > 0 });
    lit('/groove/more', { waiting: queued.has('/groove/more') });
    lit('/groove/less', { waiting: queued.has('/groove/less') });
    lit('/conductor/start', { on: !!st.running, waiting: starting() });
    lit('/set/like', { on: !!st.scaler?.favorites?.now }); // lit while a favorite plays
    lit('/groove/onoff', { on: !!g, waiting: queued.has('/groove/onoff') }); // lit while a groove plays
    lit('/set/autotrigger', { on: !!st.trigger?.auto });
    for (const a of flashed.keys()) if (!done.has(a)) lit(a); // every other button: the press-flash only
    // the MELODY row
    const sc = st.scaler ?? {};
    say('/set/crowd', pct(st.master ?? 1));
    say('/set/newmelodyon', sc.newAt ? `COMES IN AT BAR ${sc.newAt}` : '');
    const nu = sc.untilNew;
    say('/set/evolveon', !sc.evolve ? 'off' : `● ON${nu === null ? '' : nu <= 8 ? ' · thinning out: new melody next' : ` · new melody in ${nu} bars`}`);
    const fv = sc.favorites ?? { liked: 0, banned: 0 };
    say('/set/likeon', fv.now ? `♥ FAVORITE ${fv.now} · ${fv.liked} saved` : `${fv.liked} saved`);
    say('/set/dislikeon', `${fv.banned} banned`);
    const tg = st.trigger;
    const who = (k, l) => (tg?.parts?.[k] ? `${l} ${tg.parts[k].who === 'you' ? `YOU ${tg.parts[k].home}%` : `${tg.parts[k].now}%`}` : null);
    say('/set/autotriggeron', !tg ? '' : [tg.auto ? (tg.growing ? '● ON · growing in' : '● ON') : 'off', ...['lead', 'cine', 'bass'].map((k, i) => who(k, 'LCB'[i]))].filter(Boolean).join(' · '));
    const ns = Math.round((fv.newShare ?? 0.6) * 100);
    say('/set/mixon', `NEW ${ns}% · LIKED ${100 - ns}%${fv.liked ? '' : ' (none liked yet)'}${fv.due ? ` · #${fv.due} AT BAR ${sc.newAt ?? '?'}` : ''}`);
    // the CROWD page
    if (!ps) return;
    say('/crowd/relay', ps.connected ? 'RELAY CONNECTED' : 'RELAY DISCONNECTED');
    say('/crowd/voting', `${ps.voting ?? 0} voting`);
    // the Host's eight knobs (shared/crowdknobs.js) and where the crowd is
    const k = ps.knobs ?? {};
    say('/crowd/k/crowd', `${k.crowd ?? 100} %`);
    say('/crowd/k/reaction', tapsText(REACTION[k.reaction] ?? 4));
    say('/crowd/k/fade', fadeText(FADE[k.fade] ?? 0));
    say('/crowd/k/glide', `${ps.glide} s`);
    const last = st.music?.moved ? BUTTONS.find((b) => b.id === st.music.moved) : null;
    say('/crowd/last', last ? `the last push: ${last.label ?? last.id}` : '');
    for (const a of ps.axes ?? []) {
      const asked = (st.crowdSteps?.[a.id] ?? 0) / 3; // -1..1, as voted
      const gets = st.crowdNow?.[a.id] ?? 0; // -1..1, what the limits let through
      const side = (v) => (Math.abs(v) < 0.005 ? 'neutral' : `${pct(Math.abs(v))} ${v < 0 ? a.low : a.high}`);
      say(`/crowd/${a.id}/room`, clamp01(0.5 + asked / 2));
      say(`/crowd/${a.id}/out`, clamp01(0.5 + gets / 2));
      say(`/crowd/${a.id}/info`, side(gets));
      say(`/crowd/${a.id}/inf`, `limit ${pct(a.influence)}`);
      say(`/crowd/${a.id}/freezeon`, a.freeze ? '● FROZEN' : '');
    }
  };

  // `from` = the button that sent the words, so its light can blink while they wait
  const steer = (words, from = null) => {
    const r = conductor.steer(words);
    if (from && conductor.later?.includes(words)) waitingFor.set(words, from);
    if (from && /^\/groove\/(genre|var)\//.test(from) && conductor.state().launch?.next) launchBtn = from;
    return saveVerdict(verdictFile, r.verdict);
  };
  const axis = (id) => panel?.()?.axes?.find((a) => a.id === id);

  const handle = async (address, args) => {
    const press = args.length === 0 || Number(args[0]) > 0.5;
    if (!press) return;
    flashed.set(address, Date.now() + FLASH_MS); // the bridge has the press: light the button
    let m = address.match(/^\/groove\/prog\/([\w-]+)$/);
    if (m) return steer(`groove ${m[1]}`);
    m = address.match(/^\/groove\/(genre|var|move)\/([\w-]+)$/);
    if (m) return steer(`groove ${m[1]} ${m[2]}`, address);
    m = address.match(/^\/groove\/spice\/([\w-]+)$/);
    if (m) return steer(`groove spice ${m[1]}`);
    if (address === '/groove/yours') return actions.yours();
    // GROOVE ON/OFF (his ask 2026-12-10): off, or the groove that played last
    if (address === '/groove/onoff') return steer(conductor.state().lab ? 'groove off' : 'groove again', address);
    // FREEZE ALL (the old HOLD address, so a page not yet reloaded works), THIN, THICKEN
    if (address === '/groove/hold') return actions.freeze();
    if (address === '/pin/thin') return actions.thicken(-1);
    if (address === '/pin/thick') return actions.thicken(1);
    m = address.match(/^\/groove\/(\w+)$/);
    if (m && WORDS.includes(m[1])) return steer(`groove ${m[1]}`, address);
    // the MELODY row
    if (address === '/set/newmelody') return steer('new melody');
    if (address === '/set/evolve') return steer('evolve melody');
    // (the address is the old PUT MY SETTINGS BACK one, so a page not yet reloaded works too; STOP puts his settings back)
    if (address === '/set/restore') return actions.neutral(8);
    if (address === '/set/like') return steer('like melody');
    if (address === '/set/dislike') return steer('dislike melody');
    if (address === '/set/favorite') return steer('favorite melody');
    if (address === '/set/mix/new') return steer('more new');
    if (address === '/set/mix/liked') return steer('more liked');
    if (address === '/set/autotrigger') return steer('auto trigger');
    m = address.match(/^\/set\/crowd\/(up|down)$/);
    if (m) {
      const a = panel?.()?.knobs?.crowd ?? 100;
      return actions.knobs({ crowd: Math.max(0, Math.min(100, Math.round((a + (m[1] === 'up' ? 10 : -10)) / 10) * 10)) });
    }
    if (address === '/conductor/start') return actions.conductor({ run: true });
    if (address === '/conductor/stop') return actions.conductor({ run: false });
    // the CROWD page
    if (address === '/crowd/reset') return actions.reset();
    m = address.match(/^\/crowd\/(reaction|fade)\/(up|down)$/); // one step of the knob
    if (m) return actions.knobs({ [m[1]]: Math.max(0, Math.min((m[1] === 'fade' ? FADE : REACTION).length - 1, (panel?.()?.knobs?.[m[1]] ?? 0) + (m[2] === 'up' ? 1 : -1))) });
    m = address.match(/^\/crowd\/glide\/(up|down)$/);
    if (m) return actions.glide({ seconds: Math.max(0, (panel?.()?.glide ?? 0) + (m[1] === 'up' ? 1 : -1)) });
    m = address.match(/^\/crowd\/(\w+)\/freeze$/);
    if (m) return actions.axis({ id: m[1], freeze: !axis(m[1])?.freeze });
    m = address.match(/^\/crowd\/(\w+)\/inf\/(up|down)$/);
    if (m) {
      const v = axis(m[1])?.influence ?? 0;
      return actions.axis({ id: m[1], influence: Math.round(clamp01(v + (m[2] === 'up' ? 0.1 : -0.1)) * 10) / 10 });
    }
  };

  sock.on('message', (buf, from) => {
    let msg;
    try {
      msg = decode(buf);
    } catch {
      return;
    }
    if (ipad !== from.address) {
      ipad = from.address;
      cellShown = {};
      if (addressFile) saveFile(addressFile, JSON.stringify({ address: ipad }) + '\n').catch(() => {});
      console.log(`[touchosc] ${ipad} is talking to the bridge`);
    }
    // Send every label again after each press: the page may be new (TouchOSC
    // restarted, another layout opened) even when the address is the same.
    shown = {};
    Promise.resolve(handle(msg.address, msg.args))
      .then(show)
      .catch((err) => console.log(`[touchosc] ${msg.address}: ${err.message}`));
  });
  sock.on('error', (err) => console.log(`[touchosc] port ${port}: ${err.message}`));
  sock.bind(port, () => console.log(`TouchOSC: listening on port ${port}, answering on ${replyPort}`));

  // keep the labels current as the bars go by (often: the beat shows at the top)
  const timer = setInterval(() => {
    try {
      show();
    } catch (err) {
      console.log(`[touchosc] labels: ${err.message}`);
    }
  }, 250);
  timer.unref();
  // The bridge is ending: the page says so instead of freezing on the last bar.
  const off = () => {
    clearInterval(timer);
    clearInterval(cellTimer);
    try {
      shown = {};
      show();
      say('/song/status', 'HOST OFF');
    } catch {
      // nothing to tell
    }
  };
  return { off, close: () => (clearInterval(timer), clearInterval(cellTimer), sock.close()) };
}
