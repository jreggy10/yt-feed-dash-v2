import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { FeedData, WatchStatus } from './types';
import { LS, read, write } from './lib/storage';
import {
  buildChannelViews, countOpen, indexVideos, topicCounts, topPicks, viewSignature,
  type ChannelView, type Lookups, type VideoRef,
} from './lib/feed';
import { loadFeed } from './lib/loadFeed';
import { usePrefs } from './lib/prefs';
import { matchingPhrase } from './lib/mutes';
import { activePhrases, pendingMutes } from './lib/muteState';
import { pending, type SyncState } from './lib/syncState';
import type { VideoMeta } from './lib/watchLog';
import { plural } from './lib/format';
import {
  clearSkippedHistory, clearWatchedHistory, getSyncState, pushAllPending, setStatus, syncFromServer, useSync,
} from './store/watchStore';
import { getMuteState, muteShow, pushPendingMutes, syncMutes, useMutes } from './store/muteStore';
import { pushPendingRequests, syncRequests, unsentRequests, useRequests } from './store/requestStore';
import { toast } from './store/toast';
import { useAuth } from './store/authStore';
import { UnlockPopover, UNLOCK_ID } from './components/UnlockPopover';
import { Header } from './components/Header';
import { AddChannel } from './components/AddChannel';
import { Toolbar } from './components/Toolbar';
import { ChannelGroup } from './components/ChannelGroup';
import { TopPicks } from './components/TopPicks';
import { HistoryPanel, type HistoryItem } from './components/HistoryPanel';
import { HiddenShowsPanel } from './components/HiddenShowsPanel';
import { FeedSkeleton } from './components/Skeleton';
import { Toast } from './components/Toast';

const REFRESH_AFTER_MS = 60_000;

function historyItems(map: Record<string, string>, index: Map<string, VideoRef>, sync: SyncState): HistoryItem[] {
  return Object.entries(map)
    .sort(([, a], [, b]) => Date.parse(b) - Date.parse(a))
    .map(([id, at]) => {
      const hit = index.get(id);
      if (hit) return { id, at, title: hit.video.title, channel: hit.channel.name, url: hit.video.url };
      // rotated out of the feed: use what the log record carried
      const m = sync.logMeta[id];
      return { id, at, title: m?.title ?? null, channel: m?.channel ?? '', url: m ? `https://www.youtube.com/watch?v=${id}` : null };
    });
}

/** Replay all three logs together; the watch result drives the load toast. */
async function syncAll(): Promise<number | null> {
  const [pulled] = await Promise.all([syncFromServer(), syncMutes(), syncRequests()]);
  return pulled;
}

/** Reuse last render's view object for channels whose content didn't change, so
 * memoized ChannelGroups skip re-rendering when you check off one video. */
function useStableViews(views: ChannelView[]): ChannelView[] {
  const cache = useRef(new Map<string, { sig: string; view: ChannelView }>());
  return useMemo(() => views.map((v) => {
    const sig = viewSignature(v);
    const hit = cache.current.get(v.channel.url);
    if (hit && hit.sig === sig && hit.view.channel === v.channel) return hit.view;
    cache.current.set(v.channel.url, { sig, view: v });
    return v;
  }), [views]);
}

export function App() {
  const [data, setData] = useState<FeedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPref] = usePrefs();
  const [hideDismissed, setHideDismissed] = useState(() => read(LS.hideWatched, true));
  const searchRef = useRef<HTMLInputElement>(null);
  const lastSync = useRef(0);
  const sync = useSync();
  const mutes = useMutes();
  const requests = useRequests();

  /** Feed first (render as soon as it lands); logs merge in afterwards. */
  const load = useCallback(async (force: boolean) => {
    lastSync.current = Date.now();
    const logs = syncAll();
    try {
      setData(await loadFeed(force));
      setError(null);
    } catch (e) {
      setError(String(e));
    }
    return logs;
  }, []);

  useEffect(() => {
    let live = true;
    load(false).then((pulled) => {
      if (!live) return;
      const n = pending(getSyncState()).total + pendingMutes(getMuteState()).length;
      if (n) toast(`${pulled ? `${pulled} pulled · ` : ''}${plural(n, 'change')} on this device still to push — tap “↑ ${n} to sync”`);
      else if (pulled) toast(`Synced ${plural(pulled, 'check-off')} from your other devices`);
    });
    return () => { live = false; };
  }, [load]);

  // back on the tab after a while: pick up other devices' changes and a newer feed
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync.current > REFRESH_AFTER_MS) load(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // "/" focuses search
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
  const phrases = useMemo(() => activePhrases(mutes), [mutes]);
  const { watched, skipped } = sync;
  const lookups = useMemo<Lookups>(() => {
    const memo = new Map<string, string | null>();
    return {
      status: (id) => (id in watched ? 'watched' : id in skipped ? 'skipped' : 'open'),
      hiddenBy: (title) => {
        if (!memo.has(title)) memo.set(title, matchingPhrase(title, phrases));
        return memo.get(title)!;
      },
    };
  }, [watched, skipped, phrases]);

  const deferredSearch = useDeferredValue(prefs.search);
  const filters = useMemo(() => ({ search: deferredSearch, topic: prefs.topic, duration: prefs.duration }),
    [deferredSearch, prefs.topic, prefs.duration]);
  const views = useStableViews(useMemo(() => (data ? buildChannelViews(data, lookups, filters) : []), [data, lookups, filters]));
  const picks = useMemo(() => topPicks(views), [views]);
  const counts = useMemo(() => (data ? topicCounts(data, lookups) : new Map()), [data, lookups]);
  const openCount = useMemo(() => (data ? countOpen(data, lookups) : null), [data, lookups]);

  const filtering = filters.search !== '' || filters.topic !== 'all' || filters.duration !== 'any';
  const hasCards = (v: ChannelView) => v.open.length > 0 || (!hideDismissed && v.dismissed.length > 0);
  // filtering: only channels with a match. Otherwise channels with something new first,
  // the caught-up ones folded into one row at the bottom.
  const active = filtering ? views.filter(hasCards) : views.filter((v) => v.open.length > 0);
  const caughtUp = filtering ? [] : views.filter((v) => v.open.length === 0);

  const hiddenShows = useMemo(() => {
    if (!data) return phrases.map((p) => [p, 0] as [string, number]);
    const counts = new Map(phrases.map((p) => [p, 0]));
    for (const vids of Object.values(data.videos)) for (const v of vids) {
      const p = matchingPhrase(v.title, phrases);
      if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
    }
    return [...counts];
  }, [data, phrases]);

  const watchedItems = useMemo(() => historyItems(watched, index, sync), [watched, index, sync]);
  const skippedItems = useMemo(() => historyItems(skipped, index, sync), [skipped, index, sync]);
  const p = pending(sync);
  const unsent = unsentRequests(requests).length;
  const pendingTotal = p.total + pendingMutes(mutes).length + unsent;
  const auth = useAuth();
  const locked = auth.locked || (!auth.hasPassphrase && pendingTotal > 0);

  // handlers read the latest lookups through a ref so memoized cards keep stable callbacks
  const metaRef = useRef<(id: string) => VideoMeta | undefined>(() => undefined);
  const logMeta = sync.logMeta;
  useEffect(() => {
    metaRef.current = (id) => {
      const hit = index.get(id);
      return hit ? { title: hit.video.title, channel: hit.channel.name } : logMeta[id];
    };
  }, [index, logMeta]);

  const onStatus = useCallback((id: string, status: WatchStatus) => {
    const s = getSyncState();
    const before: WatchStatus = id in s.watched ? 'watched' : id in s.skipped ? 'skipped' : 'open';
    const meta = metaRef.current(id);
    setStatus(id, status, meta).then((r) => {
      if (r === 'local') toast('Saved on this device, but the sync service did not answer — tap “↑ to sync” to hand it over');
    });
    const label = status === 'watched' ? 'Marked watched' : status === 'skipped' ? 'Hidden — not interested' : 'Restored';
    toast(label, { label: 'Undo', run: () => { setStatus(id, before, meta); } });
  }, []);

  const onHideShow = useCallback((phrase: string, on: boolean) => {
    muteShow(phrase, on);
    toast(on ? `Hiding “${phrase}”` : `Showing “${phrase}” again`, { label: 'Undo', run: () => { muteShow(phrase, !on); } });
  }, []);

  const onSync = () => {
    if (locked) { document.getElementById(UNLOCK_ID)?.showPopover(); return; }
    if (!pendingTotal) { toast('Everything on this device is already synced'); return; }
    toast('Pushing to your other devices…');
    Promise.all([pushAllPending((id) => metaRef.current(id)), pushPendingMutes(), pushPendingRequests()])
      .then(([w, [mOk, mFail], [rOk, rFail]]) => {
        const ok = w.ok + mOk + rOk, fail = w.fail + mFail + rFail;
        if (!fail) { toast(`Synced ${plural(ok, 'change')} — open it on another device`); return; }
        toast(`Couldn't sync ${plural(fail, 'change')} — still saved here, try again shortly`);
      });
  };

  const onSyncRef = useRef(onSync);
  useEffect(() => { onSyncRef.current = onSync; });

  const syncParts = [
    p.adds.length && plural(p.adds.length, 'new check-off'),
    p.skips.length && `${p.skips.length} not-interested`,
    p.dels.length && `${p.dels.length} undone`,
  ].filter(Boolean).join(' · ');

  const groups = (list: ChannelView[]) => list.map((v) => (
    <ChannelGroup key={v.channel.url} view={v} hideDismissed={hideDismissed} onStatus={onStatus} onHideShow={onHideShow} />
  ));

  let main;
  if (error && !data) {
    main = (
      <section className="card empty">
        <h2>Couldn't load data</h2>
        <p>data/videos.json isn't available yet. Run the collector, then hit refresh.<br /><code>{error}</code></p>
      </section>
    );
  } else if (!data) {
    main = FeedSkeleton;
  } else if (!data.channels.length) {
    main = (
      <section className="card empty">
        <h2>No channels yet</h2>
        <p>Add a channel above and it'll show up here after the next refresh.</p>
      </section>
    );
  } else if (prefs.view === 'picks') {
    main = <TopPicks picks={picks} onStatus={onStatus} onHideShow={onHideShow} />;
  } else if (!active.length && !caughtUp.length) {
    main = <section className="card empty"><h2>No matches</h2><p>Nothing matches those filters.</p></section>;
  } else {
    main = (
      <>
        {active.length ? groups(active) : (
          <section className="card empty"><h2>All caught up 🎉</h2><p>Nothing new from any channel right now.</p></section>
        )}
        {caughtUp.length ? (
          <details className="card caughtup">
            <summary>
              <span>✓ {plural(caughtUp.length, 'channel')} all caught up</span>
              <span className="gmeta">{caughtUp.map((v) => v.channel.name).slice(0, 4).join(', ')}{caughtUp.length > 4 ? '…' : ''}</span>
            </summary>
            <div className="caughtup-body">{groups(caughtUp)}</div>
          </details>
        ) : null}
      </>
    );
  }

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
        prefs={prefs}
        onPref={setPref}
        topicCounts={counts}
        picksCount={picks.length}
        pendingTotal={pendingTotal}
        remoteUp={sync.remoteUp}
        locked={locked}
        unlockId={UNLOCK_ID}
        onSync={onSync}
        onRefresh={() => load(true).then(() => toast('Reloaded'))}
        hideDismissed={hideDismissed}
        onToggleHide={() => setHideDismissed((h) => { write(LS.hideWatched, !h); return !h; })}
      />

      <main>{main}</main>

      <HistoryPanel
        icon="✓" label="Watched history" verb="checked" undoLabel="unwatch"
        emptyText="Nothing checked off yet." clearLabel="Clear watched history"
        hint={pendingTotal ? `${pendingTotal} to sync` : undefined}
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
      <HiddenShowsPanel shows={hiddenShows} onHide={(ph) => onHideShow(ph, true)} onUnhide={(ph) => onHideShow(ph, false)} />

      <footer>
        Refreshed hourly by a GitHub Actions job from YouTube's own feeds — no API key. Jev (TypeSafe's decisions
        model) scores and tags every video, so each channel's three slots hold its best-rated unwatched videos.
        Check-offs, hidden shows and channel requests apply on this device first, then sync to your other devices
        once it's unlocked with your passphrase.
      </footer>
      <UnlockPopover onUnlocked={() => { toast('Unlocked — syncing'); onSyncRef.current(); }} />
      <Toast />
    </div>
  );
}
