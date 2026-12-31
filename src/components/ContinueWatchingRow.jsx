import React from 'react';
import { Info, Play, X } from 'lucide-react';
import SectionHeader from './SectionHeader';
import CarouselRow from './CarouselRow';
import RouteLink from './RouteLink';
import Artwork from './Artwork';
import { titleRoute } from '../services/routes';
import { useUser } from '../services/account';
import { smallBackdrop } from '../services/api';
import { episodeCode, formatRemaining } from '../services/format';

export default function ContinueWatchingRow({ entries = [], onResume, onRemove, onViewDetails }) {
  const user = useUser();
  if (!entries.length) return null;

  return (
    <section className="section-wrapper">
      <SectionHeader title={user ? `Continue watching, ${user.name}` : 'Continue watching'} />
      <CarouselRow label="Continue watching">
        {entries.map((entry) => {
          const { item } = entry;
          const code = item.type === 'tv' ? episodeCode(entry) : null;
          return (
            <div key={entry.key} className="wide-card continue-card">
              <button
                type="button"
                className="continue-main"
                aria-label={`Resume ${item.title}${code ? ` ${code}` : ''}`}
                onClick={() => onResume(entry)}
              >
                <span className="wide-thumb-wrap">
                  <Artwork sources={[smallBackdrop(item.backdrop), item.poster]} label={item.title} className="wide-thumb" />
                  <span className="continue-play" aria-hidden="true"><Play size={18} fill="currentColor" /></span>
                  <span className="progress-track">
                    <span style={{ width: `${Math.max(3, Math.min(100, entry.progressPercent || 0))}%` }} />
                  </span>
                </span>
              </button>
              <div className="card-body">
                <div className="card-text">
                  <span className="card-title">{item.title}</span>
                  <span className="card-meta">
                    {[code, formatRemaining(entry)].filter(Boolean).map(t => <span key={t}>{t}</span>)}
                  </span>
                </div>
                <RouteLink to={titleRoute(item)} onNavigate={() => onViewDetails(item)} className="icon-btn small" aria-label={`About ${item.title}`} title="Details">
                  <Info size={17} />
                </RouteLink>
                <button type="button" className="icon-btn small" onClick={() => onRemove(entry.key)} aria-label={`Remove ${item.title} from continue watching`} title="Remove">
                  <X size={17} />
                </button>
              </div>
            </div>
          );
        })}
      </CarouselRow>
    </section>
  );
}
