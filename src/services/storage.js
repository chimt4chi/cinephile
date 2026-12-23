// localStorage persistence for Continue Watching, Watchlist, theme and player settings

const STORAGE_KEYS = {
  CONTINUE_WATCHING: 'cinephile_continue_watching',
  WATCHLIST: 'cinephile_watchlist',
  SETTINGS: 'cinephile_settings',
  THEME: 'cinephile_theme',
  SEARCHES: 'cinephile_recent_searches',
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
  if (!item?.key || !item.title) return getContinueWatching();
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

export function clearContinueWatching() {
  writeJson(STORAGE_KEYS.CONTINUE_WATCHING, []);
  return [];
}

/** Undo for remove / clear: puts entries back unless the title has newer progress by now. */
export function restoreContinueWatching(entries) {
  const current = getContinueWatching();
  const next = [...current, ...entries.filter(e => !current.some(c => c.key === e.key))]
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, MAX_CONTINUE);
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

/** Undo for removing a title: puts it back where it was. */
export function restoreToWatchlist(entry) {
  const current = getWatchlist();
  if (current.some(t => t.key === entry.key)) return current;
  const next = [...current, entry].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  writeJson(STORAGE_KEYS.WATCHLIST, next);
  return next;
}

// ---- Recent searches ------------------------------------------------------------------

const MAX_SEARCHES = 8;

export function getRecentSearches() {
  const list = readJson(STORAGE_KEYS.SEARCHES, []);
  return Array.isArray(list) ? list.filter(q => typeof q === 'string') : [];
}

export function rememberSearch(query) {
  const q = query.trim();
  if (q.length < 2) return getRecentSearches();
  const next = [q, ...getRecentSearches().filter(s => s.toLowerCase() !== q.toLowerCase())].slice(0, MAX_SEARCHES);
  writeJson(STORAGE_KEYS.SEARCHES, next);
  return next;
}

export function clearRecentSearches() {
  writeJson(STORAGE_KEYS.SEARCHES, []);
  return [];
}

// ---- Recently opened titles -----------------------------------------------------------
// A title page can be opened from a link or after a reload, with only its address to go on.
// Remembering what was opened lets it come back with its poster and name straight away, and
// is the only source for shows that have no IMDb id (their details can't be looked up).

const TITLES_KEY = 'cinephile_titles';
const MAX_TITLES = 80;
let titleCache = null;

function loadTitles() {
  if (!titleCache) {
    const stored = readJson(TITLES_KEY, {});
    titleCache = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  }
  return titleCache;
}

export function rememberTitle(title) {
  if (!title?.key || !title.title) return;
  const all = loadTitles();
  delete all[title.key]; // re-insert so the newest entry sits last
  all[title.key] = slimTitle(title);
  const keys = Object.keys(all);
  if (keys.length > MAX_TITLES) keys.slice(0, keys.length - MAX_TITLES).forEach(k => delete all[k]);
  writeJson(TITLES_KEY, all);
}

export function recallTitle(key) {
  return loadTitles()[key] || null;
}