import React, { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react';
import { App as CapApp } from '@capacitor/app';
import Navbar from './components/Navbar';
import MobileBottomNav from './components/MobileBottomNav';
import OfflineBanner from './components/OfflineBanner';
import HomeView from './views/HomeView';
import {
  getContinueWatching,
  updateContinueWatching,
  removeContinueWatching,
  clearContinueWatching,
  restoreContinueWatching,
  getWatchlist,
  toggleWatchlist,
  restoreToWatchlist,
  getSettings,
  saveSettings,
  getSavedTheme,
  saveTheme,
  rememberTitle,
} from './services/storage';
import { handleBackPress, useBackHandler } from './services/backStack';
import { useRoute, navigate, goBack, canGoBack, applyNavigationScroll } from './services/router';
import { titleRoute } from './services/routes';
import { titleFromRoute, resolveStart } from './services/playback';
import { isTv } from './services/tv';
import TvSideNav from './tv/TvSideNav';
import TvHomeView from './tv/TvHomeView';
import { checkForAppUpdate, updateSilently } from './services/otaService';
import { friendlyCheckError } from './services/updateCheck';
import { desktop } from './services/desktop';

// Everything except the home screen is split out of the initial bundle
const PAGES = {
  title: () => import('./views/TitleView'),
  browse: () => import('./views/BrowseView'),
  search: () => import('./views/SearchView'),
  player: () => import('./components/PlayerView'),
  watchlist: () => import('./views/WatchlistView'),
  settings: () => import('./views/SettingsView'),
};
const BrowseView = lazy(PAGES.browse);
const WatchlistView = lazy(PAGES.watchlist);
const TitleView = lazy(PAGES.title);
const PlayerView = lazy(PAGES.player);
const SearchView = lazy(PAGES.search);
const SettingsView = lazy(PAGES.settings);
const UpdateModal = lazy(() => import('./components/UpdateModal'));

// Give the first screen time to load before asking GitHub about updates
const UPDATE_CHECK_DELAY_MS = 3000;
// ...and then have the other pages ready, so opening one never waits for its code
const PRELOAD_DELAY_MS = 2000;
const NOTICE_MS = 3500;
const UNDO_MS = 7000;
// Pages that show the TV navigation rail; title and player pages are full screen
const RAIL_VIEWS = ['home', 'movies', 'tv', 'watchlist', 'search', 'settings'];
// Pages that open with full-bleed artwork behind the top bar
const ART_VIEWS = ['home', 'title'];

function ViewFallback() {
  return (
    <div className="view-fallback" role="status" aria-label="Loading">
      <div className="spinner" />
    </div>
  );
}

export default function App() {
  const tvMode = isTv();
  // The address decides which page is showing: #/title/movie/tt123 is that title's page
  const { route, idx, hash } = useRoute();
  const view = route.name; // home | movies | tv | watchlist | title | player
  const viewRef = useRef(view);
  viewRef.current = view;

  const [theme, setTheme] = useState(getSavedTheme);
  const [settings, setSettings] = useState(getSettings);
  const [continueWatching, setContinueWatching] = useState(getContinueWatching);
  const [watchlist, setWatchlist] = useState(getWatchlist);

  // ---- OTA updates (Android and Windows apps) ---------------------------------------------------
  const [update, setUpdate] = useState(null);
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const [notice, setNotice] = useState(null);

  /** A short message at the bottom of the screen, with an Undo button when `undo` is given. */
  const showNotice = useCallback((text, undo = null) => {
    const next = { text, undo };
    setNotice(next);
    setTimeout(() => setNotice(n => (n === next ? null : n)), undo ? UNDO_MS : NOTICE_MS);
  }, []);

  useEffect(() => {
    let active = true;
    const check = (options) => checkForAppUpdate(options).then(async (info) => {
      if (!active || !info?.hasUpdate || await updateSilently(info) || !active) return;
      setUpdate(prev => (prev?.latestVersion === info.latestVersion ? prev : info));
      // Never pop over a playing video; the navbar / rail button stays available
      if (!info.isDismissed && viewRef.current !== 'player') setIsUpdateOpen(true);
    });
    const timer = setTimeout(() => check({ launch: true }), UPDATE_CHECK_DELAY_MS);
    // TVs and phones keep the app in the background for days: returning to it counts as opening
    // it. A TV may also start the app before its Wi-Fi is up.
    const onReturn = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('online', onReturn);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('online', onReturn);
    };
  }, []);

  const checkForUpdatesNow = useCallback(async () => {
    try {
      const info = await checkForAppUpdate({ force: true });
      if (info?.hasUpdate) {
        setUpdate(info);
        setIsUpdateOpen(true);
      } else {
        showNotice("You're up to date");
      }
    } catch (error) {
      showNotice(friendlyCheckError(error));
    }
  }, [showNotice]);
  const closeUpdate = useCallback(() => setIsUpdateOpen(false), []);

  useEffect(() => {
    const timer = setTimeout(() => {
      Object.values(PAGES).forEach(load => load().catch(() => {}));
    }, PRELOAD_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);

  // ---- Theme & accent -------------------------------------------------------------------
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', tvMode ? 'dark' : theme);
    saveTheme(theme);
    desktop?.setTheme(theme); // title bar
  }, [theme, tvMode]);

  useEffect(() => {
    const color = settings.accentColor;
    const hex = color.replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
      document.documentElement.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    }
    document.documentElement.style.setProperty('--accent-color', color);
  }, [settings.accentColor]);

  const updateSettings = useCallback((updates) => setSettings(saveSettings(updates)), []);

  // ---- Navigation -----------------------------------------------------------------------
  // New pages open at the top; going back returns to where the page was left
  useEffect(() => {
    applyNavigationScroll();
  }, [idx, hash]);

  const go = useCallback((name) => {
    const reached = navigate({ name });
    if (!reached) window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const openTitle = useCallback((item, episode = null) => {
    if (!item?.key) return;
    rememberTitle(item);
    navigate(titleRoute(item, episode));
  }, []);
  const openEpisode = useCallback((ep) => openTitle(ep.show, ep), [openTitle]);

  useBackHandler(isUpdateOpen, closeUpdate);

  // Android hardware back button: overlays first, then one step back inside the app, then home, then exit
  useEffect(() => {
    let remove = null;
    CapApp.addListener('backButton', () => {
      if (handleBackPress()) return;
      if (canGoBack()) window.history.back();
      else if (viewRef.current !== 'home') navigate({ name: 'home' }, { replace: true });
      else CapApp.exitApp();
    })
      .then(handle => { remove = handle.remove; })
      .catch(() => {
        // Not running inside the native app
      });
    return () => { remove?.(); };
  }, []);

  // Ctrl/Cmd+K or "/" opens search
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        if (viewRef.current === 'search') document.getElementById('search-input')?.focus();
        else navigate({ name: 'search' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- Playback -------------------------------------------------------------------------
  // Playing is a page too (#/watch/...). Where it starts (episode, resume position) is worked
  // out here once and written into the address, so a reload or shared link starts the same way.
  const watch = useCallback((item, opts = {}) => {
    if (!item?.key) return;
    rememberTitle(item);
    const start = resolveStart(item, opts);
    navigate({
      name: 'player',
      type: item.type,
      key: item.key,
      ...(start.season != null ? { season: start.season, episode: start.episode } : {}),
    });
  }, []);

  const playEpisode = useCallback((ep) => watch(ep.show, { season: ep.season, episode: ep.episode }), [watch]);

  const resume = useCallback((entry) => watch(entry.item, {
    season: entry.season ?? undefined,
    episode: entry.episode ?? undefined,
  }), [watch]);

  // One player session per history entry; changing episode inside it only rewrites the address
  const playerItem = useMemo(
    () => (view === 'player' ? titleFromRoute(route) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view, route.key, route.type, idx],
  );
  const playerStart = useMemo(
    () => (playerItem ? resolveStart(playerItem, route) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playerItem],
  );
  const onEpisodeChange = useCallback((ep) => {
    navigate({ ...route, season: ep.season, episode: ep.episode }, { replace: true });
  }, [route]);

  const handleProgress = useCallback((data) => setContinueWatching(updateContinueWatching(data)), []);
  const undoContinue = useCallback((entries) => () => setContinueWatching(restoreContinueWatching(entries)), []);
  const handleRemoveContinue = useCallback((key) => {
    const entry = getContinueWatching().find(e => e.key === key);
    setContinueWatching(removeContinueWatching(key));
    if (entry) showNotice(`Removed ${entry.item.title}`, undoContinue([entry]));
  }, [showNotice, undoContinue]);
  const handleClearHistory = useCallback(() => {
    const entries = getContinueWatching();
    setContinueWatching(clearContinueWatching());
    showNotice('Continue watching cleared', undoContinue(entries));
  }, [showNotice, undoContinue]);
  const handleToggleWatchlist = useCallback((title) => setWatchlist(toggleWatchlist(title)), []);
  const handleRemoveSaved = useCallback((title) => {
    setWatchlist(toggleWatchlist(title));
    showNotice(`Removed ${title.title}`, () => setWatchlist(restoreToWatchlist(title)));
  }, [showNotice]);
  const isBookmarked = (key) => watchlist.some(t => t.key === key);
  const back = useCallback(() => goBack(), []);

  return (
    <div className={`app-container view-${view}`}>
      {!tvMode && view !== 'player' && (
        <Navbar
          currentView={view}
          onGo={go}
          overArt={ART_VIEWS.includes(view)}
          onBack={view === 'title' ? back : null}
          update={update}
          onOpenUpdate={() => setIsUpdateOpen(true)}
        />
      )}

      {tvMode && RAIL_VIEWS.includes(view) && (
        <TvSideNav currentView={view} onGo={go} update={update} onOpenUpdate={() => setIsUpdateOpen(true)} />
      )}

      <main className="main-content" key={tvMode ? undefined : `page-${view}`}>
        {view === 'home' && tvMode && (
          <TvHomeView continueWatching={continueWatching} onResume={resume} onViewDetails={openTitle} />
        )}

        {view === 'home' && !tvMode && (
          <HomeView
            continueWatching={continueWatching}
            onResume={resume}
            onRemoveContinueWatching={handleRemoveContinue}
            onWatch={watch}
            onPlayEpisode={playEpisode}
            onOpenEpisode={openEpisode}
            onViewDetails={openTitle}
          />
        )}

        <Suspense fallback={<ViewFallback />}>
          {(view === 'movies' || view === 'tv') && (
            <BrowseView
              key={view}
              type={view === 'tv' ? 'tv' : 'movie'}
              tab={route.tab}
              genre={route.genre || null}
              onChange={(next) => navigate({ name: view, ...next }, { replace: true })}
              onWatch={watch}
              onViewDetails={openTitle}
            />
          )}

          {view === 'watchlist' && (
            <WatchlistView watchlist={watchlist} onWatch={watch} onViewDetails={openTitle} onRemove={handleRemoveSaved} />
          )}

          {view === 'search' && (
            <SearchView key={idx} initialQuery={route.q} onWatch={watch} onViewDetails={openTitle} />
          )}

          {view === 'settings' && (
            <SettingsView
              theme={theme}
              onTheme={setTheme}
              settings={settings}
              onSettings={updateSettings}
              historyCount={continueWatching.length}
              onClearHistory={handleClearHistory}
              update={update}
              onCheckUpdates={() => (update?.hasUpdate ? setIsUpdateOpen(true) : checkForUpdatesNow())}
            />
          )}

          {(view === 'title' || (view === 'player' && !playerItem)) && (
            <TitleView
              key={`${route.key}-${idx}`}
              route={route}
              progress={continueWatching.find(e => e.key === route.key) || null}
              isBookmarked={isBookmarked(route.key)}
              onWatch={watch}
              onToggleWatchlist={handleToggleWatchlist}
              onViewDetails={openTitle}
              onBack={back}
            />
          )}

          {view === 'player' && playerItem && (
            <PlayerView
              key={`${route.key}-${idx}`}
              item={playerItem}
              start={playerStart}
              accentColor={settings.accentColor}
              autoNext={settings.autoNext}
              onToggleAutoNext={(autoNext) => updateSettings({ autoNext })}
              onBack={back}
              onProgress={handleProgress}
              onToggleWatchlist={handleToggleWatchlist}
              isBookmarked={isBookmarked(route.key)}
              onViewDetails={openTitle}
              onEpisodeChange={onEpisodeChange}
            />
          )}
        </Suspense>
      </main>

      {!tvMode && view !== 'player' && <MobileBottomNav currentView={view} onGo={go} />}

      <Suspense fallback={null}>
        {isUpdateOpen && update && <UpdateModal update={update} onClose={closeUpdate} />}
      </Suspense>

      <div className="status-stack">
        <OfflineBanner />
        {notice && (
          <div className="app-notice" role="status">
            <span>{notice.text}</span>
            {notice.undo && (
              <button type="button" onClick={() => { notice.undo(); setNotice(null); }}>Undo</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
