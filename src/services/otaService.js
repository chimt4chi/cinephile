import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { LATEST_RELEASE_API, parseRelease, formatBytes } from './updateCheck';

// Native side: OtaUpdaterPlugin.java
const OtaUpdater = registerPlugin('OtaUpdater');
const isNative = Capacitor.isNativePlatform();

// eslint-disable-next-line no-undef
export const CURRENT_APP_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

const KEYS = {
  LAST_CHECK: 'cinephile_ota_last_check',
  DISMISSED_VERSION: 'cinephile_ota_dismissed_version',
  DISMISSED_AT: 'cinephile_ota_dismissed_at',
};
// Automatic checks at most this often (GitHub allows 60 unauthenticated API calls/hour per IP)
const AUTO_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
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

/**
 * Asks GitHub for the latest release. Updates only apply to the Android app; the web build is
 * always current. Returns null when there is nothing to show (web, throttled, offline, no APK).
 * With `force`, ignores throttling and dismissals and throws on network errors.
 */
export async function checkForAppUpdate({ force = false } = {}) {
  if (!isNative && !force) return null;
  const now = Date.now();
  if (!force && now - readNumber(KEYS.LAST_CHECK) < AUTO_CHECK_INTERVAL_MS) return null;

  let release;
  try {
    const res = await fetch(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' } });
    if (res.status === 404) return null; // no releases yet
    if (!res.ok) throw new Error(`Update check failed (HTTP ${res.status})`);
    release = await res.json();
  } catch (error) {
    if (force) throw error;
    return null;
  }
  localStorage.setItem(KEYS.LAST_CHECK, String(now));

  const info = parseRelease(release, await getInstalledVersion());
  if (!info) return null;
  const dismissed = localStorage.getItem(KEYS.DISMISSED_VERSION) === info.latestVersion
    && now - readNumber(KEYS.DISMISSED_AT) < DISMISS_FOR_MS;
  return { ...info, isNative, isDismissed: !force && dismissed };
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

/**
 * Downloads, verifies and opens the system installer for the update.
 * `onProgress` receives { status, progress, downloaded, total, speed, error }.
 */
export async function downloadAndInstall(update, onProgress) {
  if (!isNative) {
    window.location.href = update.downloadUrl;
    return;
  }
  const listener = await OtaUpdater.addListener('downloadProgress', (e) => {
    onProgress?.({
      status: e.status,
      progress: e.progress ?? 0,
      downloaded: formatBytes(e.downloadedBytes) || '0 KB',
      total: formatBytes(e.totalBytes),
      speed: e.bytesPerSec ? `${formatBytes(e.bytesPerSec)}/s` : null,
      error: e.error,
    });
  });
  try {
    await OtaUpdater.downloadAndInstall({ url: update.downloadUrl, sha256: update.sha256 });
  } finally {
    listener.remove();
  }
}

export const installDownloadedUpdate = () => (isNative ? OtaUpdater.installApk() : Promise.resolve());
export const cancelUpdateDownload = () => (isNative ? OtaUpdater.cancelDownload() : Promise.resolve());
