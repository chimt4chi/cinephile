import React from 'react';
import RouteLink from './RouteLink';
import { HOME, MOVIES, TV_SHOWS, WATCHLIST, SEARCH } from '../services/navItems';

const TABS = [HOME, MOVIES, TV_SHOWS, SEARCH, WATCHLIST];

export default function MobileBottomNav({ currentView, onGo }) {
  return (
    <nav className="bottom-nav" aria-label="Main">
      {TABS.map(({ view, label, icon: Icon }) => (
        <RouteLink
          key={view}
          to={{ name: view }}
          onNavigate={() => onGo(view)}
          className="bottom-nav-item"
          aria-current={currentView === view ? 'page' : undefined}
        >
          <Icon size={22} aria-hidden="true" />
          <span>{label}</span>
        </RouteLink>
      ))}
    </nav>
  );
}
