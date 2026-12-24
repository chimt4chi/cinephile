// Pure rules for what the desktop window may load or open. No Electron APIs, so tests can run it.
import path from 'node:path';
import { GITHUB_REPO } from '../src/services/updateCheck.js';

export const APP_SCHEME = 'app';
export const APP_ORIGIN = 'app://cinephile';

export function isAppUrl(url) {
  try {
    const { protocol, host } = new URL(url);
    return protocol === `${APP_SCHEME}:` && host === 'cinephile';
  } catch {
    return false;
  }
}

/** Only this project's GitHub pages may open in the user's browser; everything else is an ad. */
export function isExternalAllowed(url) {
  try {
    const { protocol, host, pathname } = new URL(url);
    return protocol === 'https:' && host === 'github.com'
      && (pathname === `/${GITHUB_REPO}` || pathname.startsWith(`/${GITHUB_REPO}/`));
  } catch {
    return false;
  }
}

/** The file in `root` an app:// address points at, or null if it is outside it. */
export function resolveAppFile(root, url) {
  if (!isAppUrl(url)) return null;
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
  return file.startsWith(path.resolve(root) + path.sep) ? file : null;
}
