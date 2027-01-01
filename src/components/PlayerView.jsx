import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { ArrowLeft, Captions, Check, Info, Play, Plus, Repeat, SkipBack, SkipForward, SlidersHorizontal } from 'lucide-react';
import { buildEmbedUrl, getDetails } from '../services/api';
import PlayerBrandCover from './PlayerBrandCover';
import { reportWatching } from '../services/activity';
import { useStreamStop } from '../services/streamStop';
import { isTv } from '../services/tv';
import { isNativeApp, setKeepAwake, setPlayerControls, setRemoteMode, engagePlayer, onRemoteKey } from '../services/native';
import { isDesktopApp } from '../services/desktop';
import { playerControlsState, playerLayout, sendPlayerKey } from '../services/playerControls';
import { useBackHandler } from '../services/backStack';
import { episodeCode } from '../services/format';
import { titleRoute } from '../services/routes';
import EpisodePicker from './EpisodePicker';
import RouteLink from './RouteLink';
import Toggle from './Toggle';

// If the player never reports in, still give it remote focus after this long
const ENGAGE_FALLBACK_MS = 5000;
// Back must never get stuck on a player that stopped answering
const CONTROLS_REPLY_MS = 500;
const PREVIEW_KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back' };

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
  // TV: side panel with episodes and actions, opened from the remote (Up / Menu)
  const [panelOpen, setPanelOpen] = useState(false);
  // TV: the player's own buttons (Down). Ready once player-frame.js answers from inside it.
  const [controlsReady, setControlsReady] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const controlsFrame = useRef(null);
  const controlsReply = useRef(0);
  const iframeRef = useRef(null);
  const engagedRef = useRef(false);
  const stop = useStreamStop();
  const reached = useRef(0);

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

  const src = useMemo(() => (stop ? null : buildEmbedUrl({
    type: item.type,
    imdbId: item.imdbId,
    tmdbId: item.tmdbId,
    season: current?.season,
    episode: current?.episode,
    resumeAt,
    color: accentColor,
  })), [stop, item.type, item.imdbId, item.tmdbId, current, resumeAt, accentColor]);

  // Once videos are allowed again, go on from where this one was stopped
  useEffect(() => {
    if (!stop) return;
    if (reached.current) setResumeAt(reached.current);
    reportWatching({ key: item.key, type: item.type, title: latest.current.details.title, season: latest.current.current?.season, episode: latest.current.current?.episode, playing: false });
  }, [stop, item.key, item.type]);

  const goToEpisode = useCallback((ep) => {
    if (!ep) return;
    setResumeAt(0);
    reached.current = 0;
    setCurrent({ season: ep.season, episode: ep.episode });
    latest.current.onEpisodeChange?.({ season: ep.season, episode: ep.episode });
    setPanelOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Latest values for long-lived listeners, without re-subscribing every render
  const latest = useRef({});
  latest.current = { details, current, autoNext, nextEp, prevEp, onProgress, goToEpisode, panelOpen, controlsReady, controlsOpen, onEpisodeChange };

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

  // Who is watching what, for the owner's dashboard (see services/activity.js)
  useEffect(() => {
    if (details.title) reportWatching({ key: item.key, type: item.type, title: details.title, poster: details.poster, season: current?.season, episode: current?.episode });
  }, [item.key, item.type, details.title, details.poster, current]);
  useEffect(() => () => reportWatching(null), []);

  // A new source needs to be focused by the remote again
  useEffect(() => {
    engagedRef.current = false;
    controlsFrame.current = null;
    setControlsReady(false);
    setControlsOpen(false);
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
        reached.current = time;
        reportWatching({
          key: item.key, type: item.type, title: d.title, poster: d.poster, season: c?.season, episode: c?.episode, position: time, duration: dur,
          playing: status === 'seeked' ? undefined : status === 'playing',
        });
        save({ item: d, season: c?.season ?? null, episode: c?.episode ?? null, currentTime: time, duration: dur });
      }
      if (status === 'completed' && auto && next) go(next);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [engage, item.key, item.type]);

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

  // player-frame.js reports from inside the player: tell it the kind of screen it is on. On a TV
  // keys for the player's own buttons are then forwarded into its frame, which reports back.
  useEffect(() => {
    const onMessage = (event) => {
      const state = playerControlsState(event, iframeRef.current?.contentWindow);
      if (!state) return;
      if (state === 'ready') {
        const layout = playerLayout(tvMode);
        if (layout) sendPlayerKey(event.source, layout);
      }
      if (!tvMode) return;
      clearTimeout(controlsReply.current);
      if (state === 'ready') {
        controlsFrame.current = event.source;
        setControlsReady(true);
      }
      setControlsOpen(state === 'open' && !latest.current.panelOpen);
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearTimeout(controlsReply.current);
    };
  }, [tvMode]);

  const sendControl = useCallback((key) => {
    clearTimeout(controlsReply.current);
    controlsReply.current = setTimeout(() => setControlsOpen(false), CONTROLS_REPLY_MS);
    sendPlayerKey(controlsFrame.current, key);
  }, []);

  useEffect(() => {
    if (!controlsOpen) return undefined;
    setPlayerControls(true);
    return () => { setPlayerControls(false); };
  }, [controlsOpen]);

  /** Opens one of the player's menus from the app's panel. */
  const openPlayerMenu = (name) => {
    latest.current.panelOpen = false;
    setPanelOpen(false);
    sendControl(name);
  };

  const handleRemote = useCallback((key) => {
    const { prevEp: prev, nextEp: next, goToEpisode: go, controlsReady: ready, controlsOpen: open } = latest.current;
    if (key === 'next') go(next);
    else if (key === 'previous') go(prev);
    else if (key === 'menu') {
      if (open) sendControl('back');
      setPanelOpen(true);
    } else if (open) sendControl(key);
    else if (key === 'down' && ready) sendControl('open');
    else if (key === 'up' || key === 'down') setPanelOpen(true);
  }, [sendControl]);

  useEffect(() => (tvMode ? onRemoteKey(handleRemote) : undefined), [tvMode, handleRemote]);

  // Browser preview of TV mode (?tv=1): no native remote, so its keys are read here
  useEffect(() => {
    if (!tvMode || isNativeApp || panelOpen) return undefined;
    const onKey = (e) => {
      const key = PREVIEW_KEYS[e.key];
      if (!key || (!latest.current.controlsOpen && key !== 'up' && key !== 'down')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      handleRemote(key);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tvMode, panelOpen, handleRemote]);

  useBackHandler(controlsOpen, () => sendControl('back'));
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
          <div className="player-frame player-error" role="alert">{stop || "This title can't be played right now."}</div>
        )}
        {src && !isNativeApp && !isDesktopApp && <PlayerBrandCover />}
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
              {controlsReady && (
                <>
                  <button type="button" className="tv-action" onClick={() => openPlayerMenu('subtitles')}>
                    <Captions size={18} />
                    <span>Subtitles</span>
                  </button>
                  <button type="button" className="tv-action" onClick={() => openPlayerMenu('quality')}>
                    <SlidersHorizontal size={18} />
                    <span>Video quality</span>
                  </button>
                </>
              )}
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
            <p className="tv-player-hint">While watching: OK plays or pauses, left and right skip 10 seconds, {controlsReady ? "down goes to the player's buttons, up opens this menu" : 'up or down opens this menu'}, Back exits.</p>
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
