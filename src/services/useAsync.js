import { useEffect, useState } from 'react';

/**
 * Runs `load` whenever `deps` change and tracks { data, loading, error }.
 * Results from superseded runs are ignored. Previous data stays visible while reloading.
 */
export function useAsync(load, deps) {
  const [state, setState] = useState({ data: null, loading: true, error: null });

  useEffect(() => {
    let active = true;
    setState(prev => ({ ...prev, loading: true, error: null }));
    Promise.resolve()
      .then(load)
      .then(data => { if (active) setState({ data, loading: false, error: null }); })
      .catch(error => { if (active) setState(prev => ({ ...prev, loading: false, error })); });
    return () => { active = false; };
  }, deps); // `load` is intentionally excluded: callers pass inline functions

  return state;
}
