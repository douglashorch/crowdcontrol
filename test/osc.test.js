import test from 'node:test';
import assert from 'node:assert/strict';
import { decode } from '../bridge/osc.js';

test("Live's true and false arrive as true and false, and the numbers after them stay in place", () => {
  const pad = (s) => { const b = Buffer.from(s); return Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]); };
  const int = Buffer.alloc(4); int.writeInt32BE(7);
  const m = decode(Buffer.concat([pad('/live/song/get/track_data'), pad(',sFTi'), pad('SAWWAVE'), int]));
  assert.deepEqual(m.args, ['SAWWAVE', false, true, 7]);
});
