import { queryIsTv } from './native';
import { onRouteChange } from './router';

// TV (10-foot) mode: detection plus D-pad spatial navigation. The flag is resolved once,
// before the app renders, so components can read it synchronously.
let tv = false;
// Until the first key press, focus follows the best default as content loads in
let userHasNavigated = false;

export const isTv = () => tv;

const FOCUSABLE = 'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
// Overlays that trap focus while open. The last match in the document is the topmost.
const OVERLAYS = '.modal-backdrop, .tv-player-panel';
// Where focus should land first, in priority order
const PREFERRED = ['[data-tv-autofocus]', '.episode-row.active', '.btn-primary', '.tv-card', '.card-link'];
// Persistent navigation: never the default target
const CHROME = '.tv-rail';
// Last focused element outside the side rail, restored when leaving the rail
let lastContent = null;

// Pages are re-created when you come back to them, so remember which card was focused on each
// (cards carry data-focus-id) and put focus back there after Back.
const focusMemory = new Map(); // address -> data-focus-id
let pendingRestore = null;
let pendingTimer = null;
const RESTORE_WINDOW_MS = 5000;
const REFRESH_MS = 50;
const pageKey = () => window.location.hash || '#/';

const ARROWS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

function getScope() {
  const overlays = document.querySelectorAll(OVERLAYS);
  return overlays.length ? overlays[overlays.length - 1] : document.body;
}

function isVisible(el) {
  if (el.disabled || el.closest('[aria-hidden="true"]')) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return false;
  const style = getComputedStyle(el);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

const focusables = (scope) => [...scope.querySelectorAll(FOCUSABLE)].filter(isVisible);
const firstVisible = (scope, selector) => {
  for (const el of scope.querySelectorAll(selector)) if (!el.closest(CHROME) && isVisible(el)) return el;
  return null;
};

// A held button repeats faster than a TV can animate: skip some repeats, and jump instead of
// starting a new smooth scroll on top of the last one
const REPEAT_MS = 90;
let lastMove = 0;
let repeating = false;
export const isRepeating = () => repeating;

// Rows of cards (data-tv-row) remember the card that was focused in them
const lastInRow = new WeakMap();

function focusElement(el) {
  if (!el) return;
  el.focus({ preventScroll: true });
  if (!el.closest(CHROME)) lastContent = el;
  const row = el.closest('[data-tv-row]');
  if (row) lastInRow.set(row, el);
  if (el.dataset?.focusId) focusMemory.set(pageKey(), el.dataset.focusId);
  // Rows that position themselves (TV home) and the fixed rail need no page scrolling
  if (el.matches('[data-tv-managed-scroll]') || el.closest('.tv-rail')) return;
  // Keep the focused item comfortably on screen. Anything on the first screen scrolls back
  // to the top so headings above it stay visible.
  const absoluteBottom = el.getBoundingClientRect().bottom + window.scrollY;
  const onFirstScreen = absoluteBottom < window.innerHeight && !el.closest(OVERLAYS);
  el.scrollIntoView({ block: onFirstScreen ? 'nearest' : 'center', inline: 'nearest', behavior: repeating ? 'auto' : 'smooth' });
  if (onFirstScreen && window.scrollY > 0) window.scrollTo({ top: 0, behavior: repeating ? 'auto' : 'smooth' });
}

// `allowRail`: only when the user pressed a key. While a page is still loading it has nothing
// to focus yet, and jumping to the rail would open it over the page.
function focusDefault(scope, allowRail = false) {
  for (const selector of [...PREFERRED, FOCUSABLE]) {
    const match = firstVisible(scope, selector);
    if (match) return focusElement(match);
  }
  return focusElement(allowRail ? focusables(scope)[0] : null);
}

/**
 * Next card inside a row or poster grid, found from the order of the cards. Much cheaper than
 * measuring everything on the page. Null: nothing that way, undefined: not in a row or grid.
 */
function nextCard(current, dir) {
  const step = dir === 'left' || dir === 'up' ? 'previousElementSibling' : 'nextElementSibling';
  let row = current.closest('[data-tv-row]');
  if (row) {
    if (dir === 'left' || dir === 'right') {
      const card = current[step];
      return card?.matches('button') ? card : null;
    }
    while ((row = row[step])) {
      const last = lastInRow.get(row);
      const card = last?.isConnected ? last : row.querySelector('button');
      if (card) return card;
    }
    return null;
  }

  const cell = current.closest('.title-grid > *');
  if (!cell || !current.matches('.card-link')) return undefined;
  const cardIn = (el) => el?.querySelector('.card-link');
  if (dir === 'left' || dir === 'right') {
    const next = cell[step];
    return next && next.offsetTop === cell.offsetTop ? cardIn(next) : null;
  }
  let next = cell[step];
  while (next && next.offsetTop === cell.offsetTop) next = next[step];
  if (!next) return undefined; // leaving the grid
  const top = next.offsetTop;
  let best = next;
  for (; next && next.offsetTop === top; next = next[step]) {
    if (Math.abs(next.offsetLeft - cell.offsetLeft) < Math.abs(best.offsetLeft - cell.offsetLeft)) best = next;
  }
  return cardIn(best);
}

// Distance from `from` to `to` in a direction; null if `to` does not lie that way
function score(from, to, dir) {
  const horizontal = dir === 'left' || dir === 'right';
  const fc = { x: from.left + from.width / 2, y: from.top + from.height / 2 };
  const tc = { x: to.left + to.width / 2, y: to.top + to.height / 2 };
  const ahead =
    dir === 'left' ? tc.x < fc.x - 1 :
    dir === 'right' ? tc.x > fc.x + 1 :
    dir === 'up' ? to.bottom <= from.top + from.height / 2 :
    to.top >= from.bottom - from.height / 2;
  if (!ahead) return null;

  const primary = Math.max(0,
    dir === 'left' ? from.left - to.right :
    dir === 'right' ? to.left - from.right :
    dir === 'up' ? from.top - to.bottom :
    to.top - from.bottom);
  // Gap on the other axis: zero when the two elements share a row / column
  const gap = horizontal
    ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
    : Math.max(0, to.left - from.right, from.left - to.right);
  // Left/right never jump to another row
  if (horizontal && gap > 0) return null;
  const offset = horizontal ? Math.abs(tc.y - fc.y) : Math.abs(tc.x - fc.x);
  return primary + gap * 3 + offset * 0.2;
}

function move(dir) {
  const scope = getScope();
  const current = document.activeElement;
  if (!current || current === document.body || !scope.contains(current)) {
    focusDefault(scope, true);
    return;
  }

  const inRail = Boolean(current.closest('.tv-rail'));
  if (inRail && dir === 'right') {
    if (lastContent?.isConnected && isVisible(lastContent)) focusElement(lastContent);
    else focusDefault(scope);
    return;
  }
  if (inRail && dir === 'left') return;

  const card = scope === document.body ? nextCard(current, dir) : undefined;
  if (card) {
    focusElement(card);
    return;
  }

  const from = current.getBoundingClientRect();
  const ranked = [];
  for (const el of card === null ? [] : scope.querySelectorAll(FOCUSABLE)) {
    // Skip itself, its ancestors, and controls nested inside the focused card
    if (el === current || el.contains(current) || current.contains(el)) continue;
    // The rail is entered with Left from the edge of the content, never by up/down
    if (Boolean(el.closest('.tv-rail')) !== inRail) continue;
    const s = score(from, el.getBoundingClientRect(), dir);
    if (s !== null) ranked.push([s, el]);
  }
  // Checking styles is the expensive part, so only do it until one passes
  const best = ranked.sort((a, b) => a[0] - b[0]).find(([, el]) => isVisible(el))?.[1];

  if (best) focusElement(best);
  else if (dir === 'left' && !inRail && scope === document.body) {
    lastContent = current;
    focusElement(document.querySelector('.tv-rail-item.active') || document.querySelector('.tv-rail-item'));
  } else if (card !== null && (dir === 'up' || dir === 'down')) {
    window.scrollBy({ top: dir === 'up' ? -240 : 240, behavior: 'smooth' });
  }
}

function onKeyDown(event) {
  if (event.defaultPrevented) return;
  const dir = ARROWS[event.key];
  const el = document.activeElement;
  if (dir || event.key === 'Enter') userHasNavigated = true;
  if (dir) pendingRestore = null; // the user has taken over
  if (!dir) return;
  // Let left/right move the caret inside text fields until it reaches an end
  if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && (dir === 'left' || dir === 'right')) {
    const atEdge = dir === 'left' ? el.selectionStart === 0 : el.selectionEnd === el.value.length;
    if (!atEdge) return;
  }
  event.preventDefault();
  repeating = event.repeat;
  if (repeating && event.timeStamp - lastMove < REPEAT_MS) return;
  lastMove = event.timeStamp;
  move(dir);
}

// Screens and dialogs change underneath the remote; make sure something stays focused
function watchDom() {
  let timer = null;
  const refresh = () => {
    timer = null;
    const scope = getScope();
    const el = document.activeElement;
    // Back from another page: return to the card that was focused when leaving
    if (pendingRestore && scope === document.body) {
      const wanted = document.querySelector('[data-focus-id="' + CSS.escape(pendingRestore) + '"]');
      if (wanted && isVisible(wanted)) {
        pendingRestore = null;
        if (el !== wanted) focusElement(wanted);
        return;
      }
    }
    // The embedded player holds focus while it is being driven by the remote
    if (el?.tagName === 'IFRAME' && scope.contains(el)) return;
    const lost = !el || el === document.body || !scope.contains(el);
    if (lost || !userHasNavigated) focusDefault(scope);
  };
  new MutationObserver(() => {
    if (!timer) timer = setTimeout(refresh, REFRESH_MS);
  }).observe(document.body, { childList: true, subtree: true });
  refresh();
}

export async function initTv() {
  // ?tv=1 previews TV mode in a desktop browser
  const forced = new URLSearchParams(window.location.search).get('tv') === '1';
  const detected = await Promise.race([
    queryIsTv(),
    new Promise(resolve => setTimeout(() => resolve(false), 1500)),
  ]);
  tv = forced || detected;
  if (!tv) return;
  document.documentElement.classList.add('tv-mode');
  window.addEventListener('keydown', onKeyDown);
  onRouteChange((type) => {
    clearTimeout(pendingTimer);
    pendingRestore = type === 'pop' ? (focusMemory.get(pageKey()) || null) : null;
    if (pendingRestore) pendingTimer = setTimeout(() => { pendingRestore = null; }, RESTORE_WINDOW_MS);
  });
  watchDom();
}
