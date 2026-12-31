import React, { startTransition, useState, useEffect, useImperativeHandle, useMemo, useRef, useCallback } from 'react';
import { Star } from 'lucide-react';
import Artwork from '../components/Artwork';
import Backdrop from '../components/Backdrop';
import EmptyState from '../components/EmptyState';
import { episodeCode, formatRemaining } from '../services/format';
import { CATALOGS, getCatalog, getLatest, getDetails, peekDetails, smallBackdrop } from '../services/api';
import { useUser } from '../services/account';
import { useAsync } from '../services/useAsync';
import { isReturning } from '../services/router';
import { isRepeating } from '../services/tv';

// Moving quickly through a row shouldn't load every backdrop on the way
const SETTLE_MS = 180;
const DETAILS_MS = 700;
// The page starts with only the cards near the focused one. The rest are added in small steps
// while the remote is resting, so neither opening the page nor a key press waits for them.
const GROW_MS = 120;
const QUIET_MS = 450;
const ROWS_AHEAD = 2;
const CARDS_AHEAD = 9;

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

// Where the remote was when this page was left, so Back can rebuild exactly that part first
let place = { row: 0, cards: {} };
let lastFocusAt = 0;

/** Runs `work` once the remote has been resting for a moment. Returns a cancel function. */
function whenQuiet(work) {
  let idle = 0;
  let timer = 0;
  const wait = () => {
    const left = QUIET_MS - (performance.now() - lastFocusAt);
    if (left > 0) timer = setTimeout(wait, left);
    else idle = requestIdleCallback(() => startTransition(work), { timeout: 1000 });
  };
  timer = setTimeout(wait, GROW_MS);
  return () => { clearTimeout(timer); cancelIdleCallback(idle); };
}

/** Artwork and synopsis of the focused title. Keeps its own state: moving focus re-renders nothing else. */
function Billboard({ first, controlRef }) {
  const [focused, setFocused] = useState(null);
  const [details, setDetails] = useState(null);
  useImperativeHandle(controlRef, () => ({ show: setFocused }), []);
  const item = focused || first;

  // Also makes the title's own page open complete
  useEffect(() => {
    if (!item) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      getDetails(item, { persist: false }).then(d => { if (active) setDetails(d); }).catch(() => {});
    }, DETAILS_MS);
    return () => { active = false; clearTimeout(timer); };
  }, [item]);

  const hero = useMemo(() => {
    if (!item) return null;
    return item.description ? item : { ...item, ...(details?.key === item.key ? details : peekDetails(item)) };
  }, [item, details]);

  return (
    <div className="tv-billboard">
      <div className="tv-billboard-art"><Backdrop sources={[hero?.backdrop]} /></div>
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
  );
}

/** One row. `near` is false while it is far from the focused row: it keeps its height but has no cards. */
const Row = React.memo(function Row({ index, id, title, items, near, wide = false, ranked = false, onFocusCard, onOpen }) {
  const [count, setCount] = useState(() => (place.cards[id] || 0) + CARDS_AHEAD);
  const trackRef = useRef(null);
  const stepRef = useRef(0);

  const total = near && items ? items.length : 0;
  useEffect(() => (count < total ? whenQuiet(() => setCount(n => n + 5)) : undefined), [count, total]);

  const handleFocus = (e, i) => {
    const card = e.currentTarget;
    place.cards[id] = i;
    lastFocusAt = performance.now();
    if (i + 5 > count) setCount(i + CARDS_AHEAD);
    // Cards are evenly spaced: measure the step once, not on every key press
    if (!stepRef.current && i > 0) stepRef.current = (card.offsetLeft - card.parentElement.firstElementChild.offsetLeft) / i;
    trackRef.current.style.transform = `translateX(${-i * stepRef.current}px)`;
    onFocusCard(index, wide ? items[i].item : items[i], card.closest('.tv-row'));
  };

  return (
    <section className="tv-row" data-tv-row>
      <h2 className="tv-row-title">{title}</h2>
      <div className={`tv-track ${near ? 'is-near' : ''}`} ref={trackRef}>
        {!near && <div className={`tv-card ${wide ? 'wide' : ''}`} />}
        {near && !items && Array.from({ length: 7 }, (_, i) => <div key={i} className="tv-card skeleton" />)}
        {near && items?.slice(0, count).map((entry, i) => {
          const item = wide ? entry.item : entry;
          return (
            <button
              key={entry.key}
              type="button"
              className={`tv-card ${wide ? 'wide' : ''}`}
              data-tv-managed-scroll
              data-tv-autofocus={wide || undefined}
              data-focus-id={`${id}:${entry.key}`}
              aria-label={wide ? `Resume ${item.title}` : item.title}
              onFocus={(e) => handleFocus(e, i)}
              onClick={() => onOpen(entry)}
            >
              <Artwork sources={wide ? [smallBackdrop(item.backdrop), item.poster] : [item.poster]} label={item.title} eager={i < CARDS_AHEAD} />
              {ranked && i < 10 && <span className="tv-card-rank">{i + 1}</span>}
              {wide && (
                <>
                  <span className="tv-card-caption">
                    <strong>{item.title}</strong>
                    <span>{[item.type === 'tv' ? episodeCode(entry) : null, formatRemaining(entry)].filter(Boolean).join('  ')}</span>
                  </span>
                  <span className="progress-track"><span style={{ width: `${entry.progressPercent || 0}%` }} /></span>
                </>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
});

const SourceRow = React.memo(function SourceRow({ source, onLoaded, attempt, ...row }) {
  const { data, error } = useAsync(source.load, `tv-${source.id}-${attempt}`);
  const items = error && !data ? NO_ITEMS : data;
  useEffect(() => { if (items) onLoaded(source.id, items); }, [items, onLoaded, source.id]);
  if (items && items.length === 0) return null;
  return <Row {...row} id={source.id} title={source.title} items={items} ranked={source.ranked} />;
});
const NO_ITEMS = [];

// Netflix-style TV home: a billboard that follows the focused poster, above rows that move so
// the focused row sits at the top and the focused card at the left edge. Rows and cards move
// with transforms, which the TV's graphics chip does without laying out the page again.
export default function TvHomeView({ continueWatching = [], onResume, onViewDetails }) {
  const user = useUser();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState({}); // source id -> first title, or null when it has none
  const [range, setRange] = useState(() => {
    if (!isReturning()) place = { row: 0, cards: {} };
    return { from: Math.max(0, place.row - 1), to: place.row + ROWS_AHEAD };
  });
  const billboardRef = useRef(null);
  const rowsRef = useRef(null);
  const settleRef = useRef(null);
  const moved = useRef(false);

  useEffect(() => () => clearTimeout(settleRef.current), []);

  const handleLoaded = useCallback((id, items) => {
    setLoaded(prev => (id in prev && prev[id]?.key === items[0]?.key ? prev : { ...prev, [id]: items[0] || null }));
  }, []);

  const handleFocusCard = useCallback((index, item, row) => {
    const rows = rowsRef.current;
    if (!moved.current || place.row !== index) rows.style.transform = `translateY(${-row.offsetTop}px)`;
    place.row = index;
    // Coming back: appear in place instead of travelling there
    rows.classList.toggle('is-still', !moved.current);
    rows.classList.toggle('is-fast', isRepeating());
    moved.current = true;
    setRange(prev => (index - 1 >= prev.from && index + ROWS_AHEAD <= prev.to ? prev
      : { from: Math.max(0, Math.min(prev.from, index - 1)), to: Math.max(prev.to, index + ROWS_AHEAD) }));
    clearTimeout(settleRef.current);
    settleRef.current = setTimeout(() => billboardRef.current?.show(item), SETTLE_MS);
  }, []);

  // Build the remaining rows one at a time, only while nothing is being pressed
  useEffect(() => {
    if (range.from === 0 && range.to >= SOURCES.length) return undefined;
    return whenQuiet(() => {
      setRange(prev => (prev.to < SOURCES.length ? { ...prev, to: prev.to + 1 } : { ...prev, from: Math.max(0, prev.from - 1) }));
    });
  }, [range]);

  const allFailed = SOURCES.every(s => loaded[s.id] === null);
  if (allFailed && continueWatching.length === 0) {
    return (
      <div className="page">
        <EmptyState as="h1" title="Couldn't load the catalogue" text="Check the TV's connection, then try again.">
          <button type="button" className="btn-primary" onClick={() => { setLoaded({}); setAttempt(n => n + 1); }}>Try again</button>
        </EmptyState>
      </div>
    );
  }

  const near = (index) => index >= range.from && index <= range.to;
  return (
    <div className="tv-home">
      <Billboard first={continueWatching[0]?.item || loaded['pop-movies'] || null} controlRef={billboardRef} />
      <div className="tv-rows">
        <div className="tv-rows-inner is-still" ref={rowsRef}>
          {continueWatching.length > 0 && (
            <Row
              index={0}
              id="continue"
              title={user ? `Continue watching, ${user.name}` : 'Continue watching'}
              items={continueWatching}
              near={near(0)}
              wide
              onFocusCard={handleFocusCard}
              onOpen={onResume}
            />
          )}
          {SOURCES.map((source, i) => (
            <SourceRow
              key={source.id}
              source={source}
              attempt={attempt}
              index={i + 1}
              near={near(i + 1)}
              onLoaded={handleLoaded}
              onFocusCard={handleFocusCard}
              onOpen={onViewDetails}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
