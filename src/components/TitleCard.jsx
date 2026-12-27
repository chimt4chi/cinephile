import React from 'react';
import { Play, Star, X } from 'lucide-react';
import RouteLink from './RouteLink';
import Artwork from './Artwork';
import { titleRoute } from '../services/routes';
import { hintTitle, cancelHint } from '../services/prefetch';

const HOVER_MS = 200;
// Long enough for a scroll to show itself, short enough to be ahead of the tap
const PRESS_MS = 60;
const REST_MS = 300;

/**
 * Poster card for a movie or TV show. The card opens the title's page; with a mouse, a play
 * button appears on hover. `showType` labels it Movie or Series. `onRemove` adds a remove button (watchlist).
 */
function TitleCard({ item, onWatch, onViewDetails, onRemove = null, ranking = null, showType = false }) {
  const year = item.year && String(item.year).slice(0, showType ? 4 : 9);
  // Mixed lists say what each title is; single-type lists use the room for the rating
  const meta = [showType && (item.type === 'tv' ? 'Series' : 'Movie'), year].filter(Boolean);

  return (
    <div className="title-card">
      <RouteLink
        to={titleRoute(item)}
        onNavigate={() => onViewDetails(item)}
        className="card-link"
        data-focus-id={item.key}
        title={item.title}
        onPointerDown={() => hintTitle(item, PRESS_MS)}
        onPointerCancel={cancelHint}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') hintTitle(item, HOVER_MS); }}
        onPointerLeave={(e) => { if (e.pointerType === 'mouse') cancelHint(); }}
        onFocus={() => hintTitle(item, REST_MS)}
      >
        <span className="card-poster-wrap">
          <Artwork key={item.poster} sources={[item.poster]} label={item.title} className="card-poster" />
        </span>
        <span className="card-body">
          {ranking && <span className="card-rank" aria-label={`Number ${ranking}`}>{ranking}</span>}
          <span className="card-text">
            <span className="card-title">{item.title}</span>
            <span className="card-meta">
              {!showType && item.rating && <span className="score"><Star size={11} fill="currentColor" aria-hidden="true" />{item.rating}</span>}
              {meta.map(m => <span key={m}>{m}</span>)}
            </span>
          </span>
        </span>
      </RouteLink>
      <button type="button" className="card-play" onClick={() => onWatch(item)} aria-label={`Play ${item.title}`}>
        <Play size={18} fill="currentColor" />
      </button>
      {onRemove && (
        <button type="button" className="card-remove" onClick={() => onRemove(item)} aria-label={`Remove ${item.title} from watchlist`} title="Remove from watchlist">
          <X size={16} />
        </button>
      )}
    </div>
  );
}

export default React.memo(TitleCard);
