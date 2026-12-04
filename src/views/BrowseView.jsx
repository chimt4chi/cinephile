import React, { useCallback, useEffect, useState } from 'react';
import { Film, Tv, Loader2 } from 'lucide-react';
import { CATALOGS, MOVIE_GENRES, TV_GENRES, getCatalog, getLatest } from '../services/api';
import TitleCard from '../components/TitleCard';
import SectionHeader from '../components/SectionHeader';
import { CardGridSkeleton } from '../components/CarouselRow';

export const BROWSE_TABS = [
  { id: 'popular', label: 'Popular' },
  { id: 'featured', label: 'Featured' },
  { id: 'new', label: 'New Releases' },
  { id: 'latest', label: 'Recently Added' },
];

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

export default function BrowseView({ type, tab, onTabChange, onWatch, onViewDetails }) {
  const [genre, setGenre] = useState(null);
  const [items, setItems] = useState([]);
  const [next, setNext] = useState(null);
  const [status, setStatus] = useState('loading'); // loading | more | done | error

  const genres = type === 'tv' ? TV_GENRES : MOVIE_GENRES;
  // VidAPI's "recently added" feed has no genre filter
  const genreEnabled = tab !== 'latest';
  const activeGenre = genreEnabled ? genre : null;

  useEffect(() => {
    let active = true;
    setStatus('loading');
    setItems([]);
    loadPage(type, tab, activeGenre, null)
      .then(r => {
        if (!active) return;
        setItems(r.items);
        setNext(r.next);
        setStatus('done');
      })
      .catch(() => { if (active) setStatus('error'); });
    return () => { active = false; };
  }, [type, tab, activeGenre]);

  const loadMore = useCallback(() => {
    if (next == null || status !== 'done') return;
    setStatus('more');
    loadPage(type, tab, activeGenre, next)
      .then(r => {
        setItems(prev => {
          const seen = new Set(prev.map(i => i.key));
          return [...prev, ...r.items.filter(i => !seen.has(i.key))];
        });
        setNext(r.next);
        setStatus('done');
      })
      .catch(() => setStatus('done'));
  }, [type, tab, activeGenre, next, status]);

  const heading = type === 'tv' ? 'TV Shows' : 'Movies';
  const tabLabel = BROWSE_TABS.find(t => t.id === tab)?.label;

  return (
    <div className="section-wrapper page-section">
      <SectionHeader
        title={heading}
        as="h1"
        icon={type === 'tv' ? Tv : Film}
        subtitle={activeGenre ? `${tabLabel} in ${activeGenre}` : tabLabel}
      />

      <div className="browse-tabs" role="tablist" aria-label={`${heading} lists`}>
        {BROWSE_TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`segmented-btn ${tab === t.id ? 'active' : ''}`}
            onClick={() => onTabChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {genreEnabled && (
        <div className="genre-pills-wrap" role="tablist" aria-label="Filter by genre">
          <button
            type="button"
            role="tab"
            aria-selected={genre === null}
            className={`genre-pill ${genre === null ? 'active' : ''}`}
            onClick={() => setGenre(null)}
          >
            All
          </button>
          {genres.map(g => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={genre === g}
              className={`genre-pill ${genre === g ? 'active' : ''}`}
              onClick={() => setGenre(g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {status === 'loading' && <CardGridSkeleton />}

      {status === 'error' && (
        <div className="empty-state-card">
          <h3 className="empty-state-title">Couldn't load this list</h3>
          <p className="empty-state-text">Check your connection and try again.</p>
        </div>
      )}

      {status !== 'loading' && status !== 'error' && (
        <>
          {items.length === 0 ? (
            <div className="empty-state-card">
              <h3 className="empty-state-title">Nothing here yet</h3>
              <p className="empty-state-text">Try another genre or list.</p>
            </div>
          ) : (
            <div className="title-grid">
              {items.map(item => (
                <TitleCard key={item.key} item={item} onWatch={onWatch} onViewDetails={onViewDetails} />
              ))}
            </div>
          )}
          {next != null && items.length > 0 && (
            <div className="load-more-wrap">
              <button type="button" className="btn-secondary" onClick={loadMore} disabled={status === 'more'}>
                {status === 'more' ? <Loader2 size={16} className="spin" /> : null}
                <span>{status === 'more' ? 'Loading...' : 'Load more'}</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
