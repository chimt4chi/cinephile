import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { ArrowLeft, Check, Info, Play, Plus, Repeat, SkipBack, SkipForward } from 'lucide-react';
import { buildEmbedUrl, getDetails } from '../services/api';
import { isTv } from '../services/tv';
import { isNativeApp, setKeepAwake, setRemoteMode, engagePlayer, onRemoteKey } from '../services/native';
import { useBackHandler } from '../services/backStack';
import { episodeCode } from '../services/format';
import { titleRoute } from '../services/routes';
import EpisodePicker from './EpisodePicker';
import RouteLink from './RouteLink';
import Toggle from './Toggle';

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
  onEpisodeChange,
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
    latest.current.onEpisodeChange?.({ season: ep.season, episode: ep.episode });
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Latest values for long-lived listeners, without re-subscribing every render
  const latest = useRef({});
  latest.current = { details, current, autoNext, nextEp, prevEp, onProgress, goToEpisode, panelOpen, onEpisodeChange };

  // Record "started watching" immediately so the title shows in Continue Watching.
  // A player opened from a bare address only knows the title's name once details arrive.
  useEffect(() => {
    if (!latest.current.details.title) return;
    latest.current.onProgress({
      item: latest.current.details,
      season: current?.season ?? null,
      episode: current?.episode ?? null,
      currentTime: resumeAt,
      duration: 0,
    });
  }, [item.key, current, resumeAt, details.title]);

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
    ? [episodeCode(current), currentEp?.title].filter(Boolean).join('  ')
    : [details.year, details.runtime].filter(Boolean).join('  ');
  const synopsis = currentEp?.overview || details.description;
  const watchlistIcon = isBookmarked ? <Check size={18} /> : <Plus size={18} />;
  const watchlistLabel = isBookmarked ? 'On watchlist' : 'Add to watchlist';

  return (
    <div className={`player-page ${isShow ? 'has-episodes' : ''}`}>
      {!tvMode && (
        <header className="player-bar">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
          <p className="player-bar-title">{details.title}</p>
        </header>
      )}

      <div className="player-frame-wrap">
        {src ? (
          <iframe
            ref={iframeRef}
            key={src}
            src={src}
            title={`${details.title || 'Video'} player`}
            className="player-frame"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={onFrameLoad}
          />
        ) : (
          <div className="player-frame player-error">This title can't be played right now.</div>
        )}
      </div>

      {tvMode ? (
        panelOpen && (
          <aside className="tv-player-panel" aria-label="Player menu">
            <div>
              <h1 className="player-title">{details.title}</h1>
              <p className="player-subtitle">{heading}</p>
            </div>
            <div className="tv-player-actions">
              <button type="button" className="tv-action" data-tv-autofocus onClick={() => setPanelOpen(false)}>
                <Play size={18} fill="currentColor" />
                <span>Back to video</span>
              </button>
              {isShow && (
                <>
                  <button type="button" className="tv-action" disabled={!nextEp} onClick={() => goToEpisode(nextEp)}>
                    <SkipForward size={18} />
                    <span>Next episode</span>
                  </button>
                  <button type="button" className="tv-action" disabled={!prevEp} onClick={() => goToEpisode(prevEp)}>
                    <SkipBack size={18} />
                    <span>Previous episode</span>
                  </button>
                  <button type="button" className="tv-action" role="switch" aria-checked={autoNext} onClick={() => onToggleAutoNext(!autoNext)}>
                    <Repeat size={18} />
                    <span>Autoplay next: {autoNext ? 'on' : 'off'}</span>
                  </button>
                </>
              )}
              <button type="button" className="tv-action" onClick={() => onToggleWatchlist(details)}>
                {watchlistIcon}
                <span>{watchlistLabel}</span>
              </button>
              <button type="button" className="tv-action" onClick={() => onViewDetails(details)}>
                <Info size={18} />
                <span>Details</span>
              </button>
              <button type="button" className="tv-action" onClick={onBack}>
                <ArrowLeft size={18} />
                <span>Exit player</span>
              </button>
            </div>
            {isShow && (
              <div>
                <h2 className="section-title">Episodes</h2>
                <EpisodePicker compact episodes={episodes} active={current} onSelect={goToEpisode} />
              </div>
            )}
            <p className="tv-player-hint">While watching: OK plays or pauses, left and right skip 10 seconds, up or down opens this menu, Back exits.</p>
          </aside>
        )
      ) : (
        <>
          <div className="player-info">
            <h1 className="player-title">{details.title}</h1>
            <p className="player-subtitle">{heading}</p>

            {isShow && (
              <div className="player-episode-nav">
                <button type="button" className="btn-secondary" disabled={!prevEp} onClick={() => goToEpisode(prevEp)}>
                  <SkipBack size={16} />
                  <span>Previous</span>
                </button>
                <button type="button" className="btn-secondary" disabled={!nextEp} onClick={() => goToEpisode(nextEp)}>
                  <span>Next</span>
                  <SkipForward size={16} />
                </button>
                <Toggle checked={autoNext} onChange={onToggleAutoNext} label="Autoplay next" />
              </div>
            )}

            {synopsis && <p className="player-synopsis">{synopsis}</p>}

            <div className="player-links">
              <button type="button" className="text-btn" onClick={() => onToggleWatchlist(details)}>
                {watchlistIcon}
                <span>{watchlistLabel}</span>
              </button>
              <RouteLink to={titleRoute(item)} onNavigate={() => onViewDetails(details)} className="text-btn">
                <Info size={18} />
                <span>Details</span>
              </RouteLink>
            </div>
          </div>

          {isShow && (
            <aside className="player-episodes" aria-label="Episodes">
              <h2 className="section-title">Episodes</h2>
              <EpisodePicker compact episodes={episodes} active={current} onSelect={goToEpisode} />
            </aside>
          )}
        </>
      )}
    </div>
  );
}
