import React from 'react';
import { Download } from 'lucide-react';
import { HOME, MOVIES, TV_SHOWS, WATCHLIST, SEARCH, SETTINGS } from '../services/navItems';

const ITEMS = [SEARCH, HOME, MOVIES, TV_SHOWS, WATCHLIST, SETTINGS];

// Left navigation rail for TV: icons only, labels slide out while it holds focus
export default function TvSideNav({ currentView, onGo, update = null, onOpenUpdate }) {
  return (
    <nav className="tv-rail" aria-label="Main">
      {ITEMS.map(({ view, label, icon: Icon }) => (
        <button
          key={view}
          type="button"
          className={`tv-rail-item ${currentView === view ? 'active' : ''}`}
          aria-current={currentView === view ? 'page' : undefined}
          onClick={(e) => {
            // Let go of focus so the rail closes and the new page's content takes it
            e.currentTarget.blur();
            onGo(view);
          }}
        >
          <Icon />
          <span className="tv-rail-label">{label}</span>
        </button>
      ))}
      {update?.hasUpdate && (
        <button type="button" className="tv-rail-item has-update" onClick={onOpenUpdate}>
          <Download />
          <span className="tv-rail-label">Update app</span>
        </button>
      )}
    </nav>
  );
}
