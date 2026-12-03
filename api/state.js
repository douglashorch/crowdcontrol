import { api } from '../relay/vercel.js';

export const GET = (req) => api.state(req);
