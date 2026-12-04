import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Star } from 'lucide-react';
import { CATALOGS, getCatalog, getLatest, getDetails } from '../services/api';

const pick = (p) => p.then(r => r.items.slice(0, 20));

const SOURCES = [
  { id: 'pop-movies', title: 'Popular Movies', load: () => pick(getCatalog('movie', CATALOGS.popular)), ranked: true },
  { id: 'pop-tv', title: 'Popular TV Shows', load: () => pick(getCatalog('tv', CATALOGS.popular)), ranked: true },
  { id: 'new-movies', title: 'New Releases', load: () => pick(getCatalog('movie', CATALOGS.new)) },
  { id: 'featured', title: 'Featured Movies', load: () => pick(getCatalog('movie', CATALOGS.featured)) },
  { id: 'latest-movies', title: 'Recently Added Movies', load: () => pick(getLatest('movie', 1)) },
  { id: 'featured-tv', title: 'Featured TV Shows', load: () => pick(getCatalog('tv', CATALOGS.featured)) },
  ...['Action', 'Comedy', 'Sci-Fi', 'Horror', 'Animation'].map(genre => ({
    id: `genre-${genre}`,
    title: genre,
    load: () => pick(getCatalog('movie', CATALOGS.popular, { genre })),
  })),
];

// Netflix-style TV home: a billboard that follows the focused poster, above rows that
// scroll so the focused row sits at the top and the focused card at the left edge.
export default function TvHomeView({ continueWatching = [], onResume, onViewDetails }) {
  const [rows, setRows] = useState({});
  const [focused, setFocused] = useState(null);
  const [extra, setExtra] = useState({}); // details fetched for titles without a synopsis
  const scrollerRef = useRef(null);

  useEffect(() => {
    let active = true;
    SOURCES.forEach(source => {
      source.load()
        .then(items => { if (active) setRows(prev => ({ ...prev, [source.id]: items })); })
        .catch(() => { if (active) setRows(prev => ({ ...prev, [source.id]: [] })); });
    });
    return () => { active = false; };
  }, []);

  const billboard = focused || continueWatching[0]?.item || rows['pop-movies']?.[0] || null;

  // Fetch the synopsis once the remote rests on a title for a moment
  const needsDetails = billboard && !billboard.description && !extra[billboard.key] ? billboard : null;
  useEffect(() => {
    if (!needsDetails) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      getDetails(needsDetails)
        .then(d => { if (active && d) setExtra(prev => ({ ...prev, [needsDetails.key]: d })); })
        .catch(() => {});
    }, 400);
    return () => { active = false; clearTimeout(timer); };
  }, [needsDetails]);

  const hero = useMemo(() => (billboard ? { ...billboard, ...extra[billboard.key] } : null), [billboard, extra]);

  const handleFocus = useCallback((item, event) => {
    setFocused(item);
    const card = event.currentTarget;
    const track = card.parentElement;
    const row = track.parentElement;
    track.scrollTo({ left: card.offsetLeft - track.firstElementChild.offsetLeft, behavior: 'smooth' });
    scrollerRef.current?.scrollTo({ top: row.offsetTop, behavior: 'smooth' });
  }, []);

  const backdrop = hero?.backdrop || hero?.poster;

  return (
    <div className="tv-home">
      <div className="tv-billboard">
        {backdrop && (
          <img key={backdrop} src={backdrop} alt="" className={`tv-billboard-art ${hero.backdrop ? '' : 'poster'}`} decoding="async" />
        )}
        <div className="tv-billboard-shade" />
        {hero && (
          <div className="tv-billboard-info">
            <h1 className="tv-billboard-title">{hero.title}</h1>
            <div className="tv-billboard-meta">
              {hero.rating && <span className="score"><Star size={13} fill="currentColor" /> {hero.rating}</span>}
              {hero.year && <span>{hero.year}</span>}
              <span className="chip">{hero.type === 'tv' ? 'TV' : 'Movie'}</span>
              {hero.runtime && <span>{hero.runtime}</span>}
              {hero.genres?.length > 0 && <span>{hero.genres.slice(0, 3).join(' • ')}</span>}
            </div>
            {hero.description && <p className="tv-billboard-synopsis">{hero.description}</p>}
          </div>
        )}
      </div>

      <div className="tv-rows" ref={scrollerRef}>
        {continueWatching.length > 0 && (
          <section className="tv-row">
            <h2 className="tv-row-title">Continue Watching</h2>
            <div className="tv-track">
              {continueWatching.map(entry => (
                <button
                  key={entry.key}
                  type="button"
                  className="tv-card wide"
                  data-tv-autofocus
                  data-tv-managed-scroll
                  aria-label={`Resume ${entry.item.title}`}
                  onFocus={(e) => handleFocus(entry.item, e)}
                  onClick={() => onResume(entry)}
                >
                  <img src={entry.item.backdrop || entry.item.poster || '/placeholder.svg'} alt="" loading="lazy" decoding="async" />
                  <span className="tv-card-caption">
                    {entry.item.type === 'tv' ? `S${entry.season} E${entry.episode} • ` : ''}{entry.item.title}
                  </span>
                  <span className="tv-card-progress"><span style={{ width: `${entry.progressPercent || 0}%` }} /></span>
                </button>
              ))}
            </div>
          </section>
        )}

        {SOURCES.map(source => {
          const items = rows[source.id];
          if (items && items.length === 0) return null;
          return (
            <section key={source.id} className="tv-row">
              <h2 className="tv-row-title">{source.title}</h2>
              <div className="tv-track">
                {items ? items.map((item, i) => (
                  <button
                    key={item.key}
                    type="button"
                    className="tv-card"
                    data-tv-managed-scroll
                    aria-label={item.title}
                    onFocus={(e) => handleFocus(item, e)}
                    onClick={() => onViewDetails(item)}
                  >
                    <img src={item.poster || '/placeholder.svg'} alt="" loading="lazy" decoding="async" />
                    {source.ranked && i < 10 && <span className="tv-card-rank">{i + 1}</span>}
                  </button>
                )) : Array.from({ length: 7 }, (_, i) => <div key={i} className="tv-card skeleton" />)}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
