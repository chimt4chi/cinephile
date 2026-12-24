// The Windows app's bridge (electron/preload.cjs). Undefined in browsers and on Android.
export const desktop = globalThis.cinephileDesktop;
export const isDesktopApp = Boolean(desktop);
