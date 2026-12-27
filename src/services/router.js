import { useMemo, useSyncExternalStore } from 'react';
import { parseRoute, buildHash } from './routes';

// History API wrapper. Each entry carries its position ({ idx }) so the app knows whether
// "back" stays inside Cinephile (idx > 0) or would leave it. Scroll positions are kept per
// entry, so Back lands where the user was.

const listeners = new Set();
const scrollPositions = new Map(); // history idx -> scrollY
const SCROLL_WAIT_MS = 2000;

let navType = 'load'; // load | push | replace | pop
let lastIdx = 0;

export const currentEntry = () => currentIdx();
const currentIdx = () => window.history.state?.idx ?? 0;
const normalisedHash = () => buildHash(parseRoute(window.location.hash));
const emit = () => listeners.forEach(l => l());

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

if (typeof window !== 'undefined') {
  // We restore scroll ourselves: content loads asynchronously, so the browser would be too early
  window.history.scrollRestoration = 'manual';
  if (window.history.state?.idx == null) {
    window.history.replaceState({ ...(window.history.state || {}), idx: 0 }, '');
  }
  lastIdx = currentIdx();
  window.addEventListener('popstate', () => {
    scrollPositions.set(lastIdx, window.scrollY); // the page being left
    if (window.history.state?.idx == null) {
      // Not one of our entries: the address was edited by hand, so it is a new page
      window.history.replaceState({ idx: lastIdx + 1 }, '');
      navType = 'push';
    } else {
      navType = 'pop';
    }
    lastIdx = currentIdx();
    emit();
  });
}

/** Goes to a route. Returns false if already there. */
export function navigate(route, { replace = false } = {}) {
  const target = buildHash(route);
  if (target === normalisedHash()) return false;
  const idx = currentIdx();
  scrollPositions.set(idx, window.scrollY);
  if (replace) window.history.replaceState({ idx }, '', target);
  else window.history.pushState({ idx: idx + 1 }, '', target);
  lastIdx = currentIdx();
  navType = replace ? 'replace' : 'push';
  emit();
  return true;
}

/** True when going back stays inside the app. */
export const canGoBack = () => currentIdx() > 0;

/** Back one step inside the app, or to `fallback` when this is the first screen opened. */
export function goBack(fallback = { name: 'home' }) {
  if (canGoBack()) window.history.back();
  else navigate(fallback, { replace: true });
}

/** True when the current page was reached with Back or Forward. */
export const isReturning = () => navType === 'pop';

/** Subscribe to route changes; the callback gets the navigation type. */
export function onRouteChange(callback) {
  return subscribe(() => callback(navType));
}

/**
 * Scrolls for the entry that was just navigated to: top for new pages, the saved position when
 * returning (waiting for the page to grow tall enough if its content is still loading).
 */
export function applyNavigationScroll() {
  if (navType === 'replace') return;
  const y = navType === 'pop' ? (scrollPositions.get(currentIdx()) ?? 0) : 0;
  if (y <= 0) {
    window.scrollTo(0, 0);
    return;
  }
  const started = performance.now();
  const step = () => {
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room >= y || performance.now() - started > SCROLL_WAIT_MS) {
      window.scrollTo(0, Math.min(y, Math.max(0, room)));
    } else {
      requestAnimationFrame(step);
    }
  };
  step();
}

const snapshot = () => `${currentIdx()}|${window.location.hash}`;

/** { route, idx, hash } for the current address. idx changes on push/back, not on replace. */
export function useRoute() {
  const snap = useSyncExternalStore(subscribe, snapshot, () => '0|');
  return useMemo(() => {
    const [idx, ...rest] = snap.split('|');
    const route = parseRoute(rest.join('|'));
    return { route, idx: Number(idx), hash: buildHash(route) };
  }, [snap]);
}
