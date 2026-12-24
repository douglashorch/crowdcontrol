// Runs one Crowd Control service for the Host device: `relay` or `bridge`.
// The device starts this with a pipe on stdin and keeps it open; when the
// device goes away (removed from the set, Live quits, Max's Node is killed)
// the pipe closes and this process ends too, so nothing is left running.
//
//   node devices/host/run.mjs relay            PORT, CROWD_KEY from the environment
//   node devices/host/run.mjs bridge [flags]   same flags and environment as bridge/bridge.js
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const [what, ...flags] = process.argv.slice(2);

process.stdin.on('end', () => process.kill(process.pid, 'SIGTERM'));
process.stdin.on('error', () => process.kill(process.pid, 'SIGTERM'));
process.stdin.resume();
// the bridge ends its notes, switches the Crowd Melody devices off and puts his
// drums back on SIGTERM, then exits itself; this is the fallback (the Host kills at 9 s)
process.on('SIGTERM', () => setTimeout(() => process.exit(0), what === 'bridge' ? 8000 : 200));

if (what === 'relay') {
  const { startRelay } = await import(pathToFileURL(path.join(ROOT, 'relay', 'server.js')).href);
  const port = Number(process.env.PORT ?? 8080);
  const relay = startRelay({ port, key: process.env.CROWD_KEY ?? '' });
  relay.server.on('error', (err) => {
    console.error(`relay: ${err.message}`);
    process.exit(1);
  });
  relay.server.on('listening', () => console.log(`Crowd Control relay on http://localhost:${port}`));
} else if (what === 'bridge') {
  // bridge.js reads its flags from process.argv
  process.argv = [process.argv[0], path.join(ROOT, 'bridge', 'bridge.js'), ...flags];
  await import(pathToFileURL(path.join(ROOT, 'bridge', 'bridge.js')).href);
} else {
  console.error('usage: run.mjs relay | bridge [flags]');
  process.exit(2);
}
