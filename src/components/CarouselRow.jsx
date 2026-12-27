import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { currentEntry, isReturning } from '../services/router';
import { whenIdleUpdate } from '../services/idle';

// How far each row was scrolled, per page visit: Back returns to the same cards
const positions = new Map();

// The cards that fit on the screen come first, the rest while the app is idle
const firstCards = () => Math.ceil(window.innerWidth / 125) + 2;

/** Horizontal carousel with desktop scroll arrows that appear only when there is more to see. */
export default function CarouselRow({ children, className = '', label = 'Title list' }) {
  const rowRef = useRef(null);
  const [placeId] = useState(() => `${currentEntry()}|${label}`);
  const [limit, setLimit] = useState(() => (isReturning() && positions.get(placeId) ? Infinity : firstCards()));
  const count = Array.isArray(children) ? children.length : 0;
  const partial = count > limit;
  const showAll = useCallback(() => setLimit(Infinity), []);
  useEffect(() => (partial ? whenIdleUpdate(showAll) : undefined), [partial, showAll]);
  const [scrollState, setScrollState] = useState({ left: false, right: false });

  const updateScrollState = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const left = el.scrollLeft > 8;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 8;
    setScrollState(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useLayoutEffect(() => {
    const left = isReturning() && positions.get(placeId);
    if (left) rowRef.current.scrollLeft = left;
    else positions.delete(placeId);
  }, [placeId]);

  // More cards can arrive without the row itself changing size
  useEffect(updateScrollState, [children, partial, updateScrollState]);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    // Measure at most once per frame while scrolling
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        positions.set(placeId, el.scrollLeft);
        updateScrollState();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onScroll) : null;
    ro?.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      ro?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [placeId, updateScrollState]);

  const scrollBy = (dir) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.8), behavior: 'smooth' });
  };

  return (
    <div className="carousel-wrap" role="group" aria-label={label} onPointerDown={partial ? showAll : undefined}>
      {scrollState.left && (
        <button type="button" className="carousel-arrow prev" onClick={() => scrollBy(-1)} aria-label="Scroll left">
          <ChevronLeft size={24} />
        </button>
      )}
      <div ref={rowRef} className={`carousel-row ${className}`}>
        {partial ? children.slice(0, limit) : children}
      </div>
      {scrollState.right && (
        <button type="button" className="carousel-arrow next" onClick={() => scrollBy(1)} aria-label="Scroll right">
          <ChevronRight size={24} />
        </button>
      )}
    </div>
  );
}

/** Shimmer placeholders matching horizontal poster carousels. */
export function CardRowSkeleton({ count = 10, wide = false }) {
  return (
    <div className="carousel-row" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`skeleton ${wide ? 'skeleton-wide-card' : 'skeleton-card'}`} />
      ))}
    </div>
  );
}

/** Shimmer placeholders matching multi-column grid views. */
export function CardGridSkeleton({ count = 18 }) {
  return (
    <div className="title-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton skeleton-grid-card" />
      ))}
    </div>
  );
}
