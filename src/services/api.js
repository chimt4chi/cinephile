// Data layer.
// - VidAPI (vidapi.ru): "recently added" listings and the embed player (vaplayer.ru).
// - Cinemeta (Stremio's public metadata service): search, popular/top/genre catalogs,
//   synopsis, cast and episode lists. Keyed by IMDb ID, which VidAPI's player accepts.
// Every response is normalised into one "title" shape before it is cached or rendered.

const VIDAPI_BASE = 'https://vidapi.ru';
const PLAYER_BASE = 'https://vaplayer.ru/embed';
const CINEMETA_BASE = 'https://v3-cinemeta.strem.io';

export const MOVIE_GENRES = [
  'Action', 'Adventure', 'Animation', 'Biography', 'Comedy', 'Crime', 'Documentary', 'Drama',
  'Family', 'Fantasy', 'History', 'Horror', 'Mystery', 'Romance', 'Sci-Fi', 'Sport', 'Thriller',
  'War', 'Western',
];
export const TV_GENRES = [...MOVIE_GENRES, 'Reality-TV', 'Talk-Show', 'Game-Show'];

// Cinemeta catalog ids: 'top' = Popular, 'imdbRating' = Featured, 'year' = New
export const CATALOGS = {
  popular: 'top',
  featured: 'imdbRating',
  new: 'year',
};

// ---- Response cache -------------------------------------------------------------------
// Layer 1: in-memory (instant). Layer 2: localStorage (survives restarts). Entries are fresh
// for FRESH_MS. Up to REVALIDATE_MS an older copy is shown at once while a new one loads in the
// background; past that the network goes first, and the old copy (up to STALE_MS) is the fallback.
// Only normalised data is cached: raw Cinemeta responses can be several hundred KB.
const FRESH_MS = 10 * 60 * 1000;
const REVALIDATE_MS = 24 * 60 * 60 * 1000;
const STALE_MS = 7 * 24 * 60 * 60 * 1000;
const INDEX_KEY = 'cinephile_api_index_v2'; // { url: saved at }
const ENTRY_PREFIX = 'cinephile_api_v2:'; // + url -> { t, d }
const LEGACY_KEY = 'cinephile_api_cache_v1'; // one big value, slow to read and rewrite
const MAX_PERSISTED = 40;
const REQUEST_TIMEOUT_MS = 12000;

const memory = new Map(); // key -> { t, d }
const inflight = new Map(); // key -> Promise
const pending = new Map(); // entries waiting to be written
let index = null;

function loadIndex() {
  if (index) return index;
  try {
    localStorage.removeItem(LEGACY_KEY);
    index = JSON.parse(localStorage.getItem(INDEX_KEY) || '{}') || {};
  } catch {
    index = {};
  }
  return index;
}

// Every entry is its own small value, written while the app is idle, so saving one response
// never means rewriting all of them
let flushScheduled = false;
const PERSIST_DELAY_MS = 1500;

function savePersisted(key, entry) {
  pending.set(key, entry);
  if (flushScheduled) return;
  flushScheduled = true;
  if (typeof requestIdleCallback === 'function') {
    setTimeout(() => requestIdleCallback(flushPersisted, { timeout: 3000 }), PERSIST_DELAY_MS);
  } else {
    setTimeout(flushPersisted, PERSIST_DELAY_MS);
  }
}

// Android can kill a backgrounded app without warning: write pending entries on the way out
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && pending.size) flushPersisted();
  });
}

function dropOldest(count) {
  const saved = loadIndex();
  Object.keys(saved).sort((a, b) => saved[a] - saved[b]).slice(0, count).forEach(k => {
    delete saved[k];
    localStorage.removeItem(ENTRY_PREFIX + k);
  });
}

/** Writes the waiting entries now. Exported for tests. */
export function flushPersisted() {
  flushScheduled = false;
  const saved = loadIndex();
  const entries = [...pending];
  pending.clear();
  try {
    for (const [key, entry] of entries) {
      const text = JSON.stringify(entry);
      try {
        localStorage.setItem(ENTRY_PREFIX + key, text);
      } catch {
        // Out of room: drop the oldest half and try once more
        dropOldest(Math.ceil(Object.keys(saved).length / 2));
        localStorage.setItem(ENTRY_PREFIX + key, text);
      }
      saved[key] = entry.t;
    }
    dropOldest(Math.max(0, Object.keys(saved).length - MAX_PERSISTED));
    localStorage.setItem(INDEX_KEY, JSON.stringify(saved));
  } catch {
    // Storage is full or unavailable: the app works without it
  }
}

function readCache(key) {
  const mem = memory.get(key);
  if (mem) return mem;
  if (!loadIndex()[key]) return null;
  try {
    const disk = JSON.parse(localStorage.getItem(ENTRY_PREFIX + key));
    if (disk) memory.set(key, disk);
    return disk;
  } catch {
    return null;
  }
}

// Views showing an older copy are told when a newer, different one has arrived. Responses that
// arrive together are announced together, so the page updates once.
const refreshListeners = new Set();
let refreshTimer = null;
export function onCacheRefresh(listener) {
  refreshListeners.add(listener);
  return () => refreshListeners.delete(listener);
}
function announceRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => refreshListeners.forEach(l => l()), 250);
}

async function requestJson(url) {
  const MAX_ATTEMPTS = 3;
  for (let attempt = 1; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (response.status === 429 && attempt < MAX_ATTEMPTS) {
        const retryAfter = parseInt(response.headers.get('Retry-After') || '2', 10);
        await new Promise(r => setTimeout(r, Math.min(Math.max(retryAfter, 1), 8) * 1000));
        continue;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Fetches `url`, transforms it with `normalise`, and caches the transformed result. */
async function cachedFetch(url, normalise, { persist = true } = {}) {
  const key = url;
  const now = Date.now();

  const cached = readCache(key);
  const age = cached ? now - cached.t : Infinity;
  if (age < FRESH_MS) {
    // Prefetched earlier without saving, and now actually opened
    if (persist && !loadIndex()[key] && !pending.has(key)) savePersisted(key, cached);
    return cached.d;
  }

  // Several components often ask for the same thing at once: share one request
  if (!inflight.has(key)) {
    inflight.set(key, requestJson(url)
      .then((json) => {
        const data = normalise(json);
        const entry = { t: Date.now(), d: data };
        memory.set(key, entry);
        if (persist) savePersisted(key, entry);
        if (cached && JSON.stringify(cached.d) !== JSON.stringify(data)) announceRefresh();
        return data;
      })
      .finally(() => inflight.delete(key)));
  }
  const request = inflight.get(key);

  if (age < REVALIDATE_MS) {
    request.catch(() => {}); // offline: keep showing the copy we have
    return cached.d;
  }
  return request.catch((error) => {
    // Offline / service down: a stale copy beats an error screen
    if (age < STALE_MS) {
      console.warn('Using stale cached response:', error.message);
      return cached.d;
    }
    throw error;
  });
}

// ---- Normalisation --------------------------------------------------------------------
// Title shape used across the UI:
// { key, type: 'movie'|'tv', imdbId, tmdbId, title, year, poster, backdrop, logo, rating,
//   genres[], description, runtime, cast[], director[], status }

const isImdbId = (id) => typeof id === 'string' && /^tt\d+$/.test(id);

/** TMDB serves any size from the same path; cards don't need the multi-MB originals. */
export function tmdbImage(url, size = 'w342') {
  if (typeof url !== 'string' || !url) return null;
  return url.replace(/\/t\/p\/(original|w\d+)\//, `/t/p/${size}/`);
}

export function metahubPoster(imdbId, size = 'small') {
  return isImdbId(imdbId) ? `https://images.metahub.space/poster/${size}/${imdbId}/img` : null;
}

export function metahubBackdrop(imdbId) {
  return isImdbId(imdbId) ? `https://images.metahub.space/background/medium/${imdbId}/img` : null;
}

/** The same artwork at 480x270 (about 25 KB instead of 700 KB), for cards and thumbnails. */
export function smallBackdrop(url) {
  return typeof url === 'string' ? url.replace('/background/medium/', '/background/small/') : null;
}

export function episodeThumb(imdbId, season, episode) {
  return isImdbId(imdbId) ? `https://episodes.metahub.space/${imdbId}/${season}/${episode}/w780.jpg` : null;
}

export function titleKey({ imdbId, tmdbId }) {
  return imdbId || (tmdbId ? `tmdb-${tmdbId}` : null);
}

function cleanRating(value) {
  const n = parseFloat(value);
  return Number.isFinite(n) && n > 0 ? n.toFixed(1) : null;
}

function splitGenres(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (typeof value !== 'string') return [];
  return value.split(',').map(g => g.trim()).filter(Boolean);
}

export function fromVidapi(item) {
  const type = item.type === 'tv' ? 'tv' : 'movie';
  const imdbId = isImdbId(item.imdb_id) ? item.imdb_id : null;
  const tmdbId = item.tmdb_id != null && item.tmdb_id !== '' ? String(item.tmdb_id) : null;
  return {
    key: titleKey({ imdbId, tmdbId }),
    type,
    imdbId,
    tmdbId,
    title: item.title || 'Untitled',
    year: item.year || null,
    poster: tmdbImage(item.poster_url) || metahubPoster(imdbId),
    backdrop: metahubBackdrop(imdbId),
    rating: cleanRating(item.rating),
    genres: splitGenres(item.genre),
  };
}

export function fromCinemeta(meta, type) {
  const imdbId = isImdbId(meta.imdb_id) ? meta.imdb_id : (isImdbId(meta.id) ? meta.id : null);
  const tmdbId = meta.moviedb_id ? String(meta.moviedb_id) : null;
  return {
    key: titleKey({ imdbId, tmdbId }),
    type,
    imdbId,
    tmdbId,
    title: meta.name || 'Untitled',
    // Ongoing series come as "2025–"; drop the dangling dash
    year: String(meta.releaseInfo || meta.year || '').replace(/[–-]\s*$/, '') || null,
    poster: meta.poster || metahubPoster(imdbId),
    backdrop: meta.background || metahubBackdrop(imdbId),
    logo: meta.logo || null,
    rating: cleanRating(meta.imdbRating),
    genres: splitGenres(meta.genres || meta.genre),
    description: meta.description || null,
    runtime: meta.runtime || null,
    cast: Array.isArray(meta.cast) ? meta.cast.slice(0, 8) : [],
    director: Array.isArray(meta.director) ? meta.director : [],
    status: meta.status || null,
  };
}

/** Cinemeta "videos" -> sorted episode list. Specials (season 0) go last. */
export function episodesFromVideos(videos, imdbId) {
  if (!Array.isArray(videos)) return [];
  const seen = new Set();
  const list = [];
  for (const v of videos) {
    const season = Number(v.season);
    const episode = Number(v.episode ?? v.number);
    if (!Number.isFinite(season) || !Number.isFinite(episode) || episode < 1) continue;
    const id = `${season}:${episode}`;
    if (seen.has(id)) continue;
    seen.add(id);
    list.push({
      season,
      episode,
      title: v.name || v.title || `Episode ${episode}`,
      overview: v.overview || v.description || null,
      thumbnail: v.thumbnail || episodeThumb(imdbId, season, episode),
      released: v.released || v.firstAired || null,
    });
  }
  const order = (s) => (s === 0 ? Number.MAX_SAFE_INTEGER : s);
  list.sort((a, b) => order(a.season) - order(b.season) || a.episode - b.episode);
  return list;
}

function fromVidapiEpisode(item) {
  const imdbId = isImdbId(item.show_imdb_id) ? item.show_imdb_id : null;
  const tmdbId = item.show_tmdb_id != null ? String(item.show_tmdb_id) : null;
  const season = Number(item.season_number) || 1;
  const episode = Number(item.episode_number) || 1;
  const show = {
    key: titleKey({ imdbId, tmdbId }),
    type: 'tv',
    imdbId,
    tmdbId,
    title: item.show_title || 'TV Show',
    poster: metahubPoster(imdbId),
    backdrop: metahubBackdrop(imdbId),
    genres: [],
  };
  return {
    key: `${show.key}-${season}-${episode}`,
    show,
    season,
    episode,
    title: item.episode_title || `Episode ${episode}`,
    airDate: item.air_date || null,
    thumbnail: episodeThumb(imdbId, season, episode),
  };
}

function dedupe(items) {
  const seen = new Set();
  return items.filter(item => {
    if (!item.key || seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
}

const cinemetaType = (type) => (type === 'tv' ? 'series' : 'movie');

// ---- VidAPI listings ------------------------------------------------------------------

function normalisePage(mapItem) {
  return (json) => ({
    page: Number(json?.page) || 1,
    totalPages: Number(json?.total_pages) || 1,
    total: Number(json?.total) || 0,
    items: dedupe((json?.items || []).map(mapItem)),
  });
}

/** Recently added movies or TV shows. 24 per page. */
export function getLatest(type, page = 1) {
  const path = type === 'tv' ? 'tvshows' : 'movies';
  const p = Math.max(1, Math.floor(page));
  return cachedFetch(`${VIDAPI_BASE}/${path}/latest/page-${p}.json`, normalisePage(fromVidapi));
}

/** Recently added TV episodes. 24 per page. */
export function getLatestEpisodes(page = 1) {
  const p = Math.max(1, Math.floor(page));
  return cachedFetch(`${VIDAPI_BASE}/episodes/latest/page-${p}.json`, normalisePage(fromVidapiEpisode));
}

// ---- Cinemeta catalogs, search and details --------------------------------------------

/**
 * Catalog page from Cinemeta. `catalog` is one of CATALOGS' values.
 * Returns { items, hasMore }. Cinemeta pages are 50 items, addressed by `skip`.
 */
export function getCatalog(type, catalog = CATALOGS.popular, { genre = null, skip = 0 } = {}) {
  const extras = [];
  if (genre) extras.push(`genre=${encodeURIComponent(genre)}`);
  if (skip > 0) extras.push(`skip=${Math.floor(skip)}`);
  const extraPath = extras.length ? `/${extras.join('&')}` : '';
  const url = `${CINEMETA_BASE}/catalog/${cinemetaType(type)}/${catalog}${extraPath}.json`;
  return cachedFetch(url, (json) => {
    const metas = Array.isArray(json?.metas) ? json.metas : [];
    return {
      items: dedupe(metas.map(m => fromCinemeta(m, type)).filter(t => t.imdbId)),
      hasMore: metas.length >= 20,
    };
  });
}

/** Searches movies and TV shows in parallel. Returns { movies, tv }. */
export async function searchTitles(query) {
  const q = query.trim();
  if (q.length < 2) return { movies: [], tv: [] };
  const run = (type) => cachedFetch(
    `${CINEMETA_BASE}/catalog/${cinemetaType(type)}/top/search=${encodeURIComponent(q)}.json`,
    (json) => dedupe((json?.metas || []).map(m => fromCinemeta(m, type)).filter(t => t.imdbId)),
    { persist: false },
  );
  const [movies, tv] = await Promise.allSettled([run('movie'), run('tv')]);
  if (movies.status === 'rejected' && tv.status === 'rejected') throw movies.reason;
  return {
    movies: movies.status === 'fulfilled' ? movies.value : [],
    tv: tv.status === 'fulfilled' ? tv.value : [],
  };
}

/**
 * Full details for a title: Cinemeta metadata merged over what we already know, plus an
 * episode list for TV. Titles without an IMDb ID (some VidAPI shows) can't be looked up,
 * so they come back as-is with `episodes: []`.
 */
export async function getDetails(title, { persist = true } = {}) {
  if (!title?.imdbId) return { ...title, episodes: [] };
  const full = await cachedFetch(detailsUrl(title), (json) => {
    const meta = json?.meta;
    if (!meta) return null;
    return {
      ...fromCinemeta(meta, title.type),
      poster: metahubPoster(title.imdbId, 'medium') || meta.poster,
      episodes: title.type === 'tv' ? episodesFromVideos(meta.videos, title.imdbId) : [],
    };
  }, { persist });
  return mergeDetails(title, full);
}

const detailsUrl = (title) => `${CINEMETA_BASE}/meta/${cinemetaType(title.type)}/${title.imdbId}.json`;

/** Details that are already on this device, without waiting. Null when they aren't. */
export function peekDetails(title) {
  if (!title?.imdbId) return title ? { ...title, episodes: [] } : null;
  const cached = readCache(detailsUrl(title));
  return cached && Date.now() - cached.t < REVALIDATE_MS ? mergeDetails(title, cached.d) : null;
}

function mergeDetails(title, full) {
  if (!full) return { ...title, episodes: [] };
  // Keep fields we already had when Cinemeta lacks them (e.g. TMDB id from VidAPI)
  const merged = { ...title };
  for (const [k, v] of Object.entries(full)) {
    if (v != null && !(Array.isArray(v) && v.length === 0 && k !== 'episodes')) merged[k] = v;
  }
  merged.key = titleKey(merged);
  return merged;
}

// ---- Player ---------------------------------------------------------------------------

/** Builds a vaplayer.ru embed URL. Prefers the IMDb ID, falls back to TMDB. */
export function buildEmbedUrl({ type, imdbId, tmdbId, season, episode, resumeAt, color, title, autoplay = true }) {
  const id = imdbId || tmdbId;
  if (!id) return null;
  const path = type === 'tv'
    ? `tv/${encodeURIComponent(id)}/${Math.max(1, Number(season) || 1)}/${Math.max(1, Number(episode) || 1)}`
    : `movie/${encodeURIComponent(id)}`;
  const params = new URLSearchParams();
  if (color) params.set('primaryColor', color);
  if (title) params.set('title', title);
  params.set('autoplay', autoplay ? '1' : '0');
  if (resumeAt > 5) params.set('resumeAt', String(Math.floor(resumeAt)));
  return `${PLAYER_BASE}/${path}?${params.toString()}`;
}

/** What is known about a title from its address alone (IMDb ids only). Details fill in the rest. */
export function placeholderTitle(type, key) {
  if (!isImdbId(key)) return null;
  return {
    key,
    type,
    imdbId: key,
    tmdbId: null,
    title: null,
    year: null,
    poster: metahubPoster(key),
    backdrop: metahubBackdrop(key),
    rating: null,
    genres: [],
  };
}