import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedData, Topic, WatchStatus } from './types';
import { LS, read, write } from './lib/storage';
import { buildChannelViews, countOpen, indexVideos, presentTopics, type VideoRef } from './lib/feed';
import { loadFeed } from './lib/loadFeed';
import { pending, pendingBlob, type SyncState } from './lib/syncState';
import type { VideoMeta } from './lib/watchLog';
import { plural } from './lib/format';
import {
  clearSkippedHistory, clearWatchedHistory, getSyncState, pushAllPending, setStatus, syncFromServer, useSync,
} from './store/watchStore';
import { toast } from './store/toast';
import { Header } from './components/Header';
import { AddChannel } from './components/AddChannel';
import { Toolbar } from './components/Toolbar';
import { ChannelGroup } from './components/ChannelGroup';
import { HistoryPanel, type HistoryItem } from './components/HistoryPanel';
import { Toast } from './components/Toast';

function historyItems(map: Record<string, string>, index: Map<string, VideoRef>, sync: SyncState): HistoryItem[] {
  return Object.entries(map)
    .sort(([, a], [, b]) => Date.parse(b) - Date.parse(a))
    .map(([id, at]) => {
      const hit = index.get(id);
      if (hit) return { id, at, title: hit.video.title, channel: hit.channel.name, url: hit.video.url };
      // rotated out of the feed: use what the log record carried
      const m = sync.logMeta[id];
      return { id, at, title: m?.title ?? null, channel: m?.channel ?? '',
        url: m ? `https://www.youtube.com/watch?v=${id}` : null };
    });
}

/** Load-time toast: what arrived from other devices, and what this one still owes. */
function reportSync(pulled: number | null) {
  const n = pending(getSyncState()).total;
  if (n) {
    toast(`${pulled ? `${pulled} pulled · ` : ''}${plural(n, 'change')} on this device still to push — tap “↑ ${n} to sync”`);
  } else if (pulled) {
    toast(`Synced ${plural(pulled, 'check-off')} from your other devices`);
  }
}

export function App() {
  const [data, setData] = useState<FeedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(() => read(LS.search, ''));
  const [topic, setTopic] = useState<Topic | 'all'>(() => read(LS.topic, 'all'));
  const [hideDismissed, setHideDismissed] = useState(() => read(LS.hideWatched, true));
  const searchRef = useRef<HTMLInputElement>(null);
  const sync = useSync();

  const load = useCallback(async (force: boolean) => {
    try {
      // independent: fetch the feed and replay the watch log together
      const [feed, pulled] = await Promise.all([loadFeed(force), syncFromServer()]);
      setData(feed);
      setError(null);
      return pulled;
    } catch (e) {
      setError(String(e));
      return null;
    }
  }, []);

  useEffect(() => {
    let live = true;
    load(false).then((pulled) => live && reportSync(pulled));
    return () => { live = false; };
  }, [load]);

  // "/" focuses search, as in v1
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (e.key !== '/' || el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const index = useMemo(() => (data ? indexVideos(data) : new Map<string, VideoRef>()), [data]);
  const topics = useMemo(() => (data ? presentTopics(data) : []), [data]);
  // a stored topic the judge no longer produces falls back to "all"
  const activeTopic = topic !== 'all' && data && !topics.includes(topic) ? 'all' : topic;
  const deferredSearch = useDeferredValue(search);

  const { watched, skipped } = sync;
  const isDismissed = useCallback((id: string) => id in watched || id in skipped, [watched, skipped]);
  const views = useMemo(
    () => (data ? buildChannelViews(data, isDismissed, { search: deferredSearch, topic: activeTopic }) : []),
    [data, isDismissed, deferredSearch, activeTopic],
  );
  // while filtering, only channels with a matching card; otherwise every channel (stable layout)
  const filtering = deferredSearch !== '' || activeTopic !== 'all';
  const shownViews = filtering
    ? views.filter((v) => v.open.length || (!hideDismissed && v.dismissed.length))
    : views;
  const openCount = useMemo(() => (data ? countOpen(data, isDismissed) : null), [data, isDismissed]);
  const watchedItems = useMemo(() => historyItems(watched, index, sync), [watched, index, sync]);
  const skippedItems = useMemo(() => historyItems(skipped, index, sync), [skipped, index, sync]);
  const p = pending(sync);

  // handlers read the latest lookups through a ref so the memoized cards keep a stable callback
  const metaRef = useRef<(id: string) => VideoMeta | undefined>(() => undefined);
  const logMeta = sync.logMeta;
  useEffect(() => {
    metaRef.current = (id) => {
      const hit = index.get(id);
      return hit ? { title: hit.video.title, channel: hit.channel.name } : logMeta[id];
    };
  }, [index, logMeta]);

  const onStatus = useCallback((id: string, status: WatchStatus) => {
    setStatus(id, status, metaRef.current(id)).then((r) => {
      if (r === 'local') toast('Saved on this device, but the sync service did not answer — tap “↑ to sync” to hand it over');
    });
  }, []);

  const onSync = () => {
    if (!pending(getSyncState()).total) { toast('Everything on this device is already synced'); return; }
    toast('Pushing to your other devices…');
    pushAllPending((id) => metaRef.current(id)).then(({ ok, fail }) => {
      if (!fail) { toast(`Synced ${plural(ok, 'change')} — open it on another device`); return; }
      const blob = pendingBlob(pending(getSyncState()));
      (navigator.clipboard?.writeText(blob) ?? Promise.reject()).then(
        () => toast(`Couldn't reach the sync service — copied ${plural(fail, 'change')} for Hermes`),
        () => toast(blob),
      );
    });
  };

  const syncParts = [
    p.adds.length && plural(p.adds.length, 'new check-off'),
    p.skips.length && `${p.skips.length} not-interested`,
    p.dels.length && `${p.dels.length} undone`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="wrap">
      <Header
        channels={data ? data.channels.length : null}
        open={openCount}
        watched={Object.keys(watched).length}
        skipped={Object.keys(skipped).length}
        generated={data?.generated || undefined}
      />
      <AddChannel />
      <Toolbar
        searchRef={searchRef}
        search={search}
        onSearch={(q) => { setSearch(q); write(LS.search, q); }}
        topic={activeTopic}
        topics={topics}
        onTopic={(t) => { setTopic(t); write(LS.topic, t); }}
        pendingTotal={p.total}
        remoteUp={sync.remoteUp}
        onSync={onSync}
        onRefresh={() => load(true).then(() => toast('Reloaded data'))}
        hideDismissed={hideDismissed}
        onToggleHide={() => setHideDismissed((h) => { write(LS.hideWatched, !h); return !h; })}
      />

      <main>
        {error && !data ? (
          <section className="card empty">
            <h2>Couldn't load data</h2>
            <p>data/videos.json isn't available yet. Run the collector, then hit refresh.<br /><code>{error}</code></p>
          </section>
        ) : !data ? null : !data.channels.length ? (
          <section className="card empty">
            <h2>No channels yet</h2>
            <p>Add a channel above (or paste the link in Discord) and it'll show up here after the next refresh.</p>
          </section>
        ) : shownViews.length ? (
          shownViews.map((v) => (
            <ChannelGroup key={v.channel.url} view={v} hideDismissed={hideDismissed}
              watched={watched} skipped={skipped} onStatus={onStatus} />
          ))
        ) : (
          <section className="card empty"><h2>No matches</h2><p>Nothing matches that filter.</p></section>
        )}
      </main>

      <HistoryPanel
        icon="✓" label="Watched history" verb="checked" undoLabel="unwatch"
        emptyText="Nothing checked off yet." clearLabel="Clear watched history"
        hint={p.total ? `${p.total} to sync` : undefined}
        items={watchedItems}
        onUndo={(id) => onStatus(id, 'open')}
        onClear={() => {
          if (confirm('Clear your watched history on this device? Anything already synced to the server is only cleared if you then push the sync.')) clearWatchedHistory();
        }}
        footer={
          <div className="syncrow">
            {p.total ? (
              <>
                <span className="gmeta">{syncParts} not pushed to your other devices yet</span>
                <button className="small" onClick={onSync}>Push now</button>
              </>
            ) : (
              <span className="gmeta">
                {sync.remoteUp ? '✓ In sync across your devices' : '⚠ Sync service unreachable — changes stay on this device'}
                {sync.serverWatched.size ? ` · ${sync.serverWatched.size} watched` : ''}
                {sync.logTruncated ? ' · ⚠ watch log too long to read in full' : ''}
              </span>
            )}
          </div>
        }
      />
      <HistoryPanel
        icon="🚫" label="Not interested" verb="dismissed" undoLabel="undo"
        emptyText="Nothing dismissed. Use 🚫 on a card to hide it without counting it as watched."
        clearLabel="Clear not-interested list"
        items={skippedItems}
        onUndo={(id) => onStatus(id, 'open')}
        onClear={() => {
          if (confirm('Clear your not-interested list on this device? Anything already synced to the server is only cleared if you then push the sync.')) clearSkippedHistory();
        }}
      />

      <footer>
        Data refreshed hourly by the Hermes collector from YouTube's own feeds — no API key. Each video is scored and
        tagged by Jev (TypeSafe's decisions model), so every channel's three slots hold its best-rated unwatched videos
        rather than just the newest. Check-offs sync through here.now Site Data: every device replays the same
        append-only log on load. If the sync service is unreachable the change stays on this device and
        <b> ↑ to sync</b> hands it over.
      </footer>
      <Toast />
    </div>
  );
}
