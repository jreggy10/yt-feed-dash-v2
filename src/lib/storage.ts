// localStorage keys are the v1 keys on purpose: upgrading a device keeps its
// local check-offs, queued channels and filter settings.
export const LS = {
  watched: 'ytfeed.watched.v1',
  skipped: 'ytfeed.skipped.v1',
  unwatched: 'ytfeed.unwatched.v1',
  unskipped: 'ytfeed.unskipped.v1',
  pending: 'ytfeed.pending.v1',
  hideWatched: 'ytfeed.hideWatched.v1',
  search: 'ytfeed.search.v1',
  topic: 'ytfeed.topic.v1',
  device: 'ytfeed.device.v1',
  // added in v2
  mutes: 'ytfeed.mutes.v2',
  duration: 'ytfeed.duration.v2',
  view: 'ytfeed.view.v2',
  requests: 'ytfeed.requests.v2',
  passphrase: 'ytfeed.passphrase.v2',
} as const;

export function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // private mode / quota: the app still works, it just won't remember
  }
}
