import { Capacitor, registerPlugin } from '@capacitor/core';

// Custom Android plugin (CinephileNativePlugin.java). Every call is a no-op on the web.
const CinephileNative = registerPlugin('CinephileNative');

export const isNativeApp = Capacitor.isNativePlatform();

const call = (fn) => (isNativeApp ? fn().catch(() => {}) : Promise.resolve());

/** True on Android TV / Google TV. Always false on the web. */
export function queryIsTv() {
  if (!isNativeApp) return Promise.resolve(false);
  return CinephileNative.getDeviceInfo().then(r => Boolean(r?.isTv)).catch(() => false);
}

/** Keeps the screen on while the player is open. */
export const setKeepAwake = (enabled) => call(() => CinephileNative.setKeepAwake({ enabled }));

/**
 * TV: while enabled, the remote drives the embedded player (OK = play/pause, left/right = seek)
 * and Up/Down/Menu arrive as "remoteKey" events. `el` is the player element to aim taps at.
 */
export function setRemoteMode(enabled, el = null) {
  let x = 0;
  let y = 0;
  if (el) {
    const r = el.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    x = (r.left + r.width / 2) * dpr;
    y = (r.top + r.height / 2) * dpr;
  }
  return call(() => CinephileNative.setRemoteMode({ enabled, x, y }));
}

/** Gives the embedded player keyboard focus so the remote reaches it. */
export const engagePlayer = () => call(() => CinephileNative.engagePlayer());

/** While enabled, every direction and OK arrive as "remoteKey" events, for the player's buttons. */
export const setPlayerControls = (enabled) => call(() => CinephileNative.setPlayerControls({ enabled }));

/** Subscribes to remote buttons: 'up' | 'down' | 'left' | 'right' | 'ok' | 'menu' | 'next' | 'previous'. */
export function onRemoteKey(handler) {
  if (!isNativeApp) return () => {};
  const pending = CinephileNative.addListener('remoteKey', (e) => handler(e?.key));
  return () => { pending.then(h => h.remove()).catch(() => {}); };
}
