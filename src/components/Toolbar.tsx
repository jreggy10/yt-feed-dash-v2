import type { ReactNode, Ref } from 'react';
import type { Topic } from '../types';
import { DURATIONS, DURATION_LABEL, TOPIC_LABEL, type Duration, type View } from '../lib/feed';
import type { Prefs } from '../lib/prefs';

interface Props {
  searchRef: Ref<HTMLInputElement>;
  prefs: Prefs;
  onPref: <K extends keyof Prefs>(key: K, value: Prefs[K]) => void;
  topicCounts: Map<Topic, number>;
  picksCount: number;
  pendingTotal: number;
  remoteUp: boolean;
  /** this device needs the passphrase before it can sync */
  locked: boolean;
  unlockId: string;
  onSync: () => void;
  onRefresh: () => void;
  hideDismissed: boolean;
  onToggleHide: () => void;
}

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button type="button" className={`fchip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick} title={title}>
      {children}
    </button>
  );
}

export function Toolbar(p: Props) {
  const { prefs, onPref } = p;
  const dirty = p.pendingTotal > 0 || !p.remoteUp;
  const syncLabel = p.pendingTotal ? `↑ ${p.pendingTotal} to sync` : p.remoteUp ? '✓ synced' : '⚠ offline';
  const syncTitle = p.pendingTotal
    ? `Tap to push this device's ${p.pendingTotal} change${p.pendingTotal === 1 ? '' : 's'} to your other devices`
    : p.remoteUp ? 'In sync across your devices' : 'The sync service is unreachable right now';
  const setTopic = (t: Topic | 'all') => onPref('topic', prefs.topic === t ? 'all' : t);

  return (
    <div className="toolbar-wrap">
      <div className="toolbar">
        <div className="seg" role="group" aria-label="View">
          {(['channels', 'picks'] as View[]).map((v) => (
            <button key={v} type="button" className={prefs.view === v ? 'on' : ''} aria-pressed={prefs.view === v} onClick={() => onPref('view', v)}>
              {v === 'channels' ? 'By channel' : <>Top picks <b>{p.picksCount}</b></>}
            </button>
          ))}
        </div>
        <input
          ref={p.searchRef}
          type="search"
          aria-label="Filter videos"
          placeholder="Filter videos…  ( / )"
          value={prefs.search}
          onChange={(e) => onPref('search', e.target.value)}
        />
        {p.locked ? (
          <button className="small sync dirty" popoverTarget={p.unlockId}
            title="Enter your passphrase once on this device to sync changes">
            🔒 Unlock{p.pendingTotal ? ` · ${p.pendingTotal} waiting` : ''}
          </button>
        ) : (
          <button className={`small sync ${dirty ? 'dirty' : 'ok'}`} title={syncTitle} onClick={p.onSync}>{syncLabel}</button>
        )}
        <button className="small" onClick={p.onRefresh} title="Reload the feed and your sync logs">↻</button>
        <button className="small" aria-pressed={!p.hideDismissed} onClick={p.onToggleHide}
          title="Show watched and not-interested videos dimmed after the new ones">
          {p.hideDismissed ? 'Show dismissed' : 'Hide dismissed'}
        </button>
      </div>
      <div className="chips" role="group" aria-label="Filters">
        <Chip on={prefs.topic === 'all'} onClick={() => onPref('topic', 'all')}>All</Chip>
        {[...p.topicCounts].map(([t, n]) => (
          <Chip key={t} on={prefs.topic === t} onClick={() => setTopic(t)}>
            {TOPIC_LABEL[t]} <span className="n">{n}</span>
          </Chip>
        ))}
        <span className="chip-sep" aria-hidden="true" />
        {DURATIONS.map((d: Duration) => (
          <Chip key={d} on={prefs.duration === d} onClick={() => onPref('duration', d)}>{DURATION_LABEL[d]}</Chip>
        ))}
      </div>
    </div>
  );
}
