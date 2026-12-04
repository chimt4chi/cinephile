import React, { useState } from 'react';
import { Play, Tv } from 'lucide-react';

/** Landscape card for a newly added episode (VidAPI episode listing). */
function EpisodeCard({ episode, onPlay }) {
  // Try the episode still, then the show backdrop, then a plain fallback
  const sources = [episode.thumbnail, episode.show.backdrop].filter(Boolean);
  const [srcIndex, setSrcIndex] = useState(0);
  const src = sources[srcIndex];
  const code = `S${String(episode.season).padStart(2, '0')}E${String(episode.episode).padStart(2, '0')}`;

  return (
    <button
      type="button"
      className="episode-card"
      onClick={() => onPlay(episode)}
      aria-label={`Play ${episode.show.title} ${code}, ${episode.title}`}
    >
      <div className="episode-thumb-wrap">
        {src ? (
          <img
            src={src}
            alt=""
            className="episode-thumb"
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setSrcIndex(i => i + 1)}
          />
        ) : (
          <div className="episode-thumb-fallback">
            <Tv size={22} />
          </div>
        )}
        <span className="episode-code-pill">{code}</span>
        <div className="episode-thumb-play" aria-hidden="true">
          <Play size={16} fill="currentColor" style={{ marginLeft: '2px' }} />
        </div>
      </div>
      <div className="episode-card-body">
        <span className="episode-card-show">{episode.show.title}</span>
        <span className="episode-card-title">{episode.title}</span>
        {episode.airDate && <span className="episode-card-date">{episode.airDate}</span>}
      </div>
    </button>
  );
}

export default React.memo(EpisodeCard);
