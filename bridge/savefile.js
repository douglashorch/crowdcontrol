// The bridge's saved files. A plain writeFile empties the file first, so a
// bridge that ends in the middle leaves it empty, and an empty
// bridge-asleep.json then stopped every start (his report 2026-12-22). Here
// the new text goes to a file beside it, which then takes its place in one
// step: the saved file is always whole, the old one or the new one. Saves of
// the same file go one after the other.
import { readFile, writeFile, rename } from 'node:fs/promises';

const last = new Map(); // file -> its latest save

export function saveFile(file, text) {
  const run = (last.get(file) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const tmp = `${file}.${process.pid}.tmp`;
    await writeFile(tmp, text);
    await rename(tmp, file);
  });
  last.set(file, run);
  return run;
}

// The saved list, or [] when the file is missing, empty or damaged.
export async function readList(file) {
  try {
    const list = JSON.parse(await readFile(file, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch (err) {
    if (err.code !== 'ENOENT') console.log(`[saved] could not read ${file} (${err.message}): starting without it`);
    return [];
  }
}
