// Small OSC client for AbletonOSC (port 11000). Sends from its own socket;
// queries open a short-lived socket on 11001, where AbletonOSC replies.
import dgram from 'node:dgram';

const LIVE = { host: '127.0.0.1', port: 11000 };
const REPLY_PORT = 11001;

const pad = (b) => Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]);
const str = (s) => pad(Buffer.from(String(s)));

// A float even when the value is whole (parameter values).
export const f = (v) => ({ valueOf: () => v, _float: true });

function encodeArgs(address, args) {
  let tags = ',';
  const parts = [];
  for (const a of args) {
    if (typeof a === 'string') {
      tags += 's';
      parts.push(str(a));
    } else if (a && a._float) {
      tags += 'f';
      const b = Buffer.alloc(4);
      b.writeFloatBE(Number(a.valueOf()));
      parts.push(b);
    } else {
      tags += 'i';
      const b = Buffer.alloc(4);
      b.writeInt32BE(Math.round(a));
      parts.push(b);
    }
  }
  return Buffer.concat([str(address), str(tags), ...parts]);
}

export function decode(buf) {
  let i = 0;
  const s = () => {
    const j = buf.indexOf(0, i);
    const v = buf.toString('utf8', i, j);
    i = (j + 4) & ~3;
    return v;
  };
  const address = s();
  const tags = s();
  const args = [];
  for (const t of tags.slice(1)) {
    if (t === 'i') (args.push(buf.readInt32BE(i)), (i += 4));
    else if (t === 'f') (args.push(buf.readFloatBE(i)), (i += 4));
    else if (t === 's') args.push(s());
    else if (t === 'T' || t === 'F') args.push(t === 'T'); // Python's True and False
    else args.push(null);
  }
  return { address, args };
}

export function openOsc() {
  const sock = dgram.createSocket('udp4');
  sock.unref();
  const send = (address, args) => sock.send(encodeArgs(address, args), LIVE.port, LIVE.host);

  // One question, one answer (or null after `ms`). Questions wait their turn:
  // every answer comes back on the same port, so only one can listen at once.
  let line = Promise.resolve();
  const ask = (address, args = [], ms = 1500) => {
    const turn = line.then(() => askNow(address, args, ms));
    line = turn.catch(() => null);
    return turn;
  };
  const askNow = (address, args, ms) =>
    new Promise((resolve) => {
      const q = dgram.createSocket('udp4');
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          q.close();
        } catch {}
        resolve(v);
      };
      const timer = setTimeout(() => finish(null), ms);
      q.on('error', () => finish(null));
      q.on('message', (buf) => {
        try {
          const m = decode(buf);
          if (m.address === address) finish(m.args);
        } catch {}
      });
      q.bind(REPLY_PORT, '127.0.0.1', () => q.send(encodeArgs(address, args), LIVE.port, LIVE.host));
    });

  // Many questions at once, answered in the order sent (AbletonOSC handles
  // them in one pass, so this costs about one answer's wait, not one each).
  // Returns one answer per question, null where none came.
  const askMany = (questions, ms = 2000) => {
    const turn = line.then(() => askManyNow(questions, ms));
    line = turn.catch(() => null);
    return turn;
  };
  const askManyNow = (questions, ms) =>
    new Promise((resolve) => {
      const answers = questions.map(() => null);
      if (!questions.length) return resolve(answers);
      const q = dgram.createSocket('udp4');
      let next = 0;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          q.close();
        } catch {}
        resolve(answers);
      };
      const timer = setTimeout(finish, ms);
      q.on('error', finish);
      q.on('message', (buf) => {
        try {
          const m = decode(buf);
          // other traffic shares this port (Live's meters): only answers count
          if (m.address !== questions[next][0]) return;
          answers[next++] = m.args;
          if (next >= questions.length) finish();
        } catch {}
      });
      q.bind(REPLY_PORT, '127.0.0.1', () => {
        for (const [address, args = []] of questions) q.send(encodeArgs(address, args), LIVE.port, LIVE.host);
      });
    });

  return { send, ask, askMany, close: () => sock.close() };
}

export { encodeArgs as encode };
