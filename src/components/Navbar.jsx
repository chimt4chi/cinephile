import React, { useEffect, useState } from 'react';
import { ArrowLeft, Download, Play } from 'lucide-react';
import RouteLink from './RouteLink';
import { useUser } from '../services/account';
import { canSelfUpdate } from '../services/otaService';
import { LATEST_APK_URL } from '../services/updateCheck';
import { HOME, MOVIES, TV_SHOWS, WATCHLIST, SEARCH, SETTINGS } from '../services/navItems';

const LINKS = [HOME, MOVIES, TV_SHOWS, WATCHLIST];
const SOLID_AFTER_PX = 24;

/**
 * Top bar for desktop and phones. On pages that open with full-bleed artwork (`overArt`) it
 * floats over the picture and turns solid once the page scrolls.
 */
export default function Navbar({ currentView, onGo, overArt = false, onBack = null, update = null, onOpenUpdate }) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > SOLID_AFTER_PX);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const user = useUser();
  const floating = overArt && !scrolled;
  const SearchIcon = SEARCH.icon;
  const SettingsIcon = SETTINGS.icon;
  const link = (view) => ({
    to: { name: view },
    onNavigate: () => onGo(view),
    'aria-current': currentView === view ? 'page' : undefined,
  });

  return (
    <header className={`navbar ${floating ? 'is-floating on-screen' : ''} ${onBack ? 'has-back' : ''}`}>
      <div className="navbar-inner">
        {onBack && (
          <button type="button" className="icon-btn nav-back" onClick={onBack} aria-label="Back">
            <ArrowLeft size={20} />
          </button>
        )}
        <RouteLink {...link('home')} className="brand" aria-label="Cinephile home">
          <span className="brand-mark" aria-hidden="true"><Play size={13} fill="currentColor" /></span>
          <span className="brand-name">Cinephile</span>
        </RouteLink>

        <nav className="nav-links" aria-label="Main">
          {LINKS.map(({ view, label }) => (
            <RouteLink key={view} {...link(view)} className="nav-link">{label}</RouteLink>
          ))}
        </nav>

        <div className="nav-actions">
          {update?.hasUpdate && (
            <button type="button" className="btn-primary compact" onClick={onOpenUpdate}>
              <Download size={15} />
              <span>Update</span>
            </button>
          )}
          <RouteLink {...link('search')} className="nav-search">
            <SearchIcon size={17} aria-hidden="true" />
            <span>Search</span>
            <kbd>/</kbd>
          </RouteLink>
          {/* In a browser only: the installed apps update themselves */}
          {!canSelfUpdate && (
            <a className="btn-secondary nav-download" href={LATEST_APK_URL} aria-label="Download the Android app" title="Download the Android app">
              <Download size={17} aria-hidden="true" />
              <span>Download</span>
            </a>
          )}
          {user && (
            <RouteLink {...link('settings')} className="nav-user" aria-label={`${user.name}, your account`} title="Your account">
              <span className="nav-avatar" aria-hidden="true">{[...user.name][0].toUpperCase()}</span>
              <span className="truncate">{user.name}</span>
            </RouteLink>
          )}
          <RouteLink {...link('settings')} className="icon-btn" aria-label="Settings" title="Settings">
            <SettingsIcon size={20} />
          </RouteLink>
        </div>
      </div>
    </header>
  );
}
