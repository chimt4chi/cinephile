import React, { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { App as CapApp } from '@capacitor/app';
import Navbar from './components/Navbar';
import MobileBottomNav from './components/MobileBottomNav';
import OfflineBanner from './components/OfflineBanner';
import HomeView from './views/HomeView';
import {
  getContinueWatching,
  updateContinueWatching,
  removeContinueWatching,
  getWatchlist,
  toggleWatchlist,
  getSettings,
  saveSettings,
  getSavedTheme,
  saveTheme,
} from './services/storage';
import { handleBackPress, useBackHandler } from './services/backStack';
import { isTv } from './services/tv';
import TvSideNav from './tv/TvSideNav';
import TvHomeView from './tv/TvHomeView';
import { checkForAppUpdate, CURRENT_APP_VERSION } from './services/otaService';
import { LATEST_APK_URL } from './services/updateCheck';
import { isNativeApp } from './services/native';

// Everything except the home screen is split out of the initial bundle
const BrowseView = lazy(() => import('./views/BrowseView'));
const WatchlistView = lazy(() => import('./views/WatchlistView'));
const PlayerView = lazy(() => import('./components/PlayerView'));
const DetailModal = lazy(() => import('./components/DetailModal'));
const SearchModal = lazy(() => import('./components/SearchModal'));
const UpdateModal = lazy(() => import('./components/UpdateModal'));

// Give the first screen time to load before asking GitHub about updates
const UPDATE_CHECK_DELAY_MS = 3000;
const NOTICE_MS = 3500;

// Above this a saved position counts as finished, so playback restarts from the beginning
const RESUME_LIMIT_PERCENT = 95;

function ViewFallback() {
  return (
    <div className="view-fallback" role="status" aria-label="Loading">
      <div className="player-spinner" />
    </div>
  );
}

export default function App() {
  const tvMode = isTv();
  const [currentView, setCurrentView] = useState('home');
  const [browseTabs, setBrowseTabs] = useState({ movies: 'popular', tv: 'popular' });
  const [playing, setPlaying] = useState(null); // { item, start: { season, episode, resumeAt }, token }
  const [detailTitle, setDetailTitle] = useState(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [theme, setTheme] = useState(getSavedTheme);
  const [settings, setSettings] = useState(getSettings);
  const [continueWatching, setContinueWatching] = useState(getContinueWatching);
  const [watchlist, setWatchlist] = useState(getWatchlist);

  // ---- OTA updates (Android app only) ---------------------------------------------------
  const [update, setUpdate] = useState(null);
  const [isUpdateOpen, setIsUpdateOpen] = useState(false);
  const [notice, setNotice] = useState(null);
  const currentViewRef = useRef(currentView);
  currentViewRef.current = currentView;

  const showNotice = useCallback((text) => {
    setNotice(text);
    setTimeout(() => setNotice(n => (n === text ? null : n)), NOTICE_MS);
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      checkForAppUpdate().then(info => {
        if (!active || !info?.hasUpdate) return;
        setUpdate(info);
        // Never pop over a playing video; the navbar / rail button stays available
        if (!info.isDismissed && currentViewRef.current !== 'player') setIsUpdateOpen(true);
      });
    }, UPDATE_CHECK_DELAY_MS);
    return () => { active = false; clearTimeout(timer); };
  }, []);

  const checkForUpdatesNow = useCallback(async () => {
    try {
      const info = await checkForAppUpdate({ force: true });
      if (info?.hasUpdate) {
        setUpdate(info);
        setIsUpdateOpen(true);
      } else {
        showNotice(`You're on the latest version (v${CURRENT_APP_VERSION})`);
      }
    } catch {
      showNotice("Couldn't check for updates. Check your connection.");
    }
  }, [showNotice]);
  const closeUpdate = useCallback(() => setIsUpdateOpen(false), []);

  // ---- Theme & accent -------------------------------------------------------------------
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    const color = settings.accentColor;
    const hex = color.replace('#', '');
    if (/^[0-9a-f]{6}$/i.test(hex)) {
      const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
      document.documentElement.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    }
    document.documentElement.style.setProperty('--accent-color', color);
    document.documentElement.style.setProperty('--accent-glow', `${color}44`);
    document.documentElement.style.setProperty('--accent-soft', `${color}16`);
  }, [settings.accentColor]);

  const updateSettings = useCallback((updates) => setSettings(saveSettings(updates)), []);

  // ---- Navigation -----------------------------------------------------------------------
  // Remember where the player was opened from so Back returns there
  const viewBeforePlayerRef = useRef('home');
  const navigate = useCallback((view, tab) => {
    if (view === 'movies' || view === 'tv') {
      if (tab) setBrowseTabs(prev => ({ ...prev, [view]: tab }));
    }
    setCurrentView(view);
  }, []);

  const leavePlayer = useCallback(() => setCurrentView(viewBeforePlayerRef.current || 'home'), []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentView]);

  const closeDetail = useCallback(() => setDetailTitle(null), []);
  const closeSearch = useCallback(() => setIsSearchOpen(false), []);
  useBackHandler(isSearchOpen, closeSearch);
  useBackHandler(Boolean(detailTitle), closeDetail);
  useBackHandler(isUpdateOpen, closeUpdate);

  // Android hardware back button: overlays first, then player, then home, then exit
  useEffect(() => {
    let remove = null;
    CapApp.addListener('backButton', () => {
      if (handleBackPress()) return;
      if (currentView === 'player') leavePlayer();
      else if (currentView !== 'home') setCurrentView('home');
      else CapApp.exitApp();
    })
      .then(handle => { remove = handle.remove; })
      .catch(() => {
        // Not running inside the native app
      });
    return () => { remove?.(); };
  }, [currentView, leavePlayer]);

  // Ctrl/Cmd+K or "/" opens search
  useEffect(() => {
    const onKey = (e) => {
      const typing = ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName);
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setIsSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- Playback -------------------------------------------------------------------------
  const watch = useCallback((item, opts = {}) => {
    if (!item?.key) return;
    const saved = getContinueWatching().find(e => e.key === item.key);
    const canResume = saved && (saved.progressPercent || 0) < RESUME_LIMIT_PERCENT;
    let start;
    if (item.type === 'tv') {
      if (opts.season != null) {
        const sameEpisode = saved && saved.season === opts.season && saved.episode === opts.episode;
        start = {
          season: opts.season,
          episode: opts.episode || 1,
          resumeAt: opts.resumeAt ?? (sameEpisode && canResume ? saved.currentTime : 0),
        };
      } else if (saved?.season) {
        start = { season: saved.season, episode: saved.episode, resumeAt: canResume ? saved.currentTime : 0 };
      } else {
        start = { season: 1, episode: 1, resumeAt: 0 };
      }
    } else {
      start = { resumeAt: opts.resumeAt ?? (canResume ? saved.currentTime : 0) };
    }
    if (currentView !== 'player') viewBeforePlayerRef.current = currentView;
    setDetailTitle(null);
    setPlaying({ item, start, token: Date.now() });
    setCurrentView('player');
  }, [currentView]);

  const playEpisode = useCallback((ep) => watch(ep.show, { season: ep.season, episode: ep.episode }), [watch]);

  const resume = useCallback((entry) => watch(entry.item, {
    season: entry.season ?? undefined,
    episode: entry.episode ?? undefined,
    resumeAt: (entry.progressPercent || 0) < RESUME_LIMIT_PERCENT ? entry.currentTime : 0,
  }), [watch]);

  const handleProgress = useCallback((data) => setContinueWatching(updateContinueWatching(data)), []);
  const handleRemoveContinue = useCallback((key) => setContinueWatching(removeContinueWatching(key)), []);
  const handleToggleWatchlist = useCallback((title) => setWatchlist(toggleWatchlist(title)), []);
  const isBookmarked = (key) => watchlist.some(t => t.key === key);
  const openDetails = useCallback((title) => setDetailTitle(title), []);

  return (
    <div className={`app-container view-${currentView}`}>
      <OfflineBanner />
      {!tvMode && (
      <Navbar
        currentView={currentView}
        setCurrentView={navigate}
        onOpenSearch={() => setIsSearchOpen(true)}
        theme={theme}
        setTheme={setTheme}
        accentColor={settings.accentColor}
        setAccentColor={(accentColor) => updateSettings({ accentColor })}
        watchlistCount={watchlist.length}
        update={update}
        onOpenUpdate={() => setIsUpdateOpen(true)}
        onCheckUpdates={checkForUpdatesNow}
      />
      )}

      {tvMode && currentView !== 'player' && (
        <TvSideNav
          currentView={currentView}
          setCurrentView={navigate}
          onOpenSearch={() => setIsSearchOpen(true)}
          update={update}
          onOpenUpdate={() => (update ? setIsUpdateOpen(true) : checkForUpdatesNow())}
        />
      )}

      <main className="main-content">
        {currentView === 'home' && tvMode && (
          <TvHomeView continueWatching={continueWatching} onResume={resume} onViewDetails={openDetails} />
        )}

        {currentView === 'home' && !tvMode && (
          <HomeView
            continueWatching={continueWatching}
            onResume={resume}
            onRemoveContinueWatching={handleRemoveContinue}
            onWatch={watch}
            onPlayEpisode={playEpisode}
            onViewDetails={openDetails}
            onNavigate={navigate}
          />
        )}

        <Suspense fallback={<ViewFallback />}>
          {(currentView === 'movies' || currentView === 'tv') && (
            <BrowseView
              key={currentView}
              type={currentView === 'tv' ? 'tv' : 'movie'}
              tab={browseTabs[currentView]}
              onTabChange={(tab) => setBrowseTabs(prev => ({ ...prev, [currentView]: tab }))}
              onWatch={watch}
              onViewDetails={openDetails}
            />
          )}

          {currentView === 'watchlist' && (
            <WatchlistView watchlist={watchlist} onWatch={watch} onViewDetails={openDetails} />
          )}

          {currentView === 'player' && playing && (
            <PlayerView
              key={`${playing.item.key}-${playing.token}`}
              item={playing.item}
              start={playing.start}
              accentColor={settings.accentColor}
              autoNext={settings.autoNext}
              onToggleAutoNext={(autoNext) => updateSettings({ autoNext })}
              onBack={leavePlayer}
              onProgress={handleProgress}
              onToggleWatchlist={handleToggleWatchlist}
              isBookmarked={isBookmarked(playing.item.key)}
              onViewDetails={openDetails}
            />
          )}
        </Suspense>
      </main>

      {!tvMode && (
        <MobileBottomNav
          currentView={currentView}
          setCurrentView={navigate}
          watchlistCount={watchlist.length}
          onOpenSearch={() => setIsSearchOpen(true)}
        />
      )}

      <Suspense fallback={null}>
        {detailTitle && (
          <DetailModal
            title={detailTitle}
            onClose={closeDetail}
            onWatch={watch}
            onToggleWatchlist={handleToggleWatchlist}
            isBookmarked={isBookmarked(detailTitle.key)}
            progress={continueWatching.find(e => e.key === detailTitle.key) || null}
          />
        )}
        {isUpdateOpen && update && <UpdateModal update={update} onClose={closeUpdate} />}
        {isSearchOpen && (
          <SearchModal onClose={closeSearch} onSelect={openDetails} onWatch={watch} />
        )}
      </Suspense>

      {notice && <div className="app-notice" role="status">{notice}</div>}

      {!tvMode && (
      <footer className="app-footer">
        <div className="footer-inner">
          <div className="footer-brand">
            <div className="footer-logo">
              <span className="footer-logo-accent">Cine</span>
              <span>phile</span>
            </div>
            <p className="footer-tagline">Movies and TV shows, with your progress and watchlist saved on this device.</p>
          </div>
          <nav className="footer-nav" aria-label="Footer navigation">
            <button type="button" onClick={() => navigate('home')}>Home</button>
            <button type="button" onClick={() => navigate('movies')}>Movies</button>
            <button type="button" onClick={() => navigate('tv')}>TV Shows</button>
            <button type="button" onClick={() => navigate('watchlist')}>Watchlist</button>
          </nav>
          <div className="footer-meta">
            {isNativeApp ? (
              <button type="button" className="footer-link" onClick={checkForUpdatesNow}>v{CURRENT_APP_VERSION} · Check for updates</button>
            ) : (
              <a className="footer-link" href={LATEST_APK_URL}>Get the Android app (phones &amp; TV)</a>
            )}
            <p className="footer-credits">Streams via VidAPI · Metadata via Cinemeta</p>
          </div>
        </div>
      </footer>
      )}
    </div>
  );
}
