import React from 'react';
import { Play } from 'lucide-react';
import RouteLink from './RouteLink';
import Artwork from './Artwork';
import { titleRoute } from '../services/routes';
import { episodeCode } from '../services/format';

/**
 * Landscape card for a newly added episode. The card opens the show's page with this episode
 * picked out; with a mouse, the play button plays it right away.
 */
function EpisodeCard({ episode, onOpen, onPlay }) {
  const { show } = episode;
  return (
    <div className="wide-card">
      <RouteLink to={titleRoute(show, episode)} onNavigate={() => onOpen(episode)} className="card-link" data-focus-id={episode.key}>
        <span className="wide-thumb-wrap">
          <Artwork sources={[episode.thumbnail, show.backdrop]} label={show.title} className="wide-thumb" />
        </span>
        <span className="card-body">
          <span className="card-text">
            <span className="card-title">{show.title}</span>
            <span className="card-meta">
              <span>{episodeCode(episode)}</span>
              <span className="truncate">{episode.title}</span>
            </span>
          </span>
        </span>
      </RouteLink>
      <button type="button" className="card-play" onClick={() => onPlay(episode)} aria-label={`Play ${show.title} ${episodeCode(episode)}`}>
        <Play size={18} fill="currentColor" />
      </button>
    </div>
  );
}

export default React.memo(EpisodeCard);
