import React, { useState } from 'react';
import { Play, X, Clock, Film } from 'lucide-react';
import SectionHeader from './SectionHeader';
import CarouselRow from './CarouselRow';

function formatRemaining(entry) {
  if (!entry.duration) return null;
  const left = Math.max(0, Math.round((entry.duration - entry.currentTime) / 60));
  return left > 0 ? `${left} min left` : null;
}

export default function ContinueWatchingRow({ entries = [], onResume, onRemove }) {
  const [failed, setFailed] = useState({});
  if (!entries.length) return null;

  return (
    <section className="section-wrapper" aria-label="Continue Watching">
      <SectionHeader title="Continue Watching" icon={Clock} subtitle="Pick up right where you left off" />
      <CarouselRow label="Continue watching">
        {entries.map((entry) => {
          const { item } = entry;
          const thumb = !failed[entry.key] ? (item.backdrop || item.poster) : (failed[entry.key] === 1 ? item.poster : null);
          const progress = Math.max(3, Math.min(100, entry.progressPercent || 0));
          const label = item.type === 'tv' ? `S${entry.season} · E${entry.episode}` : 'Movie';
          const remaining = formatRemaining(entry);
          return (
            <div
              key={entry.key}
              className="continue-card"
              role="button"
              tabIndex={0}
              aria-label={`Resume ${item.title}${item.type === 'tv' ? `, season ${entry.season} episode ${entry.episode}` : ''}`}
              onClick={() => onResume(entry)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onResume(entry);
                }
              }}
            >
              <div className="continue-thumb-wrap">
                {thumb ? (
                  <img
                    src={thumb}
                    alt=""
                    className="continue-thumb"
                    decoding="async"
                    draggable={false}
                    onError={() => setFailed(prev => ({ ...prev, [entry.key]: (prev[entry.key] || 0) + 1 }))}
                  />
                ) : (
                  <div className="continue-thumb-fallback">
                    <Film size={20} />
                  </div>
                )}
                <div className="continue-thumb-play" aria-hidden="true">
                  <Play size={14} fill="currentColor" style={{ marginLeft: '1px' }} />
                </div>
                <div className="continue-progress-bar-wrap">
                  <div className="continue-progress-bar-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <div className="continue-details">
                <div className="continue-head-row">
                  <span className="continue-ep-pill">{label}</span>
                  <button
                    type="button"
                    className="continue-remove-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(entry.key);
                    }}
                    title="Remove from history"
                    aria-label={`Remove ${item.title} from history`}
                  >
                    <X size={14} />
                  </button>
                </div>
                <h4 className="continue-title" title={item.title}>{item.title}</h4>
                {remaining && <span className="continue-remaining">{remaining}</span>}
              </div>
            </div>
          );
        })}
      </CarouselRow>
    </section>
  );
}
