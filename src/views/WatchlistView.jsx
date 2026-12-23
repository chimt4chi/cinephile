import React, { useState } from 'react';
import TitleCard from '../components/TitleCard';
import Segmented from '../components/Segmented';
import EmptyState from '../components/EmptyState';
import RouteLink from '../components/RouteLink';
import { isTv } from '../services/tv';

export default function WatchlistView({ watchlist = [], onWatch, onViewDetails, onRemove }) {
  const [filter, setFilter] = useState('all');
  const count = (type) => watchlist.filter(t => t.type === type).length;
  const items = filter === 'all' ? watchlist : watchlist.filter(t => t.type === filter);
  const filters = [
    { id: 'all', label: `All ${watchlist.length}` },
    { id: 'movie', label: `Movies ${count('movie')}` },
    { id: 'tv', label: `TV shows ${count('tv')}` },
  ];

  return (
    <div className="page">
      <h1 className="page-title">Watchlist</h1>
      {watchlist.length === 0 ? (
        <EmptyState title="Nothing saved yet" text="Open a movie or show and choose Add to watchlist. It will be kept here, on this device.">
          <RouteLink to={{ name: 'movies' }} className="btn-primary">Browse movies</RouteLink>
          <RouteLink to={{ name: 'tv' }} className="btn-secondary">Browse TV shows</RouteLink>
        </EmptyState>
      ) : (
        <>
          <div className="filter-bar">
            <Segmented options={filters} value={filter} onChange={setFilter} label="Show" />
          </div>
          {items.length === 0 ? (
            <EmptyState title={filter === 'tv' ? 'No TV shows saved' : 'No movies saved'} text="Choose All to see everything on your watchlist." />
          ) : (
            <div className="title-grid">
              {items.map(item => (
                <TitleCard key={item.key} item={item} showType onWatch={onWatch} onViewDetails={onViewDetails} onRemove={isTv() ? null : onRemove} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
