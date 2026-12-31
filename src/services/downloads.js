import { APK_ASSET_NAME, WINDOWS_ASSET_NAME, GITHUB_REPO } from './updateCheck.js';

export async function countDownloads(request = fetch) {
  let android = 0;
  let windows = 0;
  for (let page = 1; ; page++) {
    const response = await request(
      `https://api.github.com/repos/${GITHUB_REPO}/releases?per_page=100&page=${page}`
    );
    if (!response.ok) throw new Error('GitHub releases unavailable');
    const releases = await response.json();
    for (const release of releases) {
      for (const asset of release.assets) {
        if (asset.name === APK_ASSET_NAME) android += asset.download_count;
        if (asset.name === WINDOWS_ASSET_NAME) windows += asset.download_count;
      }
    }
    if (releases.length < 100) return { android, windows };
  }
}
