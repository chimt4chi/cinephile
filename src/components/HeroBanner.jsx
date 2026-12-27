import React, { useState, useEffect, useRef } from 'react';
import { Play, Info, Star } from 'lucide-react';
import RouteLink from './RouteLink';
import TitleLogo from './TitleLogo';
import Artwork from './Artwork';
import Backdrop from './Backdrop';
import { smallBackdrop } from '../services/api';
import { titleRoute } from '../services/routes';

const AUTOPLAY_MS = 9000;
const SWIPE_MIN_PX = 50;

/** Full-bleed featured titles. The thumbnails (dots on phones) pick one directly. */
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

  // Auto-advance, downloading the next backdrop ahead of time
  useEffect(() => {
    if (count < 2) return undefined;
    const next = featuredList[(currentIndex + 1) % count];
    if (next?.backdrop) {
      const img = new Image();
      img.src = next.backdrop;
    }
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (paused || !onScreen || still) return undefined;
    const timer = setTimeout(() => setCurrentIndex(prev => (prev + 1) % count), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [count, currentIndex, paused, onScreen, featuredList]);

  if (!count) return null;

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
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5) {
      setCurrentIndex(prev => (prev + (dx < 0 ? 1 : -1) + count) % count);
    }
  };

  const current = featuredList[currentIndex] || featuredList[0];
  const meta = [current.type === 'tv' ? 'Series' : 'Movie', current.year, current.runtime, ...(current.genres || []).slice(0, 2)].filter(Boolean);

  return (
    <section
      ref={heroRef}
      className="hero on-screen"
      aria-label="Featured"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={() => { touchStartRef.current = null; setPaused(false); }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="screen-art">
        <Backdrop sources={[current.backdrop, current.poster]} />
      </div>

      <div className="hero-inner">
        <div className="hero-content" key={current.key}>
          <TitleLogo item={current} as="h1" />
          <p className="meta-line">
            {current.rating && <span className="score"><Star size={14} fill="currentColor" aria-hidden="true" />{current.rating}</span>}
            {meta.map(m => <span key={m}>{m}</span>)}
          </p>
          {current.description && <p className="hero-synopsis">{current.description}</p>}
          <div className="action-row">
            <button type="button" className="btn-primary" onClick={() => onWatch(current)}>
              <Play size={18} fill="currentColor" />
              <span>Play</span>
            </button>
            <RouteLink to={titleRoute(current)} onNavigate={() => onViewDetails(current)} className="btn-secondary">
              <Info size={18} />
              <span>Details</span>
            </RouteLink>
          </div>
        </div>

        {count > 1 && (
          <div className="hero-picker" role="group" aria-label="Choose a featured title">
            {featuredList.map((item, idx) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={idx === currentIndex}
                aria-label={item.title}
                title={item.title}
                className={`hero-pick ${idx === currentIndex ? 'active' : ''}`}
                onClick={() => setCurrentIndex(idx)}
              >
                <Artwork sources={[smallBackdrop(item.backdrop), item.poster]} label={item.title} />
                {idx === currentIndex && <span className={`hero-pick-timer ${paused || !onScreen ? 'is-paused' : ''}`} style={{ animationDuration: `${AUTOPLAY_MS}ms` }} aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
