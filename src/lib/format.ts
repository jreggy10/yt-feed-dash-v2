export function fmtDur(s: number | null | undefined): string {
  if (s == null) return '';
  const t = Math.round(s);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

export function fmtAgo(iso: string | null | undefined, approx = false, now = Date.now()): string {
  if (!iso) return 'date unknown';
  const d = new Date(iso);
  const diff = (now - d.getTime()) / 1000;
  const p = approx ? '~' : '';
  if (diff < 3600) return `${p}${Math.max(1, Math.round(diff / 60))} min ago`;
  if (diff < 86400) return `${p}${Math.round(diff / 3600)} h ago`;
  const days = Math.round(diff / 86400);
  if (days < 30) return `${p}${days} day${days === 1 ? '' : 's'} ago`;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
export function fmtNum(n: number | null | undefined): string {
  return n == null ? '' : compact.format(n);
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
