import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal browser stand-ins; api.js only needs localStorage and fetch
const store = {};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = v; },
  removeItem: (k) => { delete store[k]; },
};

let calls = 0;
let mode = 'ok';
let lastUrl = null;
const vidapiPage = {
  page: 1,
  per_page: 24,
  total: 2,
  total_pages: 3,
  items: [
    { tmdb_id: 385687, imdb_id: 'tt1517268', title: 'Fast X', year: '2023', poster_url: 'https://image.tmdb.org/t/p/original/a.jpg', rating: '7.1', genre: 'Action, Crime', type: 'movie' },
    { tmdb_id: 1, imdb_id: null, title: 'No IMDb', year: '2026', poster_url: '', rating: '0.0', genre: '', type: 'movie' },
  ],
};
globalThis.fetch = async (url) => {
  calls++;
  lastUrl = url;
  if (mode === 'down') throw new Error('network down');
  if (mode === '429' && calls === 1) return { status: 429, ok: false, headers: { get: () => '1' } };
  return { status: 200, ok: true, headers: { get: () => null }, json: async () => vidapiPage };
};

const reset = () => {
  calls = 0;
  mode = 'ok';
  for (const k of Object.keys(store)) delete store[k];
};

// Each test imports a fresh copy of the module so its in-memory cache starts empty
const load = (tag) => import(`../src/services/api.js?${tag}`);

test('VidAPI items are normalised', async () => {
  reset();
  const api = await load('normalise');
  const page = await api.getLatest('movie', 1);
  assert.equal(lastUrl, 'https://vidapi.ru/movies/latest/page-1.json');
  assert.equal(page.totalPages, 3);
  const [withImdb, tmdbOnly] = page.items;
  assert.equal(withImdb.key, 'tt1517268');
  assert.equal(withImdb.poster, 'https://image.tmdb.org/t/p/w342/a.jpg');
  assert.equal(withImdb.rating, '7.1');
  assert.deepEqual(withImdb.genres, ['Action', 'Crime']);
  assert.equal(tmdbOnly.key, 'tmdb-1');
  assert.equal(tmdbOnly.rating, null);
});

test('identical concurrent requests share one network call', async () => {
  reset();
  const api = await load('dedupe');
  await Promise.all([api.getLatest('movie', 1), api.getLatest('movie', 1)]);
  assert.equal(calls, 1);
});

test('fresh responses are served from cache and persisted', async () => {
  reset();
  const api = await load('fresh');
  await api.getLatest('tv', 1);
  await api.getLatest('tv', 1);
  assert.equal(calls, 1);
  assert.equal(entries().length, 0, 'writes are batched, not immediate');
  api.flushPersisted();
  assert.equal(entries().length, 1);
});

const entries = () => Object.keys(store).filter(k => k.startsWith('cinephile_api_v2:'));
const age = (hours) => entries().forEach(k => {
  store[k] = JSON.stringify({ ...JSON.parse(store[k]), t: Date.now() - hours * 60 * 60 * 1000 });
});

test('an older copy shows at once and is refreshed in the background', async () => {
  reset();
  const first = await load('swr-a');
  await first.getLatest('movie', 4);
  first.flushPersisted();
  age(1);
  const key = entries()[0];
  const saved = JSON.parse(store[key]);
  saved.d.items[0].title = 'Yesterday';
  store[key] = JSON.stringify(saved);
  calls = 0;
  const restarted = await load('swr-b');
  const refreshed = new Promise(resolve => restarted.onCacheRefresh(resolve));
  assert.equal((await restarted.getLatest('movie', 4)).items[0].title, 'Yesterday');
  await refreshed;
  assert.equal(calls, 1);
  assert.equal((await restarted.getLatest('movie', 4)).items[0].title, 'Fast X');
});

test('only the newest responses are kept on the device', async () => {
  reset();
  const api = await load('limit');
  for (let page = 1; page <= 45; page++) await api.getLatest('movie', page);
  api.flushPersisted();
  assert.equal(entries().length, 40);
});

test('stale persisted data is used when the network is down', async () => {
  reset();
  const first = await load('stale-a');
  await first.getLatest('movie', 2);
  first.flushPersisted();
  age(48);
  mode = 'down';
  calls = 0;
  const restarted = await load('stale-b'); // simulates an app restart
  const result = await restarted.getLatest('movie', 2);
  assert.equal(calls, 1);
  assert.ok(result.items.length > 0);
});

test('HTTP 429 is retried after Retry-After', async () => {
  reset();
  mode = '429';
  const api = await load('rate');
  await api.getLatest('movie', 3);
  assert.equal(calls, 2);
});

test('embed URLs follow the VidAPI formats', async () => {
  const api = await load('embed');
  assert.equal(
    api.buildEmbedUrl({ type: 'movie', imdbId: 'tt1517268', color: '#e50914' }),
    'https://vaplayer.ru/embed/movie/tt1517268?primaryColor=%23e50914&autoplay=1',
  );
  assert.equal(
    api.buildEmbedUrl({ type: 'tv', tmdbId: '205715', season: 2, episode: 3, resumeAt: 1200.7 }),
    'https://vaplayer.ru/embed/tv/205715/2/3?autoplay=1&resumeAt=1200',
  );
  assert.equal(api.buildEmbedUrl({ type: 'movie' }), null);
});

test('episode lists are sorted with specials last and duplicates dropped', async () => {
  const api = await load('episodes');
  const eps = api.episodesFromVideos([
    { season: 0, episode: 1, name: 'Special' },
    { season: 2, episode: 1, name: 'S2E1' },
    { season: 1, number: 2, name: 'S1E2' },
    { season: 1, episode: 1, name: 'S1E1' },
    { season: 1, episode: 1, name: 'dup' },
  ], 'tt0944947');
  assert.deepEqual(eps.map(e => `${e.season}x${e.episode}`), ['1x1', '1x2', '2x1', '0x1']);
  assert.equal(eps[0].thumbnail, 'https://episodes.metahub.space/tt0944947/1/1/w780.jpg');
});
