import type { Ref } from 'react';
import type { Topic } from '../types';
import { TOPIC_LABEL } from '../lib/feed';

interface Props {
  searchRef: Ref<HTMLInputElement>;
  search: string;
  onSearch: (q: string) => void;
  topic: Topic | 'all';
  topics: Topic[];
  onTopic: (t: Topic | 'all') => void;
  pendingTotal: number;
  remoteUp: boolean;
  onSync: () => void;
  onRefresh: () => void;
  hideDismissed: boolean;
  onToggleHide: () => void;
}

export function Toolbar(p: Props) {
  const dirty = p.pendingTotal > 0 || !p.remoteUp;
  const syncLabel = p.pendingTotal ? `↑ ${p.pendingTotal} to sync` : p.remoteUp ? '✓ synced' : '⚠ offline';
  const syncTitle = p.pendingTotal
    ? `Tap to push this device's ${p.pendingTotal} change${p.pendingTotal === 1 ? '' : 's'} to your other devices`
    : p.remoteUp ? 'In sync across your devices' : 'The sync service is unreachable right now';

  return (
    <div className="toolbar">
      <input
        ref={p.searchRef}
        type="search"
        aria-label="Filter videos"
        placeholder="Filter videos…  ( / )"
        value={p.search}
        onChange={(e) => p.onSearch(e.target.value)}
      />
      <select
        aria-label="Topic"
        title="Show only one kind of video"
        value={p.topic}
        onChange={(e) => p.onTopic(e.target.value as Topic | 'all')}
      >
        <option value="all">All topics</option>
        {p.topics.map((t) => <option key={t} value={t}>{TOPIC_LABEL[t]}</option>)}
      </select>
      <button className={`small sync ${dirty ? 'dirty' : 'ok'}`} title={syncTitle} onClick={p.onSync}>{syncLabel}</button>
      <button className="small" onClick={p.onRefresh}>↻ Refresh data</button>
      <button className="small" aria-pressed={p.hideDismissed} onClick={p.onToggleHide}>
        Hide dismissed · {p.hideDismissed ? 'on' : 'off'}
      </button>
    </div>
  );
}
