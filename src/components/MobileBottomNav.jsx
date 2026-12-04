import React from 'react';
import { Home, Film, Tv, Search, Bookmark } from 'lucide-react';

const TABS = [
  { view: 'home', label: 'Home', icon: Home },
  { view: 'movies', label: 'Movies', icon: Film },
  { view: 'search', label: 'Search', icon: Search, isSearch: true },
  { view: 'tv', label: 'TV', icon: Tv },
  { view: 'watchlist', label: 'Saved', icon: Bookmark },
];

export default function MobileBottomNav({ currentView, setCurrentView, watchlistCount = 0, onOpenSearch }) {
  return (
    <nav className="mobile-bottom-nav" aria-label="Mobile Navigation">
      {TABS.map(({ view, label, icon: Icon, isSearch }) => {
        const isActive = !isSearch && currentView === view;
        const count = view === 'watchlist' ? watchlistCount : 0;
        return (
          <button
            key={view}
            type="button"
            className={`mobile-nav-btn ${isActive ? 'active' : ''}`}
            onClick={() => (isSearch ? onOpenSearch() : setCurrentView(view))}
            aria-label={count > 0 ? `${label} (${count})` : label}
            aria-current={isActive ? 'page' : undefined}
          >
            <div className="mobile-nav-icon">
              <Icon size={21} />
              {count > 0 && <span className="mobile-nav-badge">{count > 99 ? '99+' : count}</span>}
            </div>
            <span className="mobile-nav-label">{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
