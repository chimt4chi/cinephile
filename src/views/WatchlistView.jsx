import React, { useState } from 'react';
import { Bookmark, Clapperboard } from 'lucide-react';
import TitleCard from '../components/TitleCard';
import SectionHeader from '../components/SectionHeader';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV Shows' },
];

export default function WatchlistView({ watchlist = [], onWatch, onViewDetails }) {
  const [filter, setFilter] = useState('all');
  const items = filter === 'all' ? watchlist : watchlist.filter(t => t.type === filter);

  return (
    <div className="section-wrapper page-section">
      <SectionHeader
        title="My Watchlist"
        as="h1"
        icon={Bookmark}
        subtitle={`${watchlist.length} saved ${watchlist.length === 1 ? 'title' : 'titles'}`}
      />

      {watchlist.length === 0 ? (
        <div className="empty-state-card">
          <div className="empty-state-icon">
            <Clapperboard size={30} />
          </div>
          <h3 className="empty-state-title">Your watchlist is empty</h3>
          <p className="empty-state-text">Open any movie or show and tap Watchlist to save it for later.</p>
        </div>
      ) : (
        <>
          <div className="browse-tabs" role="tablist" aria-label="Filter watchlist">
            {FILTERS.map(f => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                className={`segmented-btn ${filter === f.id ? 'active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="title-grid">
            {items.map(item => (
              <TitleCard key={item.key} item={item} onWatch={onWatch} onViewDetails={onViewDetails} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
