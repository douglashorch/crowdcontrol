import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { saveFile, readList } from '../bridge/savefile.js';

test('saved list: missing, empty, cut off or the wrong kind = an empty list, never a crash', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cc-'));
  const file = path.join(dir, 'a.json');
  assert.deepEqual(await readList(file), []);
  for (const text of ['', '["lea', '{}', 'null']) {
    await writeFile(file, text);
    assert.deepEqual(await readList(file), [], JSON.stringify(text));
  }
  await Promise.all([['lead', 'bass'], ['lead'], []].map((l) => saveFile(file, JSON.stringify(l))));
  assert.equal(await readFile(file, 'utf8'), '[]', 'the last save wins');
  assert.deepEqual(await readdir(dir), ['a.json'], 'nothing left behind');
  await rm(dir, { recursive: true });
});

test('a program killed while it saves leaves a whole file', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'cc-'));
  const file = path.join(dir, 'a.json');
  await saveFile(file, '["lead"]');
  const url = new URL('../bridge/savefile.js', import.meta.url).href;
  const code = `const { saveFile } = await import('${url}'); console.log('go'); for (let i = 0; ; i++) await saveFile('${file}', JSON.stringify(Array(20000).fill('lead' + i)));`;
  await Promise.all(Array.from({ length: 6 }, async (_, i) => {
    const kid = spawn(process.execPath, ['--input-type=module', '-e', code]);
    await new Promise((go) => kid.stdout.once('data', go));
    await new Promise((go) => setTimeout(go, 20 + i * 13));
    const gone = new Promise((go) => kid.once('exit', go));
    kid.kill('SIGKILL');
    await gone;
  }));
  assert.ok((await readList(file)).length > 0);
  await rm(dir, { recursive: true });
});
