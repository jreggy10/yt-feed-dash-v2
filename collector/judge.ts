// Jev (TypeSafe's decisions model) scores and tags every video. The API key lives in
// GitHub Actions secrets (or .env.local for local runs) and never reaches the site.
import { readFile } from 'node:fs/promises';
import type { Topic } from '../src/types';
import { TOPICS } from '../src/types';
import type { Config } from './config';
import { JUDGE_WORKERS } from './config';
import type { Channel } from './roster';
import type { State } from './state';
import { mapLimit, nowIso } from './util';

const TS_ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
const OR_ENDPOINT = 'https://openrouter.ai/api/alpha/decisions';

export const QUESTIONS = {
  topic: {
    type: 'choice',
    instructions: 'What kind of video is this, judging by its title?',
    criteria: {
      tutorial: 'teaches a skill, tool or technique step by step',
      news: 'reports or analyses recent events, releases or industry moves',
      interview: 'a conversation with a guest or panel',
      demo: 'shows off a product, project or build',
      entertainment: 'reaction, vlog, comedy, gameplay or other pure entertainment',
      other: 'does not clearly fit any of the above',
    },
  },
  worth: {
    type: 'score',
    instructions: 'How much does this look worth watching to someone who follows AI, software engineering and developer tooling?',
    criteria: ['skip', 'background', 'solid', 'must watch'],
  },
  promo: {
    type: 'noul',
    instructions: 'Does the title suggest a sponsored, plug-heavy or purely promotional video?',
  },
} as const;

export interface Judge { endpoint: string; key: string; model: string }

export interface Verdict {
  title: string;
  score: number;
  topic: Topic;
  promo: number;
  confidence: number;
  model: string;
  at: string;
}

/** Env first (CI secrets), then .env.local for local runs. */
export async function findJudge(cfg: Config): Promise<Judge | null> {
  const fromFile: Record<string, string> = {};
  try {
    for (const line of (await readFile(cfg.envFile, 'utf8')).split('\n')) {
      const m = /^\s*(TYPESAFE_API_KEY|OPENROUTER_API_KEY)\s*=\s*(\S+)/.exec(line);
      if (m) fromFile[m[1]!] = m[2]!.replace(/^["']|["']$/g, '');
    }
  } catch { /* no env file */ }
  const ts = process.env.TYPESAFE_API_KEY || fromFile.TYPESAFE_API_KEY;
  if (ts) return { endpoint: TS_ENDPOINT, key: ts, model: 'jev-latest' };
  const or = process.env.OPENROUTER_API_KEY || fromFile.OPENROUTER_API_KEY;
  if (or) return { endpoint: OR_ENDPOINT, key: or, model: 'typesafe/jev-1.13' };
  return null;
}

const RETRYABLE = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function post(j: Judge, body: unknown, fetchImpl: typeof fetch, retries = 3, delay = 1500): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetchImpl(j.endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${j.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45_000),
      });
      if (r.ok) return await r.json();
      if (!RETRYABLE.has(r.status) || attempt >= retries - 1) throw new Error(`HTTP ${r.status}`);
    } catch (e) {
      if (attempt >= retries - 1) throw e;
    }
    await sleep(delay * 2 ** attempt);
  }
}

export async function judgeOne(j: Judge, channel: string, v: { id: string; title: string; duration: number | null; views: number | null }, fetchImpl: typeof fetch = fetch, retryDelay?: number): Promise<Verdict> {
  const res = await post(j, {
    model: j.model,
    state: { channel, title: v.title, duration_seconds: v.duration, views: v.views },
    questions: QUESTIONS,
  }, fetchImpl, 3, retryDelay);
  const a = res?.answers ?? {};
  const s = a.worth?.score;
  const topic = a.topic?.choice;
  return {
    title: v.title, // a retitled video is re-judged
    score: s != null ? Math.round(Number(s) * 100) / 100 : -1, // 0 is a real "skip" verdict
    topic: TOPICS.includes(topic) ? topic : 'other',
    promo: Math.round(Number(a.promo?.noul ?? 0) * 100) / 100,
    confidence: Math.round(Number(a.worth?.confidence ?? 0) * 100) / 100,
    model: res?.model ?? j.model,
    at: nowIso(),
  };
}

/** Attach score/topic/promo to every video, reusing cached verdicts. Best effort:
 * a failure leaves the video unscored and the page falls back to newest-first. */
export async function judgeAll(cfg: Config, state: State, chans: Channel[], opts: { log: (m: string) => void; fetchImpl?: typeof fetch; judge?: Judge | null }) {
  const cache = await state.get<Record<string, Verdict>>('scores', {});
  const judge = opts.judge !== undefined ? opts.judge : await findJudge(cfg);
  const todo = chans.flatMap((c) => (c.videos ?? [])
    .filter((v) => cache[v.id]?.title !== v.title)
    .map((v) => ({ channel: c.name ?? '', v })));

  let failed = 0;
  if (todo.length && judge) {
    opts.log(`  · judging ${todo.length} video(s) with ${judge.model}`);
    await mapLimit(todo, JUDGE_WORKERS, async ({ channel, v }) => {
      try {
        cache[v.id] = await judgeOne(judge, channel, v, opts.fetchImpl);
      } catch (e) {
        failed++;
        opts.log(`  ! judge failed: ${String(e).slice(0, 120)}`);
      }
    });
  } else if (todo.length) {
    opts.log('  · judging skipped (no TYPESAFE_API_KEY / OPENROUTER_API_KEY)');
  }

  const keep: Record<string, Verdict> = {};
  let scored = 0;
  for (const c of chans) for (const v of c.videos ?? []) {
    const hit = cache[v.id];
    if (!hit) continue;
    v.score = hit.score; v.topic = hit.topic; v.promo = hit.promo;
    keep[v.id] = hit; // prune verdicts for videos that left the feed
    scored++;
  }
  await state.put('scores', keep);
  const total = chans.reduce((n, c) => n + (c.videos?.length ?? 0), 0);
  opts.log(`  · scored ${scored}/${total}${failed ? `, ${failed} failed` : ''}`);
  return { scored, failed };
}
