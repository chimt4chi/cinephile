import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { ArrowLeft, SkipBack, SkipForward, Bookmark, Info, Star, ListVideo, Play, Repeat } from 'lucide-react';
import { buildEmbedUrl, getDetails } from '../services/api';
import { isTv } from '../services/tv';
import { isNativeApp, setKeepAwake, setRemoteMode, engagePlayer, onRemoteKey } from '../services/native';
import { useBackHandler } from '../services/backStack';
import EpisodePicker from './EpisodePicker';

// If the player never reports in, still give it remote focus after this long
const ENGAGE_FALLBACK_MS = 5000;

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

/** Neighbouring episode in the list (direction +1 / -1); falls back to episode arithmetic. */
function neighbour(episodes, current, direction) {
  if (!current) return null;
  if (!episodes.length) {
    const next = current.episode + direction;
    return next >= 1 ? { season: current.season, episode: next } : null;
  }
  // Specials only chain to other specials
  const pool = episodes.filter(e => (current.season === 0 ? e.season === 0 : e.season > 0));
  const idx = pool.findIndex(e => e.season === current.season && e.episode === current.episode);
  if (idx === -1) return null;
  return pool[idx + direction] || null;
}

export default function PlayerView({
  item,
  start,
  accentColor,
  autoNext,
  onToggleAutoNext,
  onBack,
  onProgress,
  onToggleWatchlist,
  isBookmarked,
  onViewDetails,
}) {
  const tvMode = isTv();
  const isShow = item.type === 'tv';
  const [details, setDetails] = useState(item);
  const [current, setCurrent] = useState(() => (isShow ? { season: start.season || 1, episode: start.episode || 1 } : null));
  // Resume position applies to the first load only; switching episodes starts at 0
  const [resumeAt, setResumeAt] = useState(start.resumeAt || 0);
  // TV: side panel with episodes and actions, opened from the remote (Up / Down / Menu)
  const [panelOpen, setPanelOpen] = useState(false);
  const iframeRef = useRef(null);
  const engagedRef = useRef(false);

  useEffect(() => {
    let active = true;
    setDetails(item);
    getDetails(item).then(full => { if (active) setDetails(full); }).catch(() => {});
    return () => { active = false; };
  }, [item]);

  useEffect(() => {
    setKeepAwake(true);
    return () => { setKeepAwake(false); };
  }, []);

  const episodes = useMemo(() => details.episodes || [], [details.episodes]);
  const currentEp = isShow ? episodes.find(e => e.season === current.season && e.episode === current.episode) : null;
  const prevEp = isShow ? neighbour(episodes, current, -1) : null;
  const nextEp = isShow ? neighbour(episodes, current, 1) : null;

  const src = useMemo(() => buildEmbedUrl({
    type: item.type,
    imdbId: item.imdbId,
    tmdbId: item.tmdbId,
    season: current?.season,
    episode: current?.episode,
    resumeAt,
    color: accentColor,
  }), [item.type, item.imdbId, item.tmdbId, current, resumeAt, accentColor]);

  const goToEpisode = useCallback((ep) => {
    if (!ep) return;
    setResumeAt(0);
    setCurrent({ season: ep.season, episode: ep.episode });
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Latest values for long-lived listeners, without re-subscribing every render
  const latest = useRef({});
  latest.current = { details, current, autoNext, nextEp, prevEp, onProgress, goToEpisode, panelOpen };

  // Record "started watching" immediately so the title shows in Continue Watching
  useEffect(() => {
    latest.current.onProgress({
      item: latest.current.details,
      season: current?.season ?? null,
      episode: current?.episode ?? null,
      currentTime: resumeAt,
      duration: 0,
    });
  }, [item.key, current, resumeAt]);

  // A new source needs to be focused by the remote again
  useEffect(() => {
    engagedRef.current = false;
  }, [src]);

  const engage = useCallback(() => {
    if (!tvMode || engagedRef.current || latest.current.panelOpen) return;
    engagedRef.current = true;
    engagePlayer();
  }, [tvMode]);

  // Player events arrive via postMessage. Only trust messages from our own iframe.
  useEffect(() => {
    const onMessage = (event) => {
      if (!iframeRef.current || event.source !== iframeRef.current.contentWindow) return;
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.type !== 'PLAYER_EVENT' || typeof msg.data !== 'object') return;
      const { player_status: status, player_progress: progress, player_duration: duration } = msg.data;
      const { details: d, current: c, autoNext: auto, nextEp: next, onProgress: save, goToEpisode: go } = latest.current;
      const dur = toNumber(duration);
      const time = status === 'completed' ? dur : toNumber(progress);

      // The player is up: hand it the remote
      engage();
      if (['playing', 'paused', 'seeked', 'completed'].includes(status)) {
        save({ item: d, season: c?.season ?? null, episode: c?.episode ?? null, currentTime: time, duration: dur });
      }
      if (status === 'completed' && auto && next) go(next);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [engage]);

  // ---- TV remote ------------------------------------------------------------------------
  // While the panel is closed the remote belongs to the player; Back leaves the player.
  useEffect(() => {
    if (!tvMode || panelOpen || !src) return undefined;
    const frame = iframeRef.current;
    frame?.focus({ preventScroll: true });
    engagedRef.current = false;
    setRemoteMode(true, frame);
    return () => { setRemoteMode(false); };
  }, [tvMode, panelOpen, src]);

  useEffect(() => {
    if (!tvMode) return undefined;
    return onRemoteKey((key) => {
      const { prevEp: prev, nextEp: next, goToEpisode: go } = latest.current;
      if (key === 'menu') setPanelOpen(true);
      else if (key === 'next') go(next);
      else if (key === 'previous') go(prev);
    });
  }, [tvMode]);

  // Browser preview of TV mode (?tv=1): no native remote, so Up/Down open the panel here
  useEffect(() => {
    if (!tvMode || isNativeApp || panelOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        setPanelOpen(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tvMode, panelOpen]);

  useBackHandler(tvMode && panelOpen, () => setPanelOpen(false));

  const onFrameLoad = () => {
    if (!tvMode) return;
    setTimeout(engage, ENGAGE_FALLBACK_MS);
  };

  const heading = isShow
    ? `S${current.season} · E${current.episode}${currentEp?.title ? ` · ${currentEp.title}` : ''}`
    : [details.year, details.runtime].filter(Boolean).join(' · ');

  const bookmarkIcon = (
    <Bookmark size={15} fill={isBookmarked ? 'currentColor' : 'none'} color={isBookmarked ? 'var(--accent-color)' : 'currentColor'} />
  );

  return (
    <div className="player-page">
      <div className="player-frame-wrap">
        {src ? (
          <iframe
            ref={iframeRef}
            key={src}
            src={src}
            title={`${item.title} player`}
            className="player-frame"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={onFrameLoad}
          />
        ) : (
          <div className="player-error">This title has no playable ID.</div>
        )}
      </div>

      {tvMode ? (
        panelOpen && (
          <aside className="tv-player-panel" aria-label="Player menu">
            <div className="tv-player-panel-head">
              <h1 className="player-title">{details.title}</h1>
              <span className="player-subtitle">{heading}</span>
            </div>
            <div className="tv-player-actions">
              <button type="button" className="btn-primary" data-tv-autofocus onClick={() => setPanelOpen(false)}>
                <Play size={16} fill="currentColor" />
                <span>Back to video</span>
              </button>
              {isShow && (
                <>
                  <button type="button" className="btn-secondary" disabled={!nextEp} onClick={() => goToEpisode(nextEp)}>
                    <SkipForward size={15} />
                    <span>Next episode</span>
                  </button>
                  <button type="button" className="btn-secondary" disabled={!prevEp} onClick={() => goToEpisode(prevEp)}>
                    <SkipBack size={15} />
                    <span>Previous episode</span>
                  </button>
                  <button type="button" className="btn-secondary" aria-pressed={autoNext} onClick={() => onToggleAutoNext(!autoNext)}>
                    <Repeat size={15} />
                    <span>Auto-next: {autoNext ? 'On' : 'Off'}</span>
                  </button>
                </>
              )}
              <button type="button" className="btn-secondary" onClick={() => onToggleWatchlist(details)} aria-pressed={isBookmarked}>
                {bookmarkIcon}
                <span>{isBookmarked ? 'In My List' : 'Add to My List'}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={() => onViewDetails(details)}>
                <Info size={15} />
                <span>Details</span>
              </button>
              <button type="button" className="btn-secondary" onClick={onBack}>
                <ArrowLeft size={15} />
                <span>Exit player</span>
              </button>
            </div>
            {isShow && (
              <div className="tv-player-episodes">
                <h2 className="player-episodes-heading"><ListVideo size={16} /><span>Episodes</span></h2>
                <EpisodePicker episodes={episodes} active={current} onSelect={goToEpisode} />
              </div>
            )}
            <p className="tv-player-hint">On the video: OK play / pause · ◀ ▶ seek 10s · ▲ ▼ this menu · Back exit</p>
          </aside>
        )
      ) : (
        <div className="player-layout">
          <div className="player-main">
            <div className="player-title-bar">
              <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
                <ArrowLeft size={18} />
              </button>
              <div className="player-title-text">
                <h1 className="player-title">{details.title}</h1>
                <span className="player-subtitle">{heading}</span>
              </div>
            </div>

            <div className="player-controls">
              {isShow && (
                <>
                  <button type="button" className="btn-secondary" disabled={!prevEp} onClick={() => goToEpisode(prevEp)} aria-label="Previous episode">
                    <SkipBack size={15} />
                    <span>Previous</span>
                  </button>
                  <button type="button" className="btn-secondary" disabled={!nextEp} onClick={() => goToEpisode(nextEp)} aria-label="Next episode">
                    <span>Next</span>
                    <SkipForward size={15} />
                  </button>
                  <label className="toggle-row" title="Play the next episode when this one ends">
                    <input type="checkbox" checked={autoNext} onChange={e => onToggleAutoNext(e.target.checked)} />
                    <span className="toggle-track" aria-hidden="true" />
                    <span>Auto-next</span>
                  </label>
                </>
              )}
              <button type="button" className="btn-secondary" onClick={() => onToggleWatchlist(details)} aria-pressed={isBookmarked} aria-label="Watchlist">
                {bookmarkIcon}
                <span>{isBookmarked ? 'In Watchlist' : 'Watchlist'}</span>
              </button>
              <button type="button" className="btn-secondary" onClick={() => onViewDetails(details)} aria-label="Details">
                <Info size={15} />
                <span>Details</span>
              </button>
            </div>

            {(currentEp?.overview || details.description) && (
              <div className="player-info-card">
                {details.rating && (
                  <span className="badge badge-score">
                    <Star size={12} fill="currentColor" />
                    {details.rating}
                  </span>
                )}
                <p>{currentEp?.overview || details.description}</p>
              </div>
            )}
          </div>

          {isShow && (
            <aside className="player-episodes" aria-label="Episodes">
              <h2 className="player-episodes-heading">
                <ListVideo size={16} />
                <span>Episodes</span>
              </h2>
              <EpisodePicker episodes={episodes} active={current} onSelect={goToEpisode} />
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
