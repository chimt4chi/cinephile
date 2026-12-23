// Pure route parsing / building (no browser APIs), so it can be unit tested.
//
//   #/                              home
//   #/movies[/<tab>]  #/tv[/<tab>]  browse lists (tab: popular | featured | new | latest; ?genre=)
//   #/search[?q=]                   search
//   #/settings                      preferences
//   #/watchlist                     saved titles
//   #/title/<type>/<key>[?s=&e=]    a title's own page (s/e highlight an episode)
//   #/watch/<type>/<key>[?s=&e=]    the player
//
// <type> is "movie" or "tv". <key> is an IMDb id ("tt0944947") or "tmdb-<id>" for titles
// that only have a TMDB id.

export const BROWSE_TAB_IDS = ['popular', 'featured', 'new', 'latest'];

const TYPES = ['movie', 'tv'];
const KEY_PATTERN = /^(tt\d{1,12}|tmdb-\d{1,10})$/;
const GENRE_PATTERN = /^[A-Za-z][A-Za-z-]{1,24}$/;
const MAX_QUERY = 80;
const HOME = { name: 'home' };

const safeDecode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

const numberParam = (value, min) => {
  if (value == null || !/^\d{1,4}$/.test(value)) return null;
  const n = Number(value);
  return n >= min ? n : null;
};

/** "#/title/tv/tt0944947?s=1&e=2" -> { name: 'title', type: 'tv', key: 'tt0944947', season: 1, episode: 2 }. Unknown addresses are home. */
export function parseRoute(hash = '') {
  const raw = String(hash).replace(/^#/, '');
  const [path, query = ''] = raw.split('?');
  const [head, a, b] = path.split('/').filter(Boolean).map(safeDecode);

  switch (head) {
    case 'movies':
    case 'tv': {
      const tab = BROWSE_TAB_IDS.includes(a) ? a : 'popular';
      const genre = new URLSearchParams(query).get('genre');
      // The "recently added" feed can't be filtered by genre
      return { name: head, tab, ...(tab !== 'latest' && GENRE_PATTERN.test(genre || '') ? { genre } : {}) };
    }
    case 'search': {
      const q = (new URLSearchParams(query).get('q') || '').trim().slice(0, MAX_QUERY);
      return { name: 'search', ...(q ? { q } : {}) };
    }
    case 'watchlist':
    case 'settings':
      return { name: head };
    case 'title':
    case 'watch': {
      if (!TYPES.includes(a) || !KEY_PATTERN.test(b || '')) return HOME;
      const route = { name: head === 'watch' ? 'player' : 'title', type: a, key: b };
      const params = new URLSearchParams(query);
      const season = numberParam(params.get('s'), 0);
      const episode = numberParam(params.get('e'), 1);
      if (a === 'tv' && season != null && episode != null) {
        route.season = season;
        route.episode = episode;
      }
      return route;
    }
    default:
      return HOME;
  }
}

/** Inverse of parseRoute. */
export function buildHash(route) {
  switch (route?.name) {
    case 'movies':
    case 'tv': {
      const base = route.tab && route.tab !== 'popular' ? `#/${route.name}/${route.tab}` : `#/${route.name}`;
      return route.genre && route.tab !== 'latest' ? `${base}?genre=${encodeURIComponent(route.genre)}` : base;
    }
    case 'search':
      return route.q ? `#/search?q=${encodeURIComponent(route.q)}` : '#/search';
    case 'watchlist':
    case 'settings':
      return `#/${route.name}`;
    case 'title':
    case 'player': {
      const base = `#/${route.name === 'player' ? 'watch' : 'title'}/${route.type}/${route.key}`;
      return route.season != null && route.episode != null ? `${base}?s=${route.season}&e=${route.episode}` : base;
    }
    default:
      return '#/';
  }
}

/** The route for a title page. */
export const titleRoute = (item, episode = null) => ({
  name: 'title',
  type: item.type,
  key: item.key,
  ...(episode ? { season: episode.season, episode: episode.episode } : {}),
});
