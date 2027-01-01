import { isSignedIn, post } from './account';
import { setStreamStop } from './streamStop';

// Tells the server, once a minute while Cinephile is on screen, that it is open and what is
// playing. The answer says whether videos may be played.

const EVERY_MS = 60000;
// Pausing and skipping around quickly is one report, not many
const SETTLE_MS = 3000;

let watching = null;
let timer = null;

const sameVideo = (a, b) => Boolean(a && b) && a.key === b.key && a.season === b.season && a.episode === b.episode;

function send() {
  clearTimeout(timer);
  timer = setTimeout(send, EVERY_MS);
  // A phone or TV in the background isn't watching
  if (document.hidden || !isSignedIn()) return;
  post('activity', { watching }).then(({ stop }) => setStreamStop(stop)).catch(() => {});
}

/**
 * What the player is showing, or null when it closes. Anything left out (position, playing)
 * stays as it was while it is the same video.
 */
export function reportWatching(next) {
  const before = watching;
  if (!next) watching = null;
  else {
    const known = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined));
    const kept = sameVideo(before, next) ? before : { position: 0, duration: 0, playing: false };
    watching = { ...kept, ...known };
  }
  const changed = !sameVideo(before, watching) || before.title !== watching.title || before.playing !== watching.playing;
  if (timer === null || !changed || (!before && !watching)) return;
  clearTimeout(timer);
  timer = setTimeout(send, SETTLE_MS);
}

/** Starts reporting; returns a function that stops it. */
export function startActivity() {
  const onVisible = () => { if (!document.hidden) send(); };
  document.addEventListener('visibilitychange', onVisible);
  send();
  return () => {
    clearTimeout(timer);
    timer = null;
    document.removeEventListener('visibilitychange', onVisible);
  };
}
