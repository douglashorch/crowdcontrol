import { api } from '../relay/vercel.js';

export const POST = (req) => api.bridge(req);
