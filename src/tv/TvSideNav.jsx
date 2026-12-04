import React from 'react';
import { Search, Home, Film, Tv, Bookmark } from 'lucide-react';

const ITEMS = [
  { view: 'search', label: 'Search', icon: Search },
  { view: 'home', label: 'Home', icon: Home },
  { view: 'movies', label: 'Movies', icon: Film },
  { view: 'tv', label: 'TV Shows', icon: Tv },
  { view: 'watchlist', label: 'My List', icon: Bookmark },
];

// Left navigation rail for TV: icons only, labels slide out while it holds focus
export default function TvSideNav({ currentView, setCurrentView, onOpenSearch }) {
  return (
    <nav className="tv-rail" aria-label="Main navigation">
      {ITEMS.map(({ view, label, icon: Icon }) => (
        <button
          key={view}
          type="button"
          className={`tv-rail-item ${currentView === view ? 'active' : ''}`}
          aria-current={currentView === view ? 'page' : undefined}
          onClick={() => (view === 'search' ? onOpenSearch() : setCurrentView(view))}
        >
          <Icon size={22} />
          <span className="tv-rail-label">{label}</span>
        </button>
      ))}
    </nav>
  );
}
