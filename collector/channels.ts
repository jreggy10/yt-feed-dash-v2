// Turning whatever gets pasted into one canonical channel URL (port of v1's yt-dash-add.py).

/** "https://m.youtube.com/@ nick?si=x" → "https://www.youtube.com/@nick"; null when it
 * clearly isn't a YouTube channel (another site, a video link, a playlist). */
export function canonicalChannel(raw: string): string | null {
  let u = raw.trim().replace(/^<|>$/g, '').replace(/\s+/g, '');
  if (!u) return null;
  const hasHost = /^(?:https?:\/\/)?(?:www\.|m\.)?[a-z0-9.-]+\.[a-z]{2,}\//i.test(u);
  if (hasHost && !/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\//i.test(u)) return null;
  u = u.replace(/^https?:\/\//i, '').replace(/^(?:www\.|m\.)?youtube\.com\//i, '');
  u = u.split('?')[0]!.split('#')[0]!.replace(/^\/+|\/+$/g, '');
  // channel home only: drop tabs like /videos, reject watch/playlist/shorts links
  u = u.replace(/\/(?:videos|streams|shorts|featured|about|playlists)$/i, '');
  if (/^(?:watch|playlist|shorts|embed|live|results)\b/i.test(u)) return null;
  if (u.startsWith('@')) return /^@[\w.-]{3,100}$/.test(u) ? `https://www.youtube.com/${u}` : null;
  const m = /^(channel|c|user)\/([\w.-]+)$/i.exec(u);
  if (m) return `https://www.youtube.com/${m[1]!.toLowerCase()}/${m[2]}`;
  const bare = u.replace(/^@+/, '');
  return /^[\w.-]{3,100}$/.test(bare) ? `https://www.youtube.com/@${bare}` : null;
}

/** Comparable form, matching the page's requestKey (src/store/requestStore.ts). */
export const urlKey = (url: string) => url.trim().toLowerCase().replace(/\/+$/, '').replace(/^http:/, 'https:');
