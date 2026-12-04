import React, { useRef, useState, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Horizontal carousel with desktop scroll arrows that appear only when there is more to see. */
export default function CarouselRow({ children, className = '', label = 'Title list' }) {
  const rowRef = useRef(null);
  const [scrollState, setScrollState] = useState({ left: false, right: false });

  const updateScrollState = useCallback(() => {
    const el = rowRef.current;
    if (!el) return;
    const left = el.scrollLeft > 8;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 8;
    setScrollState(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return undefined;
    updateScrollState();
    // Measure at most once per frame while scrolling
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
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
  }, [children, updateScrollState]);

  const scrollBy = (dir) => {
    const el = rowRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(280, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <div className="carousel-wrap" role="region" aria-label={label}>
      {scrollState.left && (
        <button type="button" className="carousel-arrow prev" onClick={() => scrollBy(-1)} aria-label="Scroll left">
          <ChevronLeft size={18} />
        </button>
      )}
      <div ref={rowRef} className={`carousel-row ${className}`}>
        {children}
      </div>
      {scrollState.right && (
        <button type="button" className="carousel-arrow next" onClick={() => scrollBy(1)} aria-label="Scroll right">
          <ChevronRight size={18} />
        </button>
      )}
    </div>
  );
}

/** Shimmer placeholders matching horizontal poster carousels. */
export function CardRowSkeleton({ count = 7, wide = false }) {
  return (
    <div className="carousel-row" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={`skeleton ${wide ? 'skeleton-wide-card' : 'skeleton-card'}`} />
      ))}
    </div>
  );
}

/** Shimmer placeholders matching multi-column grid views. */
export function CardGridSkeleton({ count = 12 }) {
  return (
    <div className="title-grid" aria-hidden="true">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton skeleton-grid-card" />
      ))}
    </div>
  );
}
