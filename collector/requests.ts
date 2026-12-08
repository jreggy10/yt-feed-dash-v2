// Hands-off channel adds: the page stores `queued` in the `requests` hash; each run
// validates the oldest queued URLs and answers with `added` or `failed`.
// Input is treated as untrusted: YouTube channel URLs only, de-duplicated, capped
// per run, and each must resolve via yt-dlp.
import type { KV } from '../server/kv';
import { listRecords, putRecord } from '../server/logs';
import { MAX_REQUESTS_PER_RUN } from './config';
import { canonicalChannel, urlKey } from './channels';
import type { Channel } from './roster';
import type { FetchChannel } from './ytdlp';

interface RequestData { url: string; status: string; note?: string }

export interface RequestOutcome { url: string; status: 'added' | 'failed'; note: string }

export interface RequestsApi {
  list(): Promise<{ createdAt?: string; data?: Partial<RequestData> }[]>;
  answer(body: RequestData): Promise<void>;
}

export const kvRequests = (kv: KV): RequestsApi => ({
  list: () => listRecords(kv, 'requests') as ReturnType<RequestsApi['list']>,
  answer: async (body) => { await putRecord(kv, 'requests', { ...body, device: 'collector' }); },
});

export async function processRequests(
  api: RequestsApi, chans: Channel[], fetchChannel: FetchChannel, today: string, log: (m: string) => void,
): Promise<RequestOutcome[]> {
  const records = await api.list();
  // newest record per URL decides whether it still needs an answer
  const ts = (r: { createdAt?: string }) => (r.createdAt ? Date.parse(r.createdAt) : 0);
  const latest = new Map<string, { data: RequestData; at: number }>();
  for (const r of records.toSorted((a, b) => ts(b) - ts(a))) {
    const url = r.data?.url;
    if (url && !latest.has(urlKey(url))) latest.set(urlKey(url), { data: r.data as RequestData, at: ts(r) });
  }
  // first come, first served: with the per-run cap, older requests must not starve
  const queued = [...latest.values()].filter((x) => x.data.status === 'queued').sort((a, b) => a.at - b.at).map((x) => x.data);
  if (!queued.length) return [];
  log(`  · ${queued.length} channel request(s) queued`);

  const known = new Set(chans.map((c) => urlKey(c.url)));
  const outcomes: RequestOutcome[] = [];
  let accepted = 0;
  for (const req of queued) {
    const answer = async (status: 'added' | 'failed', note: string) => {
      outcomes.push({ url: req.url, status, note });
      // answer under the URL as requested: same key, so it replaces the queued record
      await api.answer({ url: req.url, status, note: note.slice(0, 200) });
    };
    const url = canonicalChannel(req.url);
    if (!url) { await answer('failed', 'not a YouTube channel link'); continue; }
    if (known.has(urlKey(url))) { await answer('added', 'already in your feed'); continue; }
    if (accepted >= MAX_REQUESTS_PER_RUN) continue; // stays queued for the next run
    const d = await fetchChannel(url, 1);
    if (!d?.channel) { await answer('failed', 'YouTube found no channel there'); continue; }
    chans.push({ url, name: d.channel, channel_id: d.channel_id, added: today });
    known.add(urlKey(url));
    accepted++;
    await answer('added', d.channel);
  }
  return outcomes;
}
