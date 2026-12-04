#!/usr/bin/env node
// Drive the conductor in the running bridge.
//   node tools/conductor.mjs start          follow Live's clock (Sync on "Crowd Control Clock")
//   node tools/conductor.mjs start soft     stand-in clock at 129 BPM if Live sends none
//   node tools/conductor.mjs stop           everything stays as it is
//   node tools/conductor.mjs darker         any other words steer it: darker, brighter, fuller,
//                                           simpler, more complex, techno, melodic, drop, break,
//                                           new chapter, home
//   node tools/conductor.mjs status
const port = Number(process.env.PANEL_PORT ?? 4747);
const words = process.argv.slice(2);
const url = (p) => `http://127.0.0.1:${port}/${p}`;
const post = (p, body) => fetch(url(p), { method: 'POST', body: JSON.stringify(body) });
try {
  if (words[0] === 'start') await post('conductor', { run: true, soft: words[1] === 'soft', bpm: Number(words[2]) || 129 });
  else if (words[0] === 'stop') await post('conductor', { run: false });
  else if (words.length && words[0] !== 'status') await post('steer', { words: words.join(' ') });
  const s = await (await fetch(url('conductor'))).json();
  const sc = s.scene;
  console.log(`${s.running ? 'running' : 'stopped'} · clock ${s.clock.source}${s.clock.playing ? `, bar ${s.clock.bar}` : ''} · ${s.section} · energy ${sc.energy}${sc.breakdown ? ' (breakdown)' : ''} · ${sc.mode} · tone ${sc.tone} · busy ${sc.busy} · chapter ${sc.chapter + 1}`);
} catch (err) {
  console.error(`Could not reach the bridge on port ${port} (${err.message}). Start it with: npm run bridge`);
  process.exit(1);
}
