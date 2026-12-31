const PLATFORM_NAMES = { web: 'Website', android: 'Android', tv: 'TV', windows: 'Windows' };

export const count = (n) => Number(n || 0).toLocaleString();
export const platformName = (p) => PLATFORM_NAMES[p] || p;
export const clock = (at) => new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const date = (at) => new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export function ago(at, now = Date.now()) {
  if (!at) return 'Never';
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 3) return 'Now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return date(at);
}

export function length(seconds) {
  const minutes = Math.round((seconds || 0) / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

export const titleOf = ({ title, type, season, episode }) => (type === 'tv' && episode ? `${title} S${season} E${episode}` : title);

/** Five-minute buckets added up into equal bars that end now; quiet times are zero. */
export function loadBars(buckets, now, hours = 24, minutes = 30) {
  const size = minutes * 60000;
  const total = (hours * 60) / minutes;
  const start = Math.ceil(now / size) * size - total * size;
  const bars = Array.from({ length: total }, (_, i) => ({ at: start + i * size, requests: 0, errors: 0, totalMs: 0, maxMs: 0 }));
  for (const b of buckets) {
    const bar = bars[Math.floor((b.bucket - start) / size)];
    if (!bar) continue;
    bar.requests += b.requests;
    bar.errors += b.errors;
    bar.totalMs += b.total_ms;
    bar.maxMs = Math.max(bar.maxMs, b.max_ms);
  }
  return bars;
}
