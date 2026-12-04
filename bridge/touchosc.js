// TouchOSC -> the bridge, over OSC. The Drummer page ("Crowd Drum Lab.tosc"
// next to his set, built by ~/dev/touchosc-ableton/scripts/build_crowd_lab.py)
// sends here, and the bridge answers on the sender's receive port so its
// labels show what plays.
//
// In:  /groove/genre/<id> (the genre row: techno, house, breaks, dnb),
//      /groove/var/<n> (the variation row, 1-6: the genre's programs),
//      /groove/move/<id> (the move row: moves.js one-shots and toggles,
//      spices.js), /groove/yours (evolve what the Chronology devices hold
//      now), /groove/off, /groove/more, /groove/less, /groove/hold,
//      /groove/prog/<id> (any program by id), /conductor/start,
//      /conductor/stop. A button sends 1 when pressed; only the press counts.
// Out: /groove/status, /groove/now, /groove/about, /groove/bar,
//      /groove/note, /groove/hold (text), /groove/genreon/<id>,
//      /groove/varname/<n> (the program on variation button n),
//      /groove/varon/<n>, /groove/moveon/<id> (PLAYING, NEXT, ON, WAITING ...).
import dgram from 'node:dgram';
import { appendFile } from 'node:fs/promises';
import { decode, encode } from './osc.js';
import { GENRES, VARIATIONS } from '../conductor/programs.js';
import { SPICES } from '../conductor/spices.js';
import { ONE_SHOTS, TOGGLES } from '../conductor/moves.js';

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

export function startTouchOsc({ conductor, actions, verdictFile, port = TOUCHOSC_PORT, replyPort = TOUCHOSC_REPLY_PORT }) {
  const sock = dgram.createSocket('udp4');
  let ipad = null; // the address the last message came from
  let shown = {};

  const say = (address, text) => {
    if (!ipad || shown[address] === text) return;
    shown[address] = text;
    sock.send(encode(address, [text]), replyPort, ipad);
  };

  const show = () => {
    const st = conductor.state();
    const g = st.lab;
    const next = st.launch?.next;
    say('/groove/status', `${st.running ? 'PLAYING' : 'STOPPED'}${g ? ` · ${g.bpm ? `${g.bpm} BPM` : 'your tempo'}` : ' · the set'}${next ? ` · NEXT: ${next.name} at bar ${next.bar}` : ''}`);
    say('/groove/now', g ? g.name : 'The set plays. Press a groove.');
    say('/groove/about', g ? wrap(g.about, 110) : '');
    say('/groove/bar', g ? `cycle ${g.cycle} · bar ${g.bar}/32 · level ${g.level}` : '');
    say('/groove/note', g ? wrap(g.note.split('; ').slice(1).join(' · ') || 'the core groove', 110) : '');
    say('/groove/hold', g?.hold ? 'HOLDING: save it in Selfie now' : '');
    // the genre row and the variation row (the genre shown may not be the one that plays yet)
    const rows = conductor.performer.drummer.rows();
    for (const x of GENRES) say(`/groove/genreon/${x.id}`, g?.genre === x.id ? '● PLAYING' : rows.genre === x.id ? 'SHOWN BELOW' : '');
    for (let n = 1; n <= VARIATIONS; n++) {
      const v = rows.variations[n - 1];
      say(`/groove/varname/${n}`, v ? `${v.short}\n${v.bpm} BPM` : '');
      say(`/groove/varon/${n}`, !v ? '' : g?.id === v.id ? '● PLAYING' : next?.name === v.name ? `NEXT · bar ${next.bar}` : '');
    }
    // the move row
    for (const m of ONE_SHOTS) {
      const w = g?.waiting?.id === m.id ? g.waiting : null;
      say(`/groove/moveon/${m.id}`, g?.active?.id === m.id ? '● NOW' : w ? (w.in === 0 ? 'NEXT BAR' : `IN ${w.in + 1} BARS`) : '');
    }
    for (const t of TOGGLES) say(`/groove/moveon/${t.id}`, g?.toggles.includes(t.id) ? 'ON' : '');
    for (const sp of SPICES) say(`/groove/moveon/${sp.id}`, g?.spices.includes(sp.id) ? 'ON' : '');
  };

  const steer = (words) => saveVerdict(verdictFile, conductor.steer(words).verdict);

  const handle = async (address, args) => {
    const press = args.length === 0 || Number(args[0]) > 0.5;
    if (!press) return;
    let m = address.match(/^\/groove\/prog\/([\w-]+)$/);
    if (m) return steer(`groove ${m[1]}`);
    m = address.match(/^\/groove\/(genre|var|move)\/([\w-]+)$/);
    if (m) return steer(`groove ${m[1]} ${m[2]}`);
    m = address.match(/^\/groove\/spice\/([\w-]+)$/);
    if (m) return steer(`groove spice ${m[1]}`);
    if (address === '/groove/yours') return actions.yours();
    m = address.match(/^\/groove\/(\w+)$/);
    if (m && WORDS.includes(m[1])) return steer(`groove ${m[1]}`);
    if (address === '/conductor/start') return actions.conductor({ run: true });
    if (address === '/conductor/stop') return actions.conductor({ run: false });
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

  // keep the labels current as the bars go by
  const timer = setInterval(show, 500);
  timer.unref();
  return { close: () => (clearInterval(timer), sock.close()) };
}
