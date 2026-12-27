// Writes update.json for the release workflow: what the installed apps read to find an update.
// Same shape as GitHub's "latest release" API, so both are parsed by the same code.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { APK_ASSET_NAME, GITHUB_REPO, RELEASE_INFO_NAME, WINDOWS_ASSET_NAME } from '../src/services/updateCheck.js';

const { version } = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const tag = `v${version}`;

const asset = (name) => {
  const bytes = fs.readFileSync(name);
  return {
    name,
    size: bytes.length,
    digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`,
    browser_download_url: `https://github.com/${GITHUB_REPO}/releases/download/${tag}/${name}`,
  };
};

fs.writeFileSync(RELEASE_INFO_NAME, JSON.stringify({
  tag_name: tag,
  name: `Cinephile ${tag}`,
  body: fs.readFileSync('notes.md', 'utf8'),
  published_at: new Date().toISOString(),
  html_url: `https://github.com/${GITHUB_REPO}/releases/tag/${tag}`,
  assets: [APK_ASSET_NAME, WINDOWS_ASSET_NAME].map(asset),
}, null, 2));
