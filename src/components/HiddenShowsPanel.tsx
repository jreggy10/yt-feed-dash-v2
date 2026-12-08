import { useState } from 'react';
import { plural } from '../lib/format';

interface Props {
  /** phrase -> how many feed videos it hides right now */
  shows: [phrase: string, hiding: number][];
  onHide: (phrase: string) => void;
  onUnhide: (phrase: string) => void;
}

export function HiddenShowsPanel({ shows, onHide, onUnhide }: Props) {
  const [value, setValue] = useState('');
  return (
    <details className="card watchedbox">
      <summary>
        <span>🙈 Hidden shows · <b>{shows.length}</b></span>
        <span className="gmeta">show / hide</span>
      </summary>
      <div className="wlist">
        {shows.length ? shows.map(([phrase, n]) => (
          <div className="wrow" key={phrase}>
            <span style={{ flex: 1 }}>
              {phrase}
              <span className="gmeta"> · {n ? `hiding ${plural(n, 'video')}` : 'nothing in the feed right now'}</span>
            </span>
            <button className="small ghost" onClick={() => onUnhide(phrase)}>unhide</button>
          </div>
        )) : (
          <div className="gmeta">No hidden shows. Use 🙈 on an entertainment card, or add one here.</div>
        )}
        <form className="addrow" onSubmit={(e) => { e.preventDefault(); if (value.trim()) { onHide(value.trim()); setValue(''); } }}>
          <input type="text" value={value} onChange={(e) => setValue(e.target.value)} maxLength={80}
            placeholder="Show or phrase to hide, e.g. House of the Dragon" aria-label="Show to hide" />
          <button className="small" type="submit">Hide</button>
        </form>
      </div>
    </details>
  );
}
