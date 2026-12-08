// Every path and limit the collector uses. Paths default to this repo; each can be
// overridden by env (tests point them at a sandbox).
import { join, resolve } from 'node:path';

const env = (k: string, fallback: string) => process.env[k] || fallback;

/** Read on every call (not at import) so tests can redirect it. */
export function config() {
  const repo = env('YTDASH_SITE', resolve(import.meta.dirname, '..'));
  const stateDir = env('YTDASH_HOME', join(repo, 'data'));
  return {
    /** the roster is committed to the repo; the workflow commits it when channels are added */
    roster: env('YTDASH_ROSTER', join(repo, 'config/channels.json')),
    /** local runs keep cache/scores here; CI keeps them in Redis */
    stateDir,
    /** always written too, so `bun dev` shows the latest local run */
    output: join(repo, 'public/data/videos.json'),
    ytdlp: env('YTDLP', 'yt-dlp'),
    envFile: env('YTDASH_ENV_FILE', join(repo, '.env.local')),
  };
}
export type Config = ReturnType<typeof config>;

/** newest videos kept per channel: room for hidden shows without emptying a channel */
export const KEEP_PER_CHANNEL = 15;
/** videos older than this are left out of the feed (and never judged) */
export const MAX_AGE_DAYS = 30;
export const FETCH_WORKERS = 4;
export const JUDGE_WORKERS = 8;
export const YTDLP_TIMEOUT_MS = 120_000;
/** most channel requests accepted per run (anyone with a passphrase can queue them) */
export const MAX_REQUESTS_PER_RUN = 5;
