// The feed: the contract in src/types.ts. Stored in Redis for /api/feed, and written
// to public/data/videos.json so `bun dev` shows the latest local run.
import type { FeedData } from '../src/types';
import type { Config } from './config';
import type { Channel } from './roster';
import { FEED, type State } from './state';
import { nowIso, writeJson } from './util';

export function buildPayload(input: Channel[], generated = nowIso()): FeedData {
  // a fixed order, so runs over the same data give the same feed
  const chans = input.toSorted((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));
  return {
    generated,
    channels: chans.map((c) => ({
      name: c.name || c.url, url: c.url, channel_id: c.channel_id ?? null, handle: c.handle ?? null, followers: c.followers ?? null,
    })),
    videos: Object.fromEntries(chans.map((c) => [c.url, c.videos ?? []])),
  };
}

/** Written every run: `generated` is what the page's "refreshed" time and its 3h
 * stale warning read, so it must move even when no channel uploaded. */
export async function writeFeed(cfg: Config, state: State, payload: FeedData) {
  if (state.where === 'redis') await state.put(FEED, payload);
  await writeJson(cfg.output, payload);
}
