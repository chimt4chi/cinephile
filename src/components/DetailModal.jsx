import React, { useEffect, useState } from 'react';
import { X, Play, Star, Bookmark, Clock, Calendar, Tv, Film, RotateCcw } from 'lucide-react';
import { getDetails } from '../services/api';
import EpisodePicker from './EpisodePicker';

export default function DetailModal({ title, onClose, onWatch, onToggleWatchlist, isBookmarked = false, progress = null }) {
  const [details, setDetails] = useState(title);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setDetails(title);
    setLoading(true);
    getDetails(title)
      .then(full => { if (active) setDetails(full); })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [title]);

  // Escape closes, and the page behind shouldn't scroll
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const isTv = details.type === 'tv';
  const episodes = details.episodes || [];
  const firstEpisode = episodes.find(e => e.season > 0) || episodes[0] || { season: 1, episode: 1 };
  const seasonCount = new Set(episodes.filter(e => e.season > 0).map(e => e.season)).size;
  const banner = details.backdrop || details.poster;
  const hasResume = progress && (isTv || progress.progressPercent < 95);

  const resume = () => onWatch(details, isTv
    ? { season: progress.season, episode: progress.episode, resumeAt: progress.currentTime }
    : { resumeAt: progress.currentTime });

  return (
    <div className="modal-backdrop detail-backdrop" onClick={onClose}>
      <div
        className="modal-box detail-modal-box"
        role="dialog"
        aria-modal="true"
        aria-label={details.title}
        onClick={e => e.stopPropagation()}
      >
        <div className="detail-modal-banner-wrap">
          {banner && <img src={banner} alt="" className="detail-modal-banner" decoding="async" />}
          <div className="detail-modal-banner-gradient" />
          <button type="button" className="icon-btn detail-modal-close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="detail-modal-body">
          <div className="detail-modal-intro">
            {details.poster && <img src={details.poster} alt="" className="detail-modal-poster" />}
            <div className="detail-modal-info">
              <div className="detail-modal-badges">
                <span className="badge">
                  {isTv ? <Tv size={12} /> : <Film size={12} />}
                  {isTv ? 'TV Series' : 'Movie'}
                </span>
                {details.rating && (
                  <span className="badge badge-score">
                    <Star size={12} fill="currentColor" />
                    {details.rating}
                  </span>
                )}
                {details.year && (
                  <span className="badge">
                    <Calendar size={12} />
                    {details.year}
                  </span>
                )}
                {details.runtime && (
                  <span className="badge">
                    <Clock size={12} />
                    {details.runtime}
                  </span>
                )}
                {isTv && seasonCount > 0 && (
                  <span className="badge">{seasonCount} {seasonCount === 1 ? 'Season' : 'Seasons'}</span>
                )}
              </div>
              <h2 className="detail-modal-title">{details.title}</h2>
              {details.director?.length > 0 && (
                <div className="detail-modal-sub">Directed by {details.director.slice(0, 2).join(', ')}</div>
              )}

              <div className="detail-modal-actions">
                {hasResume ? (
                  <button type="button" className="btn-primary" onClick={resume}>
                    <RotateCcw size={16} />
                    <span>{isTv ? `Resume S${progress.season} E${progress.episode}` : 'Resume'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onWatch(details, isTv ? { season: firstEpisode.season, episode: firstEpisode.episode } : {})}
                  >
                    <Play size={16} fill="currentColor" />
                    <span>{isTv ? `Play S${firstEpisode.season} E${firstEpisode.episode}` : 'Play'}</span>
                  </button>
                )}
                <button type="button" className="btn-secondary" onClick={() => onToggleWatchlist(details)} aria-pressed={isBookmarked}>
                  <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} color={isBookmarked ? 'var(--accent-color)' : 'currentColor'} />
                  <span>{isBookmarked ? 'In Watchlist' : 'Watchlist'}</span>
                </button>
              </div>
            </div>
          </div>

          <div className="detail-modal-section">
            <h4 className="detail-modal-heading">Overview</h4>
            {loading && !details.description ? (
              <div className="skeleton skeleton-text" aria-hidden="true" />
            ) : (
              <p className="detail-modal-synopsis">{details.description || 'No overview available for this title.'}</p>
            )}
          </div>

          {details.genres?.length > 0 && (
            <div className="detail-modal-section detail-chip-row">
              {details.genres.map(genre => <span key={genre} className="badge">{genre}</span>)}
            </div>
          )}

          {details.cast?.length > 0 && (
            <div className="detail-modal-section">
              <h4 className="detail-modal-heading">Cast</h4>
              <p className="detail-modal-cast">{details.cast.join(' · ')}</p>
            </div>
          )}

          {isTv && !loading && (
            <div className="detail-modal-section">
              <h4 className="detail-modal-heading">Episodes</h4>
              <EpisodePicker
                episodes={episodes}
                active={progress ? { season: progress.season, episode: progress.episode } : null}
                onSelect={(ep) => onWatch(details, { season: ep.season, episode: ep.episode })}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
