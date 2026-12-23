import { getContinueWatching, recallTitle } from './storage';
import { placeholderTitle } from './api';

// Above this a saved position counts as finished, so playback restarts from the beginning
export const RESUME_LIMIT_PERCENT = 95;

/** The title a route points at: remembered if it was opened before, otherwise built from its IMDb id. */
export function titleFromRoute(route) {
  if (!route?.key) return null;
  return recallTitle(route.key) || placeholderTitle(route.type, route.key);
}

/**
 * Where playback should begin for a title: { season, episode, resumeAt }.
 * The episode comes from the route when it names one, else from saved progress, else S1 E1.
 * The position is only resumed for the same episode, and not once it was (nearly) finished.
 */
export function resolveStart(item, route = {}) {
  const saved = getContinueWatching().find(e => e.key === item.key) || null;
  const resumable = saved && (saved.progressPercent || 0) < RESUME_LIMIT_PERCENT;

  if (item.type !== 'tv') return { resumeAt: resumable ? saved.currentTime : 0 };

  if (route.season != null && route.episode != null) {
    const same = saved && saved.season === route.season && saved.episode === route.episode;
    return { season: route.season, episode: route.episode, resumeAt: same && resumable ? saved.currentTime : 0 };
  }
  if (saved?.season != null) {
    return { season: saved.season, episode: saved.episode, resumeAt: resumable ? saved.currentTime : 0 };
  }
  return { season: 1, episode: 1, resumeAt: 0 };
}
