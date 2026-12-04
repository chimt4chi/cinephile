import React, { useState, useRef, useEffect } from 'react';
import { Clapperboard, Search, Bookmark, Sun, Moon, Palette, Home, Film, Tv, Sparkles, Smartphone } from 'lucide-react';
import { isNativeApp } from '../services/native';
import { CURRENT_APP_VERSION } from '../services/otaService';
import { LATEST_APK_URL } from '../services/updateCheck';

export const ACCENT_COLORS = [
  { name: 'Marquee Gold', value: '#f5c451' },
  { name: 'Cinema Red', value: '#ef4444' },
  { name: 'Neon Violet', value: '#a78bfa' },
  { name: 'Electric Blue', value: '#60a5fa' },
  { name: 'Emerald', value: '#34d399' },
  { name: 'Cyber Teal', value: '#35d5bf' },
];

export const NAV_ITEMS = [
  { view: 'home', label: 'Home', icon: Home },
  { view: 'movies', label: 'Movies', icon: Film },
  { view: 'tv', label: 'TV Shows', icon: Tv },
  { view: 'watchlist', label: 'Watchlist', icon: Bookmark },
];

export default function Navbar({
  currentView,
  setCurrentView,
  onOpenSearch,
  theme,
  setTheme,
  accentColor,
  setAccentColor,
  watchlistCount = 0,
  update = null,
  onOpenUpdate,
  onCheckUpdates,
}) {
  const [showColorPicker, setShowColorPicker] = useState(false);
  const colorPickerRef = useRef(null);

  useEffect(() => {
    if (!showColorPicker) return undefined;
    const handleOutside = (e) => {
      if (colorPickerRef.current && !colorPickerRef.current.contains(e.target)) setShowColorPicker(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [showColorPicker]);

  return (
    <nav className="navbar">
      <div className="navbar-inner">
        <button type="button" className="brand-logo" onClick={() => setCurrentView('home')} title="Cinephile Home">
          <div className="logo-icon">
            <Clapperboard size={16} />
          </div>
          <span className="logo-text">Cine<span>phile</span></span>
        </button>

        <div className="nav-links" role="navigation" aria-label="Primary">
          {NAV_ITEMS.map(({ view, label, icon: Icon }) => (
            <button
              key={view}
              type="button"
              className={`nav-item ${currentView === view ? 'active' : ''}`}
              onClick={() => setCurrentView(view)}
              aria-current={currentView === view ? 'page' : undefined}
            >
              <Icon size={15} />
              <span>{label}</span>
              {view === 'watchlist' && watchlistCount > 0 && (
                <span className="nav-count-pill">{watchlistCount}</span>
              )}
            </button>
          ))}
        </div>

        <div className="nav-actions">
          {update?.hasUpdate ? (
            <button type="button" className="nav-update-btn" onClick={onOpenUpdate} title={`Update to v${update.latestVersion}`}>
              <Sparkles size={13} />
              <span>Update v{update.latestVersion}</span>
            </button>
          ) : isNativeApp ? (
            <button type="button" className="nav-version-btn" onClick={onCheckUpdates} title="Check for updates">
              v{CURRENT_APP_VERSION}
            </button>
          ) : (
            <a className="nav-version-btn nav-apk-link" href={LATEST_APK_URL} title="Download the Android app (phones, tablets and TV)">
              <Smartphone size={13} />
              <span>Android app</span>
            </a>
          )}

          <button
            type="button"
            className="search-trigger-btn"
            onClick={onOpenSearch}
            title="Search movies & TV (Ctrl+K or /)"
            aria-label="Search movies and TV shows"
          >
            <Search size={16} />
            <span className="search-text">Search...</span>
            <span className="search-shortcut-badge">/</span>
          </button>

          <div className="color-picker-anchor" ref={colorPickerRef}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setShowColorPicker(v => !v)}
              title="Accent color"
              style={{ color: accentColor }}
              aria-label="Change accent color"
              aria-expanded={showColorPicker}
            >
              <Palette size={18} />
            </button>
            {showColorPicker && (
              <div className="color-picker-dropdown">
                <div className="color-picker-label">Accent</div>
                <div className="color-picker-grid">
                  {ACCENT_COLORS.map(col => (
                    <button
                      key={col.value}
                      type="button"
                      onClick={() => {
                        setAccentColor(col.value);
                        setShowColorPicker(false);
                      }}
                      title={col.name}
                      aria-label={col.name}
                      className={`color-swatch ${accentColor === col.value ? 'active' : ''}`}
                      style={{ backgroundColor: col.value, '--swatch': col.value }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            aria-label="Toggle dark/light theme"
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
        </div>
      </div>
    </nav>
  );
}
