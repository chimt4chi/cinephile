import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Loader2, Search, X } from 'lucide-react';
import { MOVIE_GENRES, searchTitles } from '../services/api';
import { navigate } from '../services/router';
import { getRecentSearches, rememberSearch, clearRecentSearches } from '../services/storage';
import { isTv } from '../services/tv';
import TitleCard from '../components/TitleCard';
import Segmented from '../components/Segmented';
import EmptyState from '../components/EmptyState';
import RouteLink from '../components/RouteLink';
import TvKeyboard from '../tv/TvKeyboard';

const DEBOUNCE_MS = 350;
const MIN_LENGTH = 2;
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV shows' },
];
const NONE = { q: '', movies: [], tv: [], failed: false };

/** Search page. What was typed lives in the address, so Back returns to the same results. */
export default function SearchView({ initialQuery = '', onWatch, onViewDetails }) {
  const tvMode = isTv();
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState('all');
  const [result, setResult] = useState(NONE);
  const [recent, setRecent] = useState(getRecentSearches);
  const [attempt, setAttempt] = useState(0);
  const inputRef = useRef(null);
  const firstRun = useRef(true);
  const q = query.trim();
  const searching = q.length >= MIN_LENGTH;
  const loading = searching && result.q !== q;

  // With a mouse, start typing straight away. On touch that would cover the page with a keyboard.
  useEffect(() => {
    if (!initialQuery && window.matchMedia?.('(hover: hover)').matches) inputRef.current?.focus();
  }, [initialQuery]);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      firstRun.current = false;
      navigate({ name: 'search', q }, { replace: true });
      if (q.length < MIN_LENGTH) return;
      searchTitles(q)
        .then(r => { if (active) setResult({ q, ...r, failed: false }); })
        .catch(() => { if (active) setResult({ ...NONE, q, failed: true }); });
    }, firstRun.current ? 0 : DEBOUNCE_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [q, attempt]);

  // Stable handlers, so typing doesn't re-render every result
  const latest = useRef(q);
  useEffect(() => { latest.current = q; }, [q]);
  const open = useCallback((item) => { rememberSearch(latest.current); onViewDetails(item); }, [onViewDetails]);
  const watch = useCallback((item) => { rememberSearch(latest.current); onWatch(item); }, [onWatch]);

  // Interleave so the best movie and show matches both appear near the top
  const merged = useMemo(() => {
    const list = [];
    for (let i = 0; i < Math.max(result.movies.length, result.tv.length); i++) {
      if (filter !== 'tv' && result.movies[i]) list.push(result.movies[i]);
      if (filter !== 'movie' && result.tv[i]) list.push(result.tv[i]);
    }
    return list;
  }, [result, filter]);

  const body = searching ? (
    <>
      <div className="filter-bar">
        <Segmented options={FILTERS} value={filter} onChange={setFilter} label="Show" />
        {loading && <Loader2 size={18} className="spin" aria-label="Searching" />}
      </div>
      <div aria-live="polite">
        {!loading && result.failed && (
          <EmptyState title="Search isn't responding" text="Check your connection, then try again.">
            <button type="button" className="btn-primary" onClick={() => { setResult(NONE); setAttempt(n => n + 1); }}>Try again</button>
          </EmptyState>
        )}
        {!loading && !result.failed && merged.length === 0 && (
          <EmptyState title={`No matches for “${q}”`} text="Check the spelling, or try a shorter part of the title." />
        )}
      </div>
      {merged.length > 0 && (
        <div className={`title-grid ${loading ? 'is-refreshing' : ''}`}>
          {merged.map(item => <TitleCard key={`${item.type}-${item.key}`} item={item} showType onWatch={watch} onViewDetails={open} />)}
        </div>
      )}
    </>
  ) : (
    <>
      {recent.length > 0 && (
        <section className="search-block">
          <div className="section-header">
            <h2 className="section-title">Recent searches</h2>
            <button type="button" className="text-btn" onClick={() => setRecent(clearRecentSearches())}>Clear</button>
          </div>
          <div className="chip-wrap">
            {recent.map(r => (
              <button key={r} type="button" className="chip" onClick={() => setQuery(r)}>
                <History size={14} aria-hidden="true" />
                {r}
              </button>
            ))}
          </div>
        </section>
      )}
      {[['movies', 'Movies by genre'], ['tv', 'TV shows by genre']].map(([name, title]) => (
        <section key={name} className="search-block">
          <h2 className="section-title">{title}</h2>
          <div className="genre-grid">
            {MOVIE_GENRES.map(genre => (
              <RouteLink key={genre} to={{ name, genre }} className="genre-tile" data-focus-id={`${name}-${genre}`}>{genre}</RouteLink>
            ))}
          </div>
        </section>
      ))}
    </>
  );

  if (tvMode) {
    return (
      <div className="page tv-search">
        <div className="tv-search-side">
          <h1 className="visually-hidden">Search</h1>
          <p className={`tv-search-query ${query ? '' : 'is-empty'}`} aria-live="polite">{query || 'Search'}</p>
          <TvKeyboard value={query} onChange={setQuery} />
        </div>
        <div className="tv-search-results">{body}</div>
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="visually-hidden">Search</h1>
      <form className="search-field" role="search" onSubmit={(e) => { e.preventDefault(); inputRef.current?.blur(); }}>
        <Search size={20} aria-hidden="true" />
        <input
          id="search-input"
          ref={inputRef}
          type="search"
          placeholder="Movie or TV show"
          value={query}
          onChange={e => setQuery(e.target.value)}
          aria-label="Search movies and TV shows"
          autoComplete="off"
          enterKeyHint="search"
        />
        {query && (
          <button type="button" className="icon-btn small" onClick={() => { setQuery(''); inputRef.current?.focus(); }} aria-label="Clear search">
            <X size={18} />
          </button>
        )}
      </form>
      {body}
    </div>
  );
}
