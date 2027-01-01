import { Capacitor, CapacitorHttp, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { APK_ASSET_NAME, WINDOWS_ASSET_NAME, loadRelease, parseRelease, formatBytes, nextSilentTry, shouldAutoCheck } from './updateCheck';
import { desktop, isDesktopApp } from './desktop';

// Native side: OtaUpdaterPlugin.java
const OtaUpdater = registerPlugin('OtaUpdater');
const isNative = Capacitor.isNativePlatform();
// Apps that can replace themselves; the website is always current
export const canSelfUpdate = isNative || isDesktopApp;

// eslint-disable-next-line no-undef
export const CURRENT_APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

const KEYS = {
  LAST_CHECK: 'cinephile_ota_last_check',
  DISMISSED_VERSION: 'cinephile_ota_dismissed_version',
  DISMISSED_AT: 'cinephile_ota_dismissed_at',
  SILENT_TRIES: 'cinephile_ota_silent_tries',
};
const DISMISS_FOR_MS = 24 * 60 * 60 * 1000;

const readNumber = (key) => parseInt(localStorage.getItem(key) || '0', 10) || 0;

/** The version actually installed (the APK's versionName), falling back to the web build's. */
export async function getInstalledVersion() {
  if (!isNative) return CURRENT_APP_VERSION;
  try {
    const info = await CapApp.getInfo();
    return info?.version || CURRENT_APP_VERSION;
  } catch {
    return CURRENT_APP_VERSION;
  }
}

/** GET that Android makes outside the page, where redirects to other sites are allowed. */
async function getJson(url) {
  if (!isNative) {
    const res = await fetch(url);
    return { status: res.status, data: res.ok ? await res.json() : null };
  }
  const { status, data } = await CapacitorHttp.get({ url, connectTimeout: 12000, readTimeout: 12000 });
  return { status, data: status === 200 && typeof data === 'string' ? JSON.parse(data) : data };
}

/**
 * Asks GitHub for the latest release. Updates only apply to the installed apps; the web build
 * is always current. Returns null when there is nothing to show (web, throttled, offline, no
 * file for this platform).
 * `launch`: the app has just been opened, so check however recent the last one was.
 * With `force`, ignores throttling and dismissals and throws on network errors.
 */
export async function checkForAppUpdate({ force = false, launch = false } = {}) {
  if (!canSelfUpdate && !force) return null;
  const now = Date.now();
  if (!force && !shouldAutoCheck({ launch, lastCheck: readNumber(KEYS.LAST_CHECK), now })) return null;

  let release;
  try {
    release = isDesktopApp ? await desktop.latestRelease() : await loadRelease(getJson);
    if (!release) return null; // no releases yet
  } catch (error) {
    if (force) throw error;
    return null;
  }
  localStorage.setItem(KEYS.LAST_CHECK, String(now));

  const info = parseRelease(release, await getInstalledVersion(), isDesktopApp ? WINDOWS_ASSET_NAME : APK_ASSET_NAME);
  if (!info) return null;
  const dismissed = localStorage.getItem(KEYS.DISMISSED_VERSION) === info.latestVersion
    && now - readNumber(KEYS.DISMISSED_AT) < DISMISS_FOR_MS;
  return { ...info, isNative, isDesktop: isDesktopApp, isDismissed: !force && dismissed };
}

export function dismissUpdateForNow(version) {
  localStorage.setItem(KEYS.DISMISSED_VERSION, version);
  localStorage.setItem(KEYS.DISMISSED_AT, String(Date.now()));
}

export async function checkInstallPermission() {
  if (!isNative) return true;
  try {
    const res = await OtaUpdater.checkInstallPermission();
    return Boolean(res?.granted);
  } catch {
    return true;
  }
}

export async function openInstallSettings() {
  if (!isNative) return;
  await OtaUpdater.openInstallSettings().catch(() => {});
}

let preparing = null; // { version, done: Promise<boolean> }

async function prepare(update) {
  try {
    const next = nextSilentTry(JSON.parse(localStorage.getItem(KEYS.SILENT_TRIES)), update.latestVersion);
    if (!next) return false;
    const ready = isDesktopApp
      ? await desktop.prepareUpdate()
      : (await OtaUpdater.prepareSilentUpdate({ url: update.downloadUrl, sha256: update.sha256 })).ready;
    if (ready) localStorage.setItem(KEYS.SILENT_TRIES, JSON.stringify(next));
    return Boolean(ready);
  } catch (error) {
    console.warn('Background update failed:', error);
    return false;
  }
}

/**
 * Fetches the update in the background. It installs itself when the app is closed (Windows) or
 * left (Android 12 and newer). Resolves to false when the person has to be asked instead.
 */
export function updateSilently(update) {
  if (!isDesktopApp && !isNative) return Promise.resolve(false);
  if (preparing?.version !== update.latestVersion) {
    const mine = { version: update.latestVersion, done: prepare(update) };
    preparing = mine;
    // Android may have been unable to install it: the next check looks again
    if (isNative) mine.done.then(() => { if (preparing === mine) preparing = null; });
  }
  return preparing.done;
}

/**
 * Downloads and verifies the update. Android then opens the system installer; on Windows the
 * user restarts the app when ready (installDownloadedUpdate).
 * `onProgress` receives { status, progress, downloaded, total, speed, error }.
 */
export async function downloadAndInstall(update, onProgress) {
  // Only one download at a time
  const ready = await preparing?.done;
  const report = (e) => onProgress?.({
    status: e.status,
    progress: e.progress ?? 0,
    downloaded: formatBytes(e.downloadedBytes) || '0 KB',
    total: formatBytes(e.totalBytes),
    speed: e.bytesPerSec ? `${formatBytes(e.bytesPerSec)}/s` : null,
    error: e.error,
  });
  if (isDesktopApp && ready && preparing.version === update.latestVersion) {
    report({ status: 'completed', progress: 100 });
    return;
  }
  if (isDesktopApp) {
    const stop = desktop.onUpdateProgress(e => report({ ...e, status: 'downloading' }));
    try {
      await desktop.downloadUpdate();
      report({ status: 'completed', progress: 100 });
    } finally {
      stop();
    }
    return;
  }
  if (!isNative) {
    window.location.href = update.downloadUrl;
    return;
  }
  const listener = await OtaUpdater.addListener('downloadProgress', report);
  try {
    await OtaUpdater.downloadAndInstall({ url: update.downloadUrl, sha256: update.sha256 });
  } finally {
    listener.remove();
  }
}

export async function installDownloadedUpdate() {
  if (isDesktopApp) await desktop.installUpdate();
  else if (isNative) await OtaUpdater.installApk();
}

export async function cancelUpdateDownload() {
  if (isDesktopApp) await desktop.cancelUpdate();
  else if (isNative) await OtaUpdater.cancelDownload();
}
