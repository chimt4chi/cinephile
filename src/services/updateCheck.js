// Pure update-check logic (no browser or Capacitor APIs), shared by otaService and the tests.

export const GITHUB_REPO = 'chimt4chi/cinephile';
// The release workflow uploads the APK under this fixed name, so "latest" links never change
export const APK_ASSET_NAME = 'Cinephile.apk';
export const LATEST_APK_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/${APK_ASSET_NAME}`;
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

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

const OFFICIAL_ASSET_PREFIX = `https://github.com/${GITHUB_REPO}/releases/download/`;

/**
 * Turns a GitHub "latest release" response into update info, or null if it has no usable APK.
 * Only assets of this repo are accepted; the native updater enforces the same rule.
 */
export function parseRelease(release, installedVersion) {
  if (!release || release.draft || release.prerelease) return null;
  const tag = String(release.tag_name || '');
  const latestVersion = tag.replace(/^v/i, '').trim();
  if (!latestVersion) return null;

  const assets = Array.isArray(release.assets) ? release.assets : [];
  const apk = assets.find(a => a?.name === APK_ASSET_NAME)
    || assets.find(a => String(a?.name || '').toLowerCase().endsWith('.apk'));
  const downloadUrl = apk?.browser_download_url;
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
    sha256: typeof apk.digest === 'string' ? apk.digest : null,
    apkSize: formatBytes(apk.size),
    releaseUrl: release.html_url || `https://github.com/${GITHUB_REPO}/releases/tag/${tag}`,
  };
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
