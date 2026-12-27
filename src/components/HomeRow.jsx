import React, { useEffect, useRef, useState } from 'react';
import { isReturning } from '../services/router';
import { whenIdleUpdate } from '../services/idle';

// Rows on or near the screen when home was last open, so Back has them ready on the first frame
const nearby = new Set();

/** Keeps its space until its row is built: when idle, or at once if it comes near the screen. */
export default function HomeRow({ id, eager = false, children }) {
  const [built, setBuilt] = useState(() => eager || (isReturning() && nearby.has(id)));
  const ref = useRef(null);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setBuilt(true);
      return undefined;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) {
        nearby.delete(id);
        return;
      }
      nearby.add(id);
      setBuilt(true);
    }, { rootMargin: '500px 0px' });
    observer.observe(ref.current);
    const cancel = whenIdleUpdate(() => setBuilt(true));
    return () => { observer.disconnect(); cancel(); };
  }, [id]);

  return <div ref={ref} className={`home-row ${built ? '' : 'is-waiting'}`}>{built && children}</div>;
}
