import { getDetails } from './api';

// Fetches a title's details when it looks like it is about to be opened, so its page is
// complete as soon as it appears. Only the latest hint counts.
let timer = null;

/** `delay`: how long the pointer or the remote has to rest on the card first. */
export function hintTitle(item, delay = 0) {
  clearTimeout(timer);
  if (!item?.imdbId) return;
  timer = setTimeout(() => { getDetails(item, { persist: false }).catch(() => {}); }, delay);
}

export const cancelHint = () => clearTimeout(timer);
