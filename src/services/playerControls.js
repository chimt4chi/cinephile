// Talks to public/player-frame.js, which the apps add inside the embedded player so the
// remote can use the player's own buttons (subtitles, quality, speed...).

/** True if `target` is `frame` or nested anywhere inside it. Works across origins. */
export function isInsideFrame(frame, target, depth = 0) {
  if (!frame || !target) return false;
  if (frame === target) return true;
  if (depth > 4) return false;
  for (let i = 0; i < frame.length; i++) {
    if (isInsideFrame(frame[i], target, depth + 1)) return true;
  }
  return false;
}

/** 'ready' | 'open' | 'closed' from the player, or null for any other message. */
export function playerControlsState(event, frame) {
  const msg = event.data;
  if (!msg || msg.type !== 'CINEPHILE_PLAYER' || !isInsideFrame(frame, event.source)) return null;
  return ['ready', 'open', 'closed'].includes(msg.state) ? msg.state : null;
}

/** Which layout the player should use: 'tv', 'touch' (phones and tablets) or null for its own. */
export function playerLayout(tvMode) {
  if (tvMode) return 'tv';
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches ? 'touch' : null;
}

/** key: tv | touch (see playerLayout) | open | subtitles | quality | up | down | left | right | ok | back */
export function sendPlayerKey(target, key) {
  target?.postMessage({ type: 'CINEPHILE_REMOTE', key }, '*');
}
