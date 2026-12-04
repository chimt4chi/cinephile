import React, { useState } from 'react';
import { Play, Star } from 'lucide-react';

/** Poster card for a movie or TV show. Click opens details; the play button starts playback. */
function TitleCard({ item, onWatch, onViewDetails, ranking = null }) {
  const [imgFailed, setImgFailed] = useState(false);
  const poster = !imgFailed && item.poster ? item.poster : '/placeholder.svg';
  const typeLabel = item.type === 'tv' ? 'TV' : 'Movie';
  const playLabel = item.type === 'tv' ? `Play ${item.title} season 1 episode 1` : `Play ${item.title}`;

  const handleKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onViewDetails(item);
    }
  };

  const play = (e) => {
    e.stopPropagation();
    onWatch(item);
  };

  return (
    <div
      className="title-card"
      role="button"
      tabIndex={0}
      aria-label={`${item.title}. View details`}
      onClick={() => onViewDetails(item)}
      onKeyDown={handleKeyDown}
    >
      <div className="card-poster-wrap">
        <img
          src={poster}
          alt=""
          className="card-poster"
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setImgFailed(true)}
        />
        <div className="card-poster-scrim" aria-hidden="true" />

        <div className="card-overlay-badge">
          {ranking ? (
            <span className="card-rank-pill">#{ranking}</span>
          ) : (
            <span className="card-format-pill">{typeLabel}</span>
          )}
        </div>

        {item.rating && (
          <div className="card-score-badge">
            <Star size={11} fill="currentColor" />
            <span>{item.rating}</span>
          </div>
        )}

        <div className="card-quick-play">
          <button type="button" className="card-quick-play-btn" onClick={play} title="Play" aria-label={playLabel}>
            <Play size={19} fill="currentColor" style={{ marginLeft: '2px' }} />
          </button>
        </div>
        <button type="button" className="card-touch-play" onClick={play} aria-label={playLabel}>
          <Play size={15} fill="currentColor" style={{ marginLeft: '2px' }} />
        </button>
      </div>

      <div className="card-body">
        <h4 className="card-title" title={item.title}>{item.title}</h4>
        <div className="card-meta">
          {item.year && <span>{String(item.year).slice(0, 9)}</span>}
          {item.genres?.[0] && <span>{item.genres[0]}</span>}
        </div>
      </div>
    </div>
  );
}

export default React.memo(TitleCard);
