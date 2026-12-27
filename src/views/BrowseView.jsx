import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2 } from 'lucide-react';
import { CATALOGS, MOVIE_GENRES, TV_GENRES, getCatalog, getLatest } from '../services/api';
import { isTv } from '../services/tv';
import TitleCard from '../components/TitleCard';
import Segmented from '../components/Segmented';
import EmptyState from '../components/EmptyState';
import { CardGridSkeleton } from '../components/CarouselRow';

const TABS = [
  { id: 'popular', label: 'Popular' },
  { id: 'featured', label: 'Featured' },
  { id: 'new', label: 'New' },
  { id: 'latest', label: 'Just added' },
];

// Lists stay loaded while the app is open, so Back returns to the same place in a long list
const lists = new Map(); // "movie|popular|Action" -> { items, next, t }
const KEEP_MS = 10 * 60 * 1000;
const kept = (id) => {
  const entry = lists.get(id);
  return entry && Date.now() - entry.t < KEEP_MS ? entry : null;
};

/** One page of results for a tab. `cursor` is a Cinemeta skip or a VidAPI page number. */
async function loadPage(type, tab, genre, cursor) {
  if (tab === 'latest') {
    const page = cursor || 1;
    const r = await getLatest(type, page);
    return { items: r.items, next: page < r.totalPages ? page + 1 : null };
  }
  const skip = cursor || 0;
  const r = await getCatalog(type, CATALOGS[tab], { genre, skip });
  return { items: r.items, next: r.hasMore ? skip + r.items.length : null };
}

export default function BrowseView({ type, tab, genre = null, onChange, onWatch, onViewDetails }) {
  const tvMode = isTv();
  const genres = type === 'tv' ? TV_GENRES : MOVIE_GENRES;
  // VidAPI's "recently added" feed has no genre filter
  const genreEnabled = tab !== 'latest';
  const heading = type === 'tv' ? 'TV shows' : 'Movies';

  const change = (next) => {
    onChange({ tab, genre, ...next });
    window.scrollTo(0, 0);
  };

  return (
    <div className="page">
      <h1 className="page-title">{heading}</h1>

      <div className="filter-bar">
        <Segmented options={TABS} value={tab} onChange={(id) => change({ tab: id })} label={`${heading} lists`} />
        {genreEnabled && !tvMode && (
          <label className="select">
            <span className="visually-hidden">Genre</span>
            <select value={genre || ''} onChange={(e) => change({ genre: e.target.value || null })}>
              <option value="">All genres</option>
              {genres.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </label>
        )}
      </div>

      {/* A drop-down is awkward with a remote: TVs get the genres as a row */}
      {genreEnabled && tvMode && (
        <div className="chip-row" role="group" aria-label="Genre">
          {[null, ...genres].map(g => (
            <button key={g || 'all'} type="button" aria-pressed={genre === g} className={`chip ${genre === g ? 'active' : ''}`} onClick={() => change({ genre: g })}>
              {g || 'All genres'}
            </button>
          ))}
        </div>
      )}

      <TitleList key={`${type}|${tab}|${genre || ''}`} type={type} tab={tab} genre={genreEnabled ? genre : null} onWatch={onWatch} onViewDetails={onViewDetails} />
    </div>
  );
}

function TitleList({ type, tab, genre, onWatch, onViewDetails }) {
  const id = `${type}|${tab}|${genre || ''}`;
  const [list, setList] = useState(() => kept(id) || { items: [], next: null });
  const [status, setStatus] = useState(() => (kept(id) ? 'done' : 'loading')); // loading | more | done | error | more-error
  const [attempt, setAttempt] = useState(0);
  const endRef = useRef(null);

  const store = useCallback((next) => {
    lists.set(id, { ...next, t: Date.now() });
    // Adding a page of cards must not hold up scrolling or the remote
    startTransition(() => {
      setList(next);
      setStatus('done');
    });
  }, [id]);

  useEffect(() => {
    if (kept(id)) return undefined;
    let active = true;
    loadPage(type, tab, genre, null)
      .then(r => { if (active) store(r); })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [id, type, tab, genre, attempt, store]);

  const loadMore = useCallback(() => {
    if (list.next == null || status === 'more') return;
    setStatus('more');
    loadPage(type, tab, genre, list.next)
      .then(r => {
        const seen = new Set(list.items.map(i => i.key));
        const added = r.items.filter(i => !seen.has(i.key));
        // A page with nothing new means the source has started repeating itself
        store({ items: [...list.items, ...added], next: added.length ? r.next : null });
      })
      .catch(() => setStatus('more-error'));
  }, [type, tab, genre, list, status, store]);

  // Load the next page as the end of the list comes near
  useEffect(() => {
    const el = endRef.current;
    if (!el || status !== 'done' || list.next == null || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) loadMore(); }, { rootMargin: '900px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [status, list.next, loadMore]);

  if (status === 'loading') return <CardGridSkeleton />;
  if (status === 'error') {
    return (
      <EmptyState title="Couldn't load this list" text="Check your connection, then try again.">
        <button type="button" className="btn-primary" onClick={() => { setStatus('loading'); setAttempt(n => n + 1); }}>Try again</button>
      </EmptyState>
    );
  }
  if (list.items.length === 0) return <EmptyState title="Nothing in this list" text="Try another genre or list." />;

  return (
    <>
      <div className="title-grid">
        {list.items.map(item => (
          <TitleCard key={item.key} item={item} onWatch={onWatch} onViewDetails={onViewDetails} />
        ))}
      </div>
      {list.next != null && (
        <div ref={endRef} className="list-end">
          {status === 'more' ? <Loader2 size={22} className="spin" aria-label="Loading more" /> : (
            <button type="button" className="btn-secondary" onClick={loadMore}>
              {status === 'more-error' ? "Couldn't load more. Try again" : 'Load more'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
