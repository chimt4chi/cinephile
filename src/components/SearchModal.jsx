import React, { useEffect, useRef, useState } from 'react';
import { Search, X, Play, Star, Film, Tv, Loader2 } from 'lucide-react';
import { searchTitles } from '../services/api';

const DEBOUNCE_MS = 350;
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'tv', label: 'TV Shows' },
];

export default function SearchModal({ onClose, onSelect, onWatch }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [results, setResults] = useState({ movies: [], tv: [] });
  const [status, setStatus] = useState('idle'); // idle | loading | done | error
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults({ movies: [], tv: [] });
      setStatus('idle');
      return undefined;
    }
    let active = true;
    setStatus('loading');
    const timer = setTimeout(() => {
      searchTitles(q)
        .then(r => { if (active) { setResults(r); setStatus('done'); } })
        .catch(() => { if (active) setStatus('error'); });
    }, DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  // Interleave so the best movie and show matches both appear near the top
  const merged = [];
  const { movies, tv } = results;
  for (let i = 0; i < Math.max(movies.length, tv.length); i++) {
    if (filter !== 'tv' && movies[i]) merged.push(movies[i]);
    if (filter !== 'movie' && tv[i]) merged.push(tv[i]);
  }

  return (
    <div className="modal-backdrop search-backdrop" onClick={onClose}>
      <div className="modal-box search-modal-box" role="dialog" aria-modal="true" aria-label="Search" onClick={e => e.stopPropagation()}>
        <div className="search-input-row">
          <Search size={18} className="search-input-icon" />
          <input
            ref={inputRef}
            type="search"
            className="search-input"
            placeholder="Search movies and TV shows..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            aria-label="Search query"
            enterKeyHint="search"
          />
          {status === 'loading' && <Loader2 size={16} className="spin" aria-label="Searching" />}
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close search">
            <X size={18} />
          </button>
        </div>

        <div className="search-filters" role="tablist" aria-label="Result type">
          {FILTERS.map(f => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              className={`genre-pill ${filter === f.id ? 'active' : ''}`}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="search-results" aria-live="polite">
          {status === 'idle' && <p className="search-hint">Type at least 2 characters to search.</p>}
          {status === 'error' && <p className="search-hint">Search failed. Check your connection and try again.</p>}
          {status === 'done' && merged.length === 0 && <p className="search-hint">No results for "{query.trim()}".</p>}

          {merged.map(item => (
            <div
              key={`${item.type}-${item.key}`}
              className="search-result-row"
              role="button"
              tabIndex={0}
              onClick={() => { onSelect(item); onClose(); }}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter') { onSelect(item); onClose(); }
              }}
            >
              <img src={item.poster || '/placeholder.svg'} alt="" className="search-result-poster" loading="lazy" />
              <div className="search-result-info">
                <span className="search-result-title">{item.title}</span>
                <span className="search-result-meta">
                  {item.type === 'tv' ? <Tv size={12} /> : <Film size={12} />}
                  <span>{item.type === 'tv' ? 'TV' : 'Movie'}</span>
                  {item.year && <span>· {item.year}</span>}
                  {item.rating && (
                    <span className="search-result-score">
                      <Star size={11} fill="currentColor" /> {item.rating}
                    </span>
                  )}
                </span>
              </div>
              <button
                type="button"
                className="btn-secondary search-watch-btn"
                onClick={(e) => { e.stopPropagation(); onWatch(item); onClose(); }}
                aria-label={`Watch ${item.title}`}
              >
                <Play size={13} fill="currentColor" />
                <span className="search-watch-text">Watch</span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
