// localStorage persistence for Continue Watching, Watchlist, theme and player settings

const STORAGE_KEYS = {
  CONTINUE_WATCHING: 'cinephile_continue_watching',
  WATCHLIST: 'cinephile_watchlist',
  SETTINGS: 'cinephile_settings',
  THEME: 'cinephile_theme',
};

const MAX_CONTINUE = 30;
// Past this point a movie counts as finished and drops out of Continue Watching
const FINISHED_PERCENT = 95;

const DEFAULT_SETTINGS = {
  accentColor: '#f5c451',
  autoNext: true,
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    console.error(`Failed to save ${key}`, e);
  }
}

/** Only the fields cards and the player need; keeps storage small. */
export function slimTitle(t) {
  return {
    key: t.key,
    type: t.type,
    imdbId: t.imdbId || null,
    tmdbId: t.tmdbId || null,
    title: t.title,
    year: t.year || null,
    poster: t.poster || null,
    backdrop: t.backdrop || null,
    rating: t.rating || null,
    genres: Array.isArray(t.genres) ? t.genres.slice(0, 3) : [],
  };
}

// ---- Settings -------------------------------------------------------------------------

export function getSettings() {
  return { ...DEFAULT_SETTINGS, ...readJson(STORAGE_KEYS.SETTINGS, {}) };
}

export function saveSettings(updates) {
  const next = { ...getSettings(), ...updates };
  writeJson(STORAGE_KEYS.SETTINGS, next);
  return next;
}

export function getSavedTheme() {
  try {
    return localStorage.getItem(STORAGE_KEYS.THEME) || 'dark';
  } catch {
    return 'dark';
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(STORAGE_KEYS.THEME, theme);
  } catch {
    // Storage unavailable (private mode); theme just won't persist
  }
}

// ---- Continue Watching ----------------------------------------------------------------
// One entry per title: { key, item, season, episode, currentTime, duration, progressPercent, updatedAt }

export function getContinueWatching() {
  const list = readJson(STORAGE_KEYS.CONTINUE_WATCHING, []);
  return Array.isArray(list) ? list : [];
}

export function updateContinueWatching({ item, season = null, episode = null, currentTime = 0, duration = 0 }) {
  if (!item?.key) return getContinueWatching();
  const all = getContinueWatching();
  const existing = all.find(e => e.key === item.key);
  const list = all.filter(e => e.key !== item.key);
  // A "just started" ping (duration 0) for the same episode keeps the known duration
  if (!duration && existing && existing.season === season && existing.episode === episode) {
    duration = existing.duration || 0;
  }
  const progressPercent = duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0;

  if (item.type === 'movie' && progressPercent >= FINISHED_PERCENT) {
    writeJson(STORAGE_KEYS.CONTINUE_WATCHING, list);
    return list;
  }

  const entry = {
    key: item.key,
    item: slimTitle(item),
    season,
    episode,
    currentTime,
    duration,
    progressPercent,
    updatedAt: Date.now(),
  };
  const next = [entry, ...list].slice(0, MAX_CONTINUE);
  writeJson(STORAGE_KEYS.CONTINUE_WATCHING, next);
  return next;
}

export function removeContinueWatching(key) {
  const next = getContinueWatching().filter(e => e.key !== key);
  writeJson(STORAGE_KEYS.CONTINUE_WATCHING, next);
  return next;
}

export function getProgressFor(key) {
  return getContinueWatching().find(e => e.key === key) || null;
}

// ---- Watchlist ------------------------------------------------------------------------

export function getWatchlist() {
  const list = readJson(STORAGE_KEYS.WATCHLIST, []);
  return Array.isArray(list) ? list : [];
}

export function toggleWatchlist(title) {
  const list = getWatchlist();
  const exists = list.some(t => t.key === title.key);
  const next = exists
    ? list.filter(t => t.key !== title.key)
    : [{ ...slimTitle(title), addedAt: Date.now() }, ...list];
  writeJson(STORAGE_KEYS.WATCHLIST, next);
  return next;
}
