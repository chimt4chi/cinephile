import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Star } from 'lucide-react';
import Artwork from '../components/Artwork';
import EmptyState from '../components/EmptyState';
import { episodeCode, formatRemaining } from '../services/format';
import { CATALOGS, getCatalog, getLatest, getDetails } from '../services/api';

// Moving quickly through a row shouldn't load every backdrop on the way
const SETTLE_MS = 160;

const pick = (p) => p.then(r => r.items.slice(0, 20));

const SOURCES = [
  { id: 'pop-movies', title: 'Popular movies', load: () => pick(getCatalog('movie', CATALOGS.popular)), ranked: true },
  { id: 'pop-tv', title: 'Popular TV shows', load: () => pick(getCatalog('tv', CATALOGS.popular)), ranked: true },
  { id: 'new-movies', title: 'New releases', load: () => pick(getCatalog('movie', CATALOGS.new)) },
  { id: 'featured', title: 'Featured movies', load: () => pick(getCatalog('movie', CATALOGS.featured)) },
  { id: 'latest-movies', title: 'Recently added movies', load: () => pick(getLatest('movie', 1)) },
  { id: 'featured-tv', title: 'Featured TV shows', load: () => pick(getCatalog('tv', CATALOGS.featured)) },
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
  const [attempt, setAttempt] = useState(0);
  const settleRef = useRef(null);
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
  }, [attempt]);

  useEffect(() => () => clearTimeout(settleRef.current), []);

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
    clearTimeout(settleRef.current);
    settleRef.current = setTimeout(() => setFocused(item), SETTLE_MS);
    const card = event.currentTarget;
    const track = card.parentElement;
    const row = track.parentElement;
    track.scrollTo({ left: card.offsetLeft - track.firstElementChild.offsetLeft, behavior: 'smooth' });
    scrollerRef.current?.scrollTo({ top: row.offsetTop, behavior: 'smooth' });
  }, []);

  const allFailed = SOURCES.every(s => rows[s.id]?.length === 0);

  if (allFailed && continueWatching.length === 0) {
    return (
      <div className="page">
        <EmptyState as="h1" title="Couldn't load the catalogue" text="Check the TV's connection, then try again.">
          <button type="button" className="btn-primary" onClick={() => { setRows({}); setAttempt(n => n + 1); }}>Try again</button>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="tv-home">
      <div className="tv-billboard">
        {hero && (
          <div className="tv-billboard-art" key={hero.key}>
            <Artwork key={hero.backdrop || hero.poster} sources={[hero.backdrop, hero.poster]} eager />
          </div>
        )}
        <div className="tv-billboard-shade" />
        {hero && (
          <div className="tv-billboard-info">
            <h1 className="tv-billboard-title">{hero.title}</h1>
            <p className="meta-line">
              {hero.rating && <span className="score"><Star size={14} fill="currentColor" />{hero.rating}</span>}
              {[hero.type === 'tv' ? 'Series' : 'Movie', hero.year, hero.runtime, ...(hero.genres || []).slice(0, 2)]
                .filter(Boolean).map(m => <span key={m}>{m}</span>)}
            </p>
            {hero.description && <p className="tv-billboard-synopsis">{hero.description}</p>}
          </div>
        )}
      </div>

      <div className="tv-rows" ref={scrollerRef}>
        {continueWatching.length > 0 && (
          <section className="tv-row">
            <h2 className="tv-row-title">Continue watching</h2>
            <div className="tv-track">
              {continueWatching.map(entry => (
                <button
                  key={entry.key}
                  type="button"
                  className="tv-card wide"
                  data-tv-autofocus
                  data-tv-managed-scroll
                  data-focus-id={`continue:${entry.key}`}
                  aria-label={`Resume ${entry.item.title}`}
                  onFocus={(e) => handleFocus(entry.item, e)}
                  onClick={() => onResume(entry)}
                >
                  <Artwork sources={[entry.item.backdrop, entry.item.poster]} label={entry.item.title} />
                  <span className="tv-card-caption">
                    <strong>{entry.item.title}</strong>
                    <span>{[entry.item.type === 'tv' ? episodeCode(entry) : null, formatRemaining(entry)].filter(Boolean).join('  ')}</span>
                  </span>
                  <span className="progress-track"><span style={{ width: `${entry.progressPercent || 0}%` }} /></span>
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
                    data-focus-id={`${source.id}:${item.key}`}
                    aria-label={item.title}
                    onFocus={(e) => handleFocus(item, e)}
                    onClick={() => onViewDetails(item)}
                  >
                    <Artwork sources={[item.poster]} label={item.title} />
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
