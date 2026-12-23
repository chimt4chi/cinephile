// Small display helpers shared by cards, pages and the player.

/** "42 min left", or null when the length isn't known yet. */
export function formatRemaining(entry) {
  if (!entry?.duration) return null;
  const left = Math.max(0, Math.round((entry.duration - entry.currentTime) / 60));
  if (left <= 0) return null;
  return left >= 60 ? `${Math.floor(left / 60)}h ${left % 60}m left` : `${left} min left`;
}

export const episodeCode = ({ season, episode }) => `S${season} E${episode}`;

/** "18 Apr 2011"; future dates read "Airs 18 Apr 2027". Null for missing or invalid dates. */
export function formatAirDate(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const text = date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return date.getTime() > Date.now() ? `Airs ${text}` : text;
}
