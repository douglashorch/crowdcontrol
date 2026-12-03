// The API as Vercel runs it. Votes live in Upstash Redis (from the Vercel
// Marketplace, which sets KV_REST_API_URL / KV_REST_API_TOKEN), so every
// instance sees the same votes. Until a Redis store is connected, votes live
// in the memory of whichever instance answers: fine for one phone testing,
// not for a room (state() then reports store: "memory").
import { Redis } from '@upstash/redis';
import { makeApi, RedisStore, MemoryStore } from './api.js';

const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;

const store = url && token ? new RedisStore(new Redis({ url, token })) : new MemoryStore();
if (!(url && token)) {
  const state = store.state.bind(store);
  store.state = async (now) => ({ ...(await state(now)), store: 'memory' });
}

export const api = makeApi(store, { key: process.env.CROWD_KEY ?? '', requireKey: true });
