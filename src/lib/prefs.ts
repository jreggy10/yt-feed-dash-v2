// View preferences, mirrored into the URL (?q=&topic=&dur=&view=) so bookmarks
// and back/forward work. The URL wins on load; localStorage is the fallback.
import { useCallback, useEffect, useRef, useState } from 'react';
import { TOPICS, type Topic } from '../types';
import { DURATIONS, type Duration, type View } from './feed';
import { LS, read, write } from './storage';

export interface Prefs {
  search: string;
  topic: Topic | 'all';
  duration: Duration;
  view: View;
}

const PARAM = { search: 'q', topic: 'topic', duration: 'dur', view: 'view' } as const;
const DEFAULTS: Prefs = { search: '', topic: 'all', duration: 'any', view: 'channels' };
const STORE = { search: LS.search, topic: LS.topic, duration: LS.duration, view: LS.view } as const;

const valid = {
  search: (v: unknown): v is string => typeof v === 'string',
  topic: (v: unknown): v is Prefs['topic'] => v === 'all' || TOPICS.includes(v as Topic),
  duration: (v: unknown): v is Duration => DURATIONS.includes(v as Duration),
  view: (v: unknown): v is View => v === 'channels' || v === 'picks',
};

/** A URL carrying any filter is the whole truth (missing ones are defaults), so
 * back/forward lands exactly where it was. A bare URL restores this device's last filters. */
export function readPrefs(search = location.search): Prefs {
  const url = new URLSearchParams(search);
  const fromStorage = !Object.values(PARAM).some((p) => url.has(p));
  const pick = <K extends keyof Prefs>(k: K): Prefs[K] => {
    const fromUrl = url.get(PARAM[k]);
    if (fromUrl !== null && valid[k](fromUrl)) return fromUrl as Prefs[K];
    if (!fromStorage) return DEFAULTS[k];
    const stored = read<unknown>(STORE[k], DEFAULTS[k]);
    return (valid[k](stored) ? stored : DEFAULTS[k]) as Prefs[K];
  };
  return { search: pick('search'), topic: pick('topic'), duration: pick('duration'), view: pick('view') };
}

export function prefsToQuery(p: Prefs): string {
  const url = new URLSearchParams();
  for (const k of Object.keys(PARAM) as (keyof Prefs)[]) {
    if (p[k] !== DEFAULTS[k]) url.set(PARAM[k], p[k]);
  }
  const s = url.toString();
  return s ? `?${s}` : '';
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs());
  // latest prefs for the handler: history/storage writes must happen once per change,
  // so they can't live inside a state updater (StrictMode runs those twice)
  const current = useRef(prefs);

  useEffect(() => {
    const onPop = () => { current.current = readPrefs(); setPrefs(current.current); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const update = useCallback(<K extends keyof Prefs>(key: K, value: Prefs[K]) => {
    if (current.current[key] === value) return;
    const next = { ...current.current, [key]: value };
    current.current = next;
    write(STORE[key], value);
    const url = `${location.pathname}${prefsToQuery(next)}${location.hash}`;
    // typing in search replaces the entry; picking a filter is a step Back can undo
    if (key === 'search') history.replaceState(null, '', url);
    else history.pushState(null, '', url);
    setPrefs(next);
  }, []);

  return [prefs, update] as const;
}
