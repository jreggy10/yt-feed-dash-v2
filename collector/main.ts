#!/usr/bin/env bun
// yt-feed-dash v2 collector: refresh the feed, score it with Jev, and answer channel
// requests. Runs hourly in GitHub Actions (.github/workflows/refresh.yml).
//
//   bun collector/main.ts                 refresh everything
//   bun collector/main.ts --judge-only    no YouTube: score cached videos, rewrite the feed
//   bun collector/main.ts --no-judge      skip Jev
//   bun collector/main.ts --no-requests   skip the channel-request queue
//   bun collector/main.ts --list | --add <url> | --remove <url|name> | --json | --verbose
//
// With KV_REST_API_URL/TOKEN (or UPSTASH_REDIS_REST_URL/TOKEN) set, state and the feed
// go to Redis; without, everything stays under data/ and public/data/ (local runs).
import { parseArgs } from 'node:util';
import { getKV, type KV } from '../server/kv';
import { config } from './config';
import { canonicalChannel, urlKey } from './channels';
import { collectAll, type FetchById } from './collect';
import { judgeAll } from './judge';
import { kvRequests, processRequests, type RequestsApi } from './requests';
import { loadRoster, saveRoster, type Channel } from './roster';
import { fetchRss } from './rss';
import { buildPayload, writeFeed } from './site';
import { fileState, kvState } from './state';
import { log as makeLog } from './util';
import { ytdlpFetcher, type FetchChannel } from './ytdlp';

export interface Deps {
  fetchChannel?: FetchChannel;
  fetchById?: FetchById;
  fetchImpl?: typeof fetch;
  /** null forces file state even when KV env is set */
  kv?: KV | null;
  requests?: RequestsApi;
  out?: (line: string) => void;
}

export async function main(argv: string[], deps: Deps = {}): Promise<number> {
  const { values: a } = parseArgs({
    args: argv,
    options: {
      list: { type: 'boolean' }, json: { type: 'boolean' }, verbose: { type: 'boolean' },
      add: { type: 'string' }, remove: { type: 'string' },
      'judge-only': { type: 'boolean' }, 'no-judge': { type: 'boolean' }, 'no-requests': { type: 'boolean' },
    },
  });
  const cfg = config();
  const out = deps.out ?? ((l: string) => console.log(l));
  const log = makeLog(!!a.verbose);
  const kv = deps.kv !== undefined ? deps.kv : getKV();
  const state = kv ? kvState(kv) : fileState(cfg);
  const fetchChannel = deps.fetchChannel ?? ytdlpFetcher(cfg.ytdlp);
  const fetchById = deps.fetchById ?? ((id: string) => fetchRss(id, deps.fetchImpl));
  let chans: Channel[] = await loadRoster(cfg, state);
  log(`  · state: ${state.where}`);

  if (a.list) {
    for (const c of chans) out(`${(c.name ?? '?').padEnd(28)} ${c.url}  (${c.videos?.length ?? 0} cached)`);
    out(`${chans.length} channels · roster: ${cfg.roster}`);
    return 0;
  }

  if (a.add) {
    const url = canonicalChannel(a.add);
    if (!url) { out(`not a YouTube channel link: ${a.add}`); return 1; }
    if (chans.some((c) => urlKey(c.url) === urlKey(url))) out(`already in roster: ${url}`);
    else { chans.push({ url, added: new Date().toISOString().slice(0, 10) }); out(`added: ${url}`); }
  }
  if (a.remove) {
    const key = a.remove.trim().toLowerCase();
    const before = chans.length;
    chans = chans.filter((c) => urlKey(c.url) !== urlKey(key) && (c.name ?? '').toLowerCase() !== key);
    out(`removed ${before - chans.length}`);
  }
  if (a.add || a.remove) await saveRoster(cfg, state, chans);

  if (a['judge-only']) {
    await judgeAll(cfg, state, chans, { log: makeLog(true), fetchImpl: deps.fetchImpl });
    await saveRoster(cfg, state, chans);
    await writeFeed(cfg, state, buildPayload(chans));
    out(`judged + feed rewritten — ${chans.length} channels`);
    return 0;
  }

  // channel requests from the page go in before the fetch, so they're live this run
  const requests = deps.requests ?? (kv ? kvRequests(kv) : null);
  if (a['no-requests']) { /* skipped */ }
  else if (!requests) log('  · channel requests skipped (no Redis configured)');
  else {
    try {
      const outcomes = await processRequests(requests, chans, fetchChannel, new Date().toISOString().slice(0, 10), log);
      for (const o of outcomes) out(`${o.status === 'added' ? '➕' : '✖'} ${o.url} — ${o.note}`);
    } catch (e) {
      console.error(`  ! channel requests: ${String(e).slice(0, 200)}`); // never blocks the refresh
    }
  }

  if (!chans.length) { out('roster is empty — add channels with --add <url>'); return 1; }

  chans = await collectAll(chans, fetchChannel, log, fetchById);
  if (!a['no-judge']) await judgeAll(cfg, state, chans, { log, fetchImpl: deps.fetchImpl });
  const { rosterChanged } = await saveRoster(cfg, state, chans);

  if (a.json) { out(JSON.stringify(Object.fromEntries(chans.map((c) => [c.url, c.videos ?? []])), null, 1)); return 0; }

  const payload = buildPayload(chans);
  await writeFeed(cfg, state, payload);
  const total = Object.values(payload.videos).reduce((n, v) => n + v.length, 0);
  const failed = chans.filter((c) => c.last_error && (!c.checked || c.last_error > c.checked)).length;
  out(`refreshed ${chans.length} channels, ${total} videos → ${state.where}`
    + `${failed ? ` · ${failed} channel(s) failed` : ''}${rosterChanged ? ' · roster changed' : ''}`);
  // every channel failing means YouTube blocked us: fail the run so it's visible in Actions
  return failed && failed === chans.length ? 1 : 0;
}

if (import.meta.main) process.exit(await main(process.argv.slice(2)));
