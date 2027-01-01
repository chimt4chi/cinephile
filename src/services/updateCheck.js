// Pure update-check logic (no browser or Capacitor APIs), shared by otaService and the tests.

export const GITHUB_REPO = 'chimt4chi/cinephile';
// The release workflow uploads the APK under this fixed name, so "latest" links never change
export const APK_ASSET_NAME = 'Cinephile.apk';
export const WINDOWS_ASSET_NAME = 'Cinephile-Setup.exe';
export const LATEST_APK_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/${APK_ASSET_NAME}`;
// Published with every release in the same shape as the API's answer. It is an ordinary download,
// so unlike the API it has no hourly limit. Its address redirects, which a web page can't follow
// across sites: the apps fetch it natively.
export const RELEASE_INFO_NAME = 'update.json';
export const LATEST_RELEASE_FILE = `https://github.com/${GITHUB_REPO}/releases/latest/download/${RELEASE_INFO_NAME}`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

/** 1 if a is newer than b, -1 if older, 0 if equal. Accepts "v1.2.3" or "1.2.3". */
export function compareVersions(a, b) {
  const parse = (v) => String(v || '').trim().replace(/^v/i, '').split(/[.-]/).slice(0, 3).map(p => parseInt(p, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] ?? 0;
    const y = pb[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/**
 * The latest release, or null if there is none. `get(url)` resolves to { status, data }.
 * Reads the published file first and asks GitHub's API only when that isn't available.
 */
export async function loadRelease(get) {
  try {
    const file = await get(LATEST_RELEASE_FILE);
    if (file.status === 200 && file.data?.tag_name) return file.data;
  } catch {
    // Fall through to the API
  }
  const api = await get(LATEST_RELEASE_API);
  if (api.status === 200) return api.data;
  if (api.status === 404) return null;
  if (api.status === 403 || api.status === 429) throw new Error('GitHub rate limit reached');
  throw new Error(`Update check failed (HTTP ${api.status})`);
}

/** Plain-language message for a failed check. */
export function friendlyCheckError(raw) {
  return /rate limit/i.test(String(raw?.message || raw || ''))
    ? 'GitHub is limiting update checks from your network. Try again in an hour.'
    : "Couldn't check for updates. Check your connection.";
}

// The API allows 60 calls an hour per connection, shared by every device at home
const RECHECK_AFTER_MS = 10 * 60 * 1000;

/** Opening the app always checks; coming back to it does unless it checked minutes ago. */
export function shouldAutoCheck({ launch, lastCheck, now }) {
  // A clock set back would otherwise block checks until it catches up
  return launch || lastCheck > now || now - lastCheck >= RECHECK_AFTER_MS;
}

// An update that was fetched this often and still isn't installed has to be offered instead
const MAX_SILENT_TRIES = 4;

/** The record to keep for one more background update to `version`, or null when it had its chances. */
export function nextSilentTry(saved, version) {
  const count = saved?.version === version && Number.isInteger(saved.count) ? saved.count : 0;
  return count < MAX_SILENT_TRIES ? { version, count: count + 1 } : null;
}

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

const OFFICIAL_ASSET_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;

/**
 * Turns a GitHub "latest release" response into update info, or null if it has no usable file for this
 * platform (`assetName`: the APK, or the Windows installer).
 * Only assets of this repo are accepted; the native updater enforces the same rule.
 */
export function parseRelease(release, installedVersion, assetName = APK_ASSET_NAME) {
  if (!release || release.draft || release.prerelease) return null;
  const tag = String(release.tag_name || '');
  const latestVersion = tag.replace(/^v/i, '').trim();
  if (!latestVersion) return null;

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const asset = assets.find(a => a?.name === assetName)
    || (assetName === APK_ASSET_NAME && assets.find(a => String(a?.name || '').toLowerCase().endsWith('.apk')))
    || null;
  const downloadUrl = asset?.browser_download_url;
  if (!downloadUrl || !downloadUrl.startsWith(OFFICIAL_ASSET_PREFIX)) return null;

  return {
    hasUpdate: compareVersions(latestVersion, installedVersion) > 0,
    currentVersion: installedVersion,
    latestVersion,
    tag,
    title: release.name || `Cinephile ${tag}`,
    changelog: release.body || '',
    publishedAt: release.published_at || null,
    downloadUrl,
    // GitHub publishes "sha256:<hex>" for uploaded assets
    sha256: typeof asset.digest === 'string' ? asset.digest : null,
    size: formatBytes(asset.size),
    releaseUrl: release.html_url || `https://github.com/${GITHUB_REPO}/releases/tag/${tag}`,
  };
}

/** Plain-language message for an update failure. The raw error is for logs, not for users. */
export function friendlyUpdateError(raw) {
  const text = String(raw?.message || raw || '');
  if (/signed with a different key|different app/i.test(text)) {
    return "This update can't be installed over the version you have. Uninstall Cinephile, then install the latest version from the release page.";
  }
  if (/checksum|not a valid apk|untrusted|official/i.test(text)) {
    return 'The download could not be verified. Please try again.';
  }
  if (/http|timed? ?out|network|fetch failed|resolve|connect|redirect|unable to/i.test(text)) {
    return "Couldn't download the update. Check your connection and try again.";
  }
  return "The update couldn't be installed. Please try again.";
}

/** Release notes are markdown; return plain lines for display, dropping links and headings noise. */
export function changelogLines(markdown) {
  // The release workflow ends the user-facing notes with this marker (install info follows)
  const notes = String(markdown || '').split(/<!--\s*end-notes\s*-->/)[0];
  return notes
    .split('\n')
    .map(l => l.trim())
    .filter(l => l && !/https?:\/\//i.test(l) && !/^<!--/.test(l))
    .map(l => ({
      kind: /^#/.test(l) ? 'heading' : /^[-*]\s/.test(l) ? 'bullet' : 'text',
      text: l
        .replace(/^[#>\-*\s]+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`(.+?)`/g, '$1')
        .replace(/\[(.+?)\]\(.*?\)/g, '$1')
        .trim(),
    }))
    // The dialog already labels the notes "What's new"
    .filter(l => l.text && !(l.kind === 'heading' && /^what['’]?s (new|changed)$/i.test(l.text)));
}
