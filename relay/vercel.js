// The API as Vercel runs it: votes in Upstash Redis (from the Vercel
// Marketplace, which sets KV_REST_API_URL / KV_REST_API_TOKEN), and the
// bridge must send CROWD_KEY.
import { Redis } from '@upstash/redis';
import { makeApi, RedisStore } from './api.js';

const redis = new Redis({
  url: process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN,
});

export const api = makeApi(new RedisStore(redis), { key: process.env.CROWD_KEY ?? '', requireKey: true });
