// One Vercel Function for the whole API (/api/vote, /api/state,
// /api/bridge), so that without a Redis store the presses and the bridge
// still meet in the same instance's memory.
import { api } from '../relay/vercel.js';

const action = (req) => new URL(req.url).pathname.split('/').pop();
const notFound = () => new Response('not found', { status: 404 });

export const GET = (req) => (action(req) === 'state' ? api.state(req) : notFound());
export const POST = (req) => {
  const a = action(req);
  return a === 'vote' ? api.vote(req) : a === 'bridge' ? api.bridge(req) : notFound();
};
