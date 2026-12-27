import React, { useEffect, useMemo, useState } from 'react';
import { Play, Star, Plus, Check } from 'lucide-react';
import { CATALOGS, getCatalog, getDetails, peekDetails } from '../services/api';
import { titleFromRoute, RESUME_LIMIT_PERCENT } from '../services/playback';
import { episodeCode, formatRemaining } from '../services/format';
import { isTv } from '../services/tv';
import { isReturning } from '../services/router';
import EpisodePicker from '../components/EpisodePicker';
import TitleRowSection from '../components/TitleRowSection';
import TitleLogo from '../components/TitleLogo';
import Artwork from '../components/Artwork';
import EmptyState from '../components/EmptyState';

const sameEpisode = (a, b) => Boolean(a && b) && a.season === b.season && a.episode === b.episode;

/** A title's own page (#/title/<type>/<key>). */
export default function TitleView({ route, progress = null, isBookmarked = false, onWatch, onToggleWatchlist, onViewDetails, onBack }) {
  const known = useMemo(() => titleFromRoute(route), [route]);
  // Usually fetched already, while the card was being pressed: then the page is complete at once
  const ready = useMemo(() => (known ? peekDetails(known) : null), [known]);
  const [fetched, setFetched] = useState(null); // { known, full }
  const full = fetched?.known === known ? fetched.full : ready;
  const details = full || known;
  const loading = Boolean(known) && !full;

  useEffect(() => {
    if (!known) return undefined;
    let active = true;
    getDetails(known)
      .then(result => { if (active && !ready) setFetched({ known, full: result }); })
      .catch(() => { if (active && !ready) setFetched({ known, full: known }); });
    return () => { active = false; };
  }, [known, ready]);

  // The rows under the header wait one frame, so the page itself appears without delay
  const [showRows, setShowRows] = useState(isReturning);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setTimeout(() => setShowRows(true)));
    return () => cancelAnimationFrame(frame);
  }, []);

  // The browser tab / task switcher shows which title this is
  useEffect(() => {
    if (!details?.title) return undefined;
    const previous = document.title;
    document.title = `${details.title} - Cinephile`;
    return () => { document.title = previous; };
  }, [details?.title]);

  const episodes = useMemo(() => details?.episodes || [], [details?.episodes]);
  const explicit = route.season != null ? { season: route.season, episode: route.episode } : null;

  // Arriving from a New Episodes card: bring that episode into view
  const [scrolledTo, setScrolledTo] = useState(null);
  useEffect(() => {
    if (!explicit || loading || scrolledTo === route.key) return;
    const row = document.querySelector('.title-page .episode-row.active');
    if (row) {
      row.scrollIntoView({ block: 'center' });
      setScrolledTo(route.key);
    }
  }, [explicit, loading, showRows, route.key, scrolledTo, episodes]);

  if (!known) {
    return (
      <div className="page">
        <EmptyState as="h1" title="This title isn't available" text="The link may be out of date. Try searching for it instead.">
          <button type="button" className="btn-primary" onClick={onBack}>Go back</button>
        </EmptyState>
      </div>
    );
  }

  const isShow = known.type === 'tv';
  const firstEpisode = episodes.find(e => e.season > 0) || episodes[0] || { season: 1, episode: 1 };
  const seasonCount = new Set(episodes.filter(e => e.season > 0).map(e => e.season)).size;
  const savedEpisode = progress ? { season: progress.season, episode: progress.episode } : null;
  const resumable = Boolean(progress) && (progress.progressPercent || 0) < RESUME_LIMIT_PERCENT;
  const canResume = resumable && (!isShow || !explicit || sameEpisode(explicit, savedEpisode));
  const target = explicit || (isShow ? { season: firstEpisode.season, episode: firstEpisode.episode } : null);

  const play = () => onWatch(details, target || {});
  const resume = () => onWatch(details, isShow ? savedEpisode : {});

  const playLabel = isShow && target ? episodeCode(target) : '';
  const meta = [
    isShow ? 'Series' : 'Movie',
    details.year,
    isShow && seasonCount > 0 ? `${seasonCount} ${seasonCount === 1 ? 'season' : 'seasons'}` : null,
    details.runtime,
    ...(details.genres || []).slice(0, 3),
  ].filter(Boolean);
  const mainGenre = details.genres?.[0];

  return (
    <article className="title-page">
      <header className="title-hero on-screen">
        <div className="screen-art">
          <Artwork key={details.backdrop || details.poster} sources={[details.backdrop, details.poster]} eager />
        </div>
        <div className="title-content">
          {details.title
            ? <TitleLogo key={details.logo || 'name'} item={details} />
            : <div className="skeleton skeleton-title" aria-hidden="true" />}
          <p className="meta-line">
            {details.rating && <span className="score"><Star size={14} fill="currentColor" aria-hidden="true" />{details.rating}</span>}
            {meta.map(m => <span key={m}>{m}</span>)}
          </p>

          <div className="action-row">
            <button type="button" className="btn-primary" data-tv-autofocus onClick={canResume ? resume : play}>
              <Play size={18} fill="currentColor" />
              <span>{canResume ? 'Resume' : 'Play'} {canResume && isShow ? episodeCode(progress) : playLabel}</span>
            </button>
            <button type="button" className="btn-secondary" onClick={() => onToggleWatchlist(details)}>
              {isBookmarked ? <Check size={18} /> : <Plus size={18} />}
              <span>{isBookmarked ? 'On watchlist' : 'Add to watchlist'}</span>
            </button>
          </div>
          {canResume && progress.progressPercent > 0 && (
            <div className="resume-line">
              <span className="progress-track"><span style={{ width: `${progress.progressPercent}%` }} /></span>
              <span>{formatRemaining(progress)}</span>
            </div>
          )}

          {loading && !details.description
            ? <div className="skeleton skeleton-text" aria-hidden="true" />
            : <p className="title-overview">{details.description || 'No synopsis for this title.'}</p>}
          <dl className={`credits ${loading ? 'is-loading' : ''}`}>
            {details.cast?.length > 0 && <div><dt>Starring</dt><dd>{details.cast.slice(0, 5).join(', ')}</dd></div>}
            {details.director?.length > 0 && <div><dt>Directed by</dt><dd>{details.director.slice(0, 2).join(', ')}</dd></div>}
          </dl>
        </div>
      </header>

      {isShow && !loading && showRows && (
        <section className="section-wrapper title-episodes">
          <h2 className="section-title">Episodes</h2>
          <EpisodePicker
            episodes={episodes}
            active={explicit || savedEpisode}
            activeProgress={resumable && (!explicit || sameEpisode(explicit, savedEpisode)) ? progress.progressPercent || 0 : 0}
            onSelect={(ep) => onWatch(details, { season: ep.season, episode: ep.episode })}
          />
        </section>
      )}

      {mainGenre && !loading && showRows && (
        <TitleRowSection
          key={mainGenre}
          id={`more-${known.key}`}
          title={`More ${mainGenre.toLowerCase()} ${isShow ? 'series' : 'movies'}`}
          to={isTv() ? null : { name: isShow ? 'tv' : 'movies', genre: mainGenre }}
          load={() => getCatalog(known.type, CATALOGS.popular, { genre: mainGenre }).then(r => r.items.filter(i => i.key !== known.key))}
          onWatch={onWatch}
          onViewDetails={onViewDetails}
        />
      )}
    </article>
  );
}
