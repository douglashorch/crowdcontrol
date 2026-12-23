// The web API the phones and the bridge use. Plain request/response, so it
// runs the same as Vercel Functions (api/*.js, votes kept in Redis) and on
// the laptop (relay/server.js, votes kept in memory).
//
//   POST /api/vote    { voter, button }       a phone's vote (one per second per phone)
//   GET  /api/state                           { music, voting } for the phones
//   POST /api/bridge  { music }  + key        the bridge sends where the song is and
//                                             takes the votes since its last call
import { BUTTON_IDS } from '../shared/buttons.js';

export const VOTE_GAP_MS = 1000; // one vote per phone per second
export const ACTIVE_MS = 60_000; // who counts as voting
export const MUSIC_TTL_MS = 10_000; // song position older than this = bridge gone

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

const readJson = async (req) => {
  try {
    return await req.json();
  } catch {
    return {};
  }
};

// Only the fields the phones show, so nothing else can be pushed to them.
export function pickMusic(m = {}) {
  if (!m.running && !m.open) return { running: false };
  const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const section = ['intro', 'build', 'peak', 'groove', 'break', 'drop'].includes(m.section) ? m.section : null;
  const pressure = Object.fromEntries(BUTTON_IDS.map((id) => [id, Math.max(0, Math.min(1, n(m.pressure?.[id]) ?? 0))]));
  const moved = BUTTON_IDS.includes(m.moved) ? m.moved : null;
  if (!m.running) return { running: false, open: true, pressure, moved };
  return { running: true, section, bar: n(m.bar), of: n(m.of), dropIn: n(m.dropIn), pressure, moved };
}

export function makeApi(store, { key = '', requireKey = false } = {}) {
  key = String(key).trim(); // a pasted key may carry a line break
  return {
    async vote(req) {
      const { voter, button } = await readJson(req);
      if (typeof voter !== 'string' || !/^[a-z0-9]{8,40}$/i.test(voter) || !BUTTON_IDS.includes(button)) return json({ ok: false }, 400);
      return json({ ok: await store.vote(voter, button, Date.now()) });
    },
    async state() {
      // The CDN may serve one copy a second to every phone (Vercel only).
      return json(await store.state(Date.now()), 200, { 'vercel-cdn-cache-control': 'max-age=1' });
    },
    async bridge(req) {
      if (requireKey && !key) return json({ error: 'CROWD_KEY is not set on the server' }, 503);
      if (key && req.headers.get('authorization') !== `Bearer ${key}`) return json({ error: 'bad key' }, 401);
      const body = await readJson(req);
      const now = Date.now();
      await store.setMusic(pickMusic(body.music), now);
      const votes = await store.take();
      const { voting } = await store.state(now);
      return json({ votes, voting });
    },
  };
}

// Votes kept in memory: for the laptop and the tests.
export class MemoryStore {
  constructor() {
    this.votes = {};
    this.last = new Map(); // voter -> time of last vote
    this.music = { running: false };
    this.musicAt = 0;
  }
  async vote(voter, button, now) {
    const t = this.last.get(voter);
    if (t !== undefined && now - t < VOTE_GAP_MS) return false;
    this.last.set(voter, now);
    this.votes[button] = (this.votes[button] ?? 0) + 1;
    return true;
  }
  async take() {
    const v = this.votes;
    this.votes = {};
    return v;
  }
  async setMusic(music, now) {
    this.music = music;
    this.musicAt = now;
  }
  async state(now) {
    for (const [id, t] of this.last) if (now - t > ACTIVE_MS) this.last.delete(id);
    return { music: now - this.musicAt < MUSIC_TTL_MS ? this.music : { running: false }, voting: this.last.size };
  }
}

// Votes kept in Upstash Redis: for Vercel, where each request may run on a
// different instance. `redis` is an @upstash/redis client.
export class RedisStore {
  constructor(redis) {
    this.redis = redis;
  }
  async vote(voter, button, now) {
    const fresh = await this.redis.set(`cc:gap:${voter}`, 1, { nx: true, px: VOTE_GAP_MS });
    if (!fresh) return false;
    await this.redis.pipeline().hincrby('cc:votes', button, 1).zadd('cc:voters', { score: now, member: voter }).exec();
    return true;
  }
  async take() {
    const [votes] = await this.redis.multi().hgetall('cc:votes').del('cc:votes').exec();
    return Object.fromEntries(Object.entries(votes ?? {}).map(([k, v]) => [k, Number(v)]));
  }
  async setMusic(music) {
    await this.redis.set('cc:music', music, { px: MUSIC_TTL_MS });
  }
  async state(now) {
    const [music, , voting] = await this.redis
      .pipeline()
      .get('cc:music')
      .zremrangebyscore('cc:voters', 0, now - ACTIVE_MS)
      .zcard('cc:voters')
      .exec();
    return { music: music ?? { running: false }, voting: voting ?? 0 };
  }
}
