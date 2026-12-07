import type { ReactNode } from 'react';
import { fmtAgo } from '../lib/format';

export interface HistoryItem {
  id: string;
  at: string;
  title: string | null;
  channel: string;
  url: string | null;
}

interface Props {
  icon: string;
  label: string;
  verb: string; // "checked" | "dismissed"
  undoLabel: string;
  emptyText: string;
  clearLabel: string;
  hint?: string;
  items: HistoryItem[];
  onUndo: (id: string) => void;
  onClear: () => void;
  footer?: ReactNode;
}

export function HistoryPanel(p: Props) {
  return (
    <details className="card watchedbox">
      <summary>
        <span>{p.icon} {p.label} · <b>{p.items.length}</b></span>
        <span className="gmeta">{p.hint ?? 'show / hide'}</span>
      </summary>
      <div className="wlist">
        {p.items.length ? (
          p.items.map((it) => (
            <div className="wrow" key={it.id}>
              <span style={{ flex: 1 }}>
                {it.url ? <a href={it.url} target="_blank" rel="noopener">{it.title ?? it.id}</a> : (it.title ?? it.id)}
                <span className="gmeta"> · {it.channel} · {p.verb} {fmtAgo(it.at)}</span>
              </span>
              <button className="small ghost" onClick={() => p.onUndo(it.id)}>{p.undoLabel}</button>
            </div>
          ))
        ) : (
          <div className="gmeta">{p.emptyText}</div>
        )}
      </div>
      {p.footer}
      <div style={{ padding: '0 18px 18px' }}>
        <button className="small ghost" onClick={p.onClear}>{p.clearLabel}</button>
      </div>
    </details>
  );
}
