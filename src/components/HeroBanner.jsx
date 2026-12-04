import React, { useState, useEffect, useRef } from 'react';
import { Play, Info, Star, Sparkles, ChevronLeft, ChevronRight } from 'lucide-react';

const AUTOPLAY_MS = 7000;
const SWIPE_MIN_PX = 50;

export default function HeroBanner({ featuredList = [], onWatch, onViewDetails }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const touchStartRef = useRef(null);
  const heroRef = useRef(null);
  const count = featuredList.length;

  // Don't swap large backdrops while the hero is scrolled out of view
  useEffect(() => {
    const el = heroRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, [count]);

  // Auto-advance, preloading the next backdrop so the swap doesn't flash
  useEffect(() => {
    if (count < 2) return undefined;
    const next = featuredList[(currentIndex + 1) % count];
    if (next?.backdrop) {
      const img = new Image();
      img.src = next.backdrop;
    }
    if (paused || !onScreen) return undefined;
    const timer = setTimeout(() => setCurrentIndex(prev => (prev + 1) % count), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [count, currentIndex, paused, onScreen, featuredList]);

  if (!count) return null;

  const goTo = (delta) => setCurrentIndex(prev => (prev + delta + count) % count);

  const handleTouchStart = (e) => {
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
    setPaused(true);
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    setPaused(false);
    if (!start || count < 2) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) goTo(dx < 0 ? 1 : -1);
  };

  const current = featuredList[currentIndex] || featuredList[0];
  const metaParts = [current.type === 'tv' ? 'TV Series' : 'Movie', current.year, current.runtime].filter(Boolean);

  return (
    <section
      ref={heroRef}
      className="hero-container"
      aria-label="Featured titles"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => { touchStartRef.current = null; setPaused(false); }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <img
        key={current.key}
        src={current.backdrop || current.poster}
        alt=""
        className={`hero-backdrop-img ${current.backdrop ? '' : 'is-poster'}`}
        fetchPriority="high"
        decoding="async"
        draggable={false}
      />
      <div className="hero-gradient-overlay" />

      {count > 1 && (
        <>
          <button type="button" className="hero-arrow prev" onClick={() => goTo(-1)} aria-label="Previous featured title">
            <ChevronLeft size={20} />
          </button>
          <button type="button" className="hero-arrow next" onClick={() => goTo(1)} aria-label="Next featured title">
            <ChevronRight size={20} />
          </button>
        </>
      )}

      <div className="hero-content" key={current.key}>
        <div className="hero-meta-badges">
          <span className="badge badge-brand">
            <Sparkles size={11} />
            Trending #{currentIndex + 1}
          </span>
          {current.rating && (
            <span className="badge badge-score">
              <Star size={11} fill="currentColor" />
              {current.rating}
            </span>
          )}
          <span className="hero-meta-inline">{metaParts.join(' · ')}</span>
        </div>

        <h1 className="hero-title">{current.title}</h1>
        {current.description && <p className="hero-synopsis">{current.description}</p>}

        {current.genres?.length > 0 && (
          <div className="hero-genres hide-on-mobile">
            {current.genres.slice(0, 4).map(genre => (
              <span key={genre} className="hero-genre-chip">{genre}</span>
            ))}
          </div>
        )}

        <div className="hero-actions">
          <button type="button" className="btn-primary" onClick={() => onWatch(current)}>
            <Play size={17} fill="currentColor" />
            <span>Watch Now</span>
          </button>
          <button type="button" className="btn-secondary" onClick={() => onViewDetails(current)}>
            <Info size={17} />
            <span>More Info</span>
          </button>
        </div>

        {count > 1 && (
          <div className="hero-dots" role="tablist" aria-label="Featured titles">
            {featuredList.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={idx === currentIndex}
                aria-label={`Show featured title ${idx + 1}`}
                className={`hero-dot ${idx === currentIndex ? 'active' : ''} ${paused ? 'is-paused' : ''}`}
                onClick={() => setCurrentIndex(idx)}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
