import { useEffect, useState } from 'react';
import { onCacheRefresh } from './api';

// What each `key` showed last, so a page you return to is complete on its first frame
const shown = new Map();
const MAX_SHOWN = 60;

const sameList = (a, b) => Array.isArray(a) && Array.isArray(b)
  && a.length === b.length && a.every((item, i) => item === b[i] || (item?.key && item.key === b[i]?.key));

/**
 * Runs `load` whenever `key` changes and tracks { data, loading, error }. Results seen earlier
 * under the same key are there immediately, and are updated if newer data arrives. While a new
 * key loads, the previous data stays visible.
 */
export function useAsync(load, key) {
  const [state, setState] = useState(() => ({ key, data: shown.get(key) ?? null, loading: !shown.has(key), error: null }));

  useEffect(() => {
    let active = true;
    const run = () => Promise.resolve()
      .then(load)
      .then(data => {
        if (!active) return;
        const previous = shown.get(key);
        const next = sameList(previous, data) ? previous : data;
        shown.delete(key);
        shown.set(key, next);
        if (shown.size > MAX_SHOWN) shown.delete(shown.keys().next().value);
        setState(prev => (prev.key === key && prev.data === next && !prev.loading && !prev.error
          ? prev : { key, data: next, loading: false, error: null }));
      })
      .catch(error => { if (active) setState(prev => ({ ...prev, key, loading: false, error })); });
    run();
    const stop = onCacheRefresh(run);
    return () => { active = false; stop(); };
  }, [key]); // `load` is intentionally excluded: callers pass inline functions

  if (state.key === key) return state;
  return shown.has(key)
    ? { data: shown.get(key), loading: false, error: null }
    : { data: state.data, loading: true, error: null };
}
