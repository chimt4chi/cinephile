import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, buildHash, titleRoute } from '../src/services/routes.js';

test('addresses round-trip for every page', () => {
  const routes = [
    { name: 'home' },
    { name: 'movies', tab: 'popular' },
    { name: 'tv', tab: 'latest' },
    { name: 'movies', tab: 'featured', genre: 'Sci-Fi' },
    { name: 'search' },
    { name: 'search', q: 'tom & jerry: 100%?' },
    { name: 'settings' },
    { name: 'watchlist' },
    { name: 'title', type: 'movie', key: 'tt1517268' },
    { name: 'title', type: 'tv', key: 'tmdb-343625', season: 2, episode: 5 },
    { name: 'player', type: 'tv', key: 'tt0944947', season: 1, episode: 1 },
  ];
  for (const route of routes) assert.deepEqual(parseRoute(buildHash(route)), route);
});

test('title pages have readable addresses', () => {
  assert.equal(buildHash({ name: 'title', type: 'movie', key: 'tt1517268' }), '#/title/movie/tt1517268');
  assert.equal(buildHash({ name: 'player', type: 'tv', key: 'tt0944947', season: 1, episode: 3 }), '#/watch/tv/tt0944947?s=1&e=3');
  assert.equal(buildHash({ name: 'movies', tab: 'popular' }), '#/movies');
  assert.equal(buildHash({ name: 'tv', tab: 'new' }), '#/tv/new');
});

test('empty, unknown and malformed addresses go home', () => {
  for (const hash of ['', '#', '#/', '#/nope', '#/title', '#/title/movie', '#/title/book/tt1', '#/title/movie/not-an-id', '#/title/movie/tt1<script>', '#/watch/tv/../../x']) {
    assert.deepEqual(parseRoute(hash), { name: 'home' }, hash);
  }
});

test('episode parameters are validated and only apply to TV', () => {
  assert.equal(parseRoute('#/title/tv/tt1?s=0&e=1').season, 0);
  assert.equal(parseRoute('#/title/tv/tt1?s=x&e=1').season, undefined);
  assert.equal(parseRoute('#/title/tv/tt1?s=1&e=0').episode, undefined);
  assert.equal(parseRoute('#/title/tv/tt1?s=1').season, undefined);
  assert.equal(parseRoute('#/title/movie/tt1?s=1&e=2').season, undefined);
});

test('browse genres are validated, and dropped where the list cannot be filtered', () => {
  assert.equal(parseRoute('#/tv?genre=Drama').genre, 'Drama');
  assert.equal(parseRoute('#/tv?genre=<script>').genre, undefined);
  assert.equal(parseRoute('#/movies/latest?genre=Drama').genre, undefined);
  assert.equal(buildHash({ name: 'movies', tab: 'latest', genre: 'Drama' }), '#/movies/latest');
});

test('unknown browse tabs fall back to popular', () => {
  assert.deepEqual(parseRoute('#/movies/whatever'), { name: 'movies', tab: 'popular' });
});

test('titleRoute builds a route from a title, optionally with an episode', () => {
  const show = { type: 'tv', key: 'tt0903747' };
  assert.deepEqual(titleRoute(show), { name: 'title', type: 'tv', key: 'tt0903747' });
  assert.equal(buildHash(titleRoute(show, { season: 5, episode: 14 })), '#/title/tv/tt0903747?s=5&e=14');
});
