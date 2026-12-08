import { mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

/** Write via a temp file + rename so a crash never leaves half a file. Follows symlinks
 * for the target (rename onto a symlink would replace the link itself). */
export async function writeJson(path: string, value: unknown, indent = 1): Promise<void> {
  let target = path;
  try { target = await realpath(path); } catch { /* new file */ }
  await mkdir(dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, indent)}\n`);
  await rename(tmp, target);
}

/** Run `fn` over `items` with at most `limit` in flight; results keep input order. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');

export const log = (verbose: boolean) => (msg: string) => { if (verbose) console.error(msg); };
