import test from 'node:test';
import assert from 'node:assert/strict';
import { nextSilentTry, loadRelease, friendlyCheckError, LATEST_RELEASE_FILE, LATEST_RELEASE_API, shouldAutoCheck, compareVersions, parseRelease, changelogLines, friendlyUpdateError, APK_ASSET_NAME, LATEST_APK_URL, WINDOWS_ASSET_NAME } from '../src/services/updateCheck.js';

const release = (overrides = {}) => ({
  tag_name: 'v1.2.0',
  name: 'Cinephile v1.2.0',
  body: '## What\'s changed\n- Faster **TV** home\n- Fix [resume](https://x.y)\nhttps://github.com/chimt4chi/cinephile/compare/v1.1.0...v1.2.0',
  html_url: 'https://github.com/chimt4chi/cinephile/releases/tag/v1.2.0',
  assets: [{
    name: APK_ASSET_NAME,
    size: 4_400_000,
    digest: 'sha256:' + 'a'.repeat(64),
    browser_download_url: 'https://github.com/chimt4chi/cinephile/releases/download/v1.2.0/Cinephile.apk',
  }],
  ...overrides,
});

test('versions compare numerically, with or without a v prefix', () => {
  assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
  assert.equal(compareVersions('v1.2.0', '1.2.0'), 0);
  assert.equal(compareVersions('1.2', '1.2.1'), -1);
  assert.equal(compareVersions('2.0.0', '10.0.0'), -1);
});

test('a newer release with the APK is offered as an update', () => {
  const info = parseRelease(release(), '1.1.0');
  assert.equal(info.hasUpdate, true);
  assert.equal(info.latestVersion, '1.2.0');
  assert.equal(info.sha256, 'sha256:' + 'a'.repeat(64));
  assert.equal(info.size, '4.2 MB');
});

test('the same or an older release is not an update', () => {
  assert.equal(parseRelease(release(), '1.2.0').hasUpdate, false);
  assert.equal(parseRelease(release(), '1.3.0').hasUpdate, false);
});

test('releases without an APK from this repo are ignored', () => {
  assert.equal(parseRelease(release({ assets: [] }), '1.0.0'), null);
  const foreign = release({ assets: [{ name: 'Cinephile.apk', browser_download_url: 'https://evil.example/Cinephile.apk' }] });
  assert.equal(parseRelease(foreign, '1.0.0'), null);
  assert.equal(parseRelease(release({ prerelease: true }), '1.0.0'), null);
});

test('the Windows app is only offered the Windows installer', () => {
  assert.equal(parseRelease(release(), '1.0.0', WINDOWS_ASSET_NAME), null);
  const exe = {
    name: WINDOWS_ASSET_NAME,
    browser_download_url: `https://github.com/chimt4chi/cinephile/releases/download/v1.2.0/${WINDOWS_ASSET_NAME}`,
  };
  const both = release({ assets: [...release().assets, exe] });
  assert.equal(parseRelease(both, '1.0.0', WINDOWS_ASSET_NAME).downloadUrl, exe.browser_download_url);
  assert.match(parseRelease(both, '1.0.0').downloadUrl, /\.apk$/);
});

test('opening the app always checks for updates, returning to it only after a while', () => {
  const now = 1_800_000_000_000;
  const minutes = (n) => now - n * 60_000;
  assert.equal(shouldAutoCheck({ launch: true, lastCheck: minutes(0), now }), true);
  assert.equal(shouldAutoCheck({ launch: false, lastCheck: minutes(2), now }), false);
  assert.equal(shouldAutoCheck({ launch: false, lastCheck: minutes(11), now }), true);
  assert.equal(shouldAutoCheck({ launch: false, lastCheck: 0, now }), true);
  assert.equal(shouldAutoCheck({ launch: false, lastCheck: minutes(-60), now }), true);
});

test('the update check does not depend on the rate-limited API', async () => {
  const asked = [];
  const answer = (replies) => async (url) => {
    asked.push(url);
    if (!replies[url]) throw new Error('offline');
    return replies[url];
  };
  const found = { status: 200, data: { tag_name: 'v2.0.0' } };
  const missing = { status: 404, data: null };
  const limited = { status: 403, data: null };

  assert.equal((await loadRelease(answer({ [LATEST_RELEASE_FILE]: found, [LATEST_RELEASE_API]: limited }))).tag_name, 'v2.0.0');
  assert.deepEqual(asked, [LATEST_RELEASE_FILE]);
  assert.equal((await loadRelease(answer({ [LATEST_RELEASE_FILE]: missing, [LATEST_RELEASE_API]: found }))).tag_name, 'v2.0.0');
  assert.equal((await loadRelease(answer({ [LATEST_RELEASE_API]: found }))).tag_name, 'v2.0.0');
  assert.equal(await loadRelease(answer({ [LATEST_RELEASE_FILE]: missing, [LATEST_RELEASE_API]: missing })), null);

  const limit = await loadRelease(answer({ [LATEST_RELEASE_FILE]: missing, [LATEST_RELEASE_API]: limited })).catch(e => e);
  assert.match(friendlyCheckError(limit), /GitHub is limiting/);
  const offline = await loadRelease(answer({})).catch(e => e);
  assert.match(friendlyCheckError(offline), /connection/);
});

test('release notes become plain lines without links', () => {
  const lines = changelogLines(release().body);
  assert.deepEqual(lines.map(l => l.kind), ['bullet']);
  assert.equal(lines[0].text, 'Faster TV home');
  assert.deepEqual(changelogLines('## Fixes\n- One').map(l => l.kind), ['heading', 'bullet']);
  const withInstall = changelogLines('- New thing\n<!-- end-notes -->\n## Install\nSHA-256: `abc`');
  assert.deepEqual(withInstall.map(l => l.text), ['New thing']);
});

test('update errors are shown in plain language, never raw', () => {
  const shown = [
    friendlyUpdateError(new Error('Update is signed with a different key than the installed app.')),
    friendlyUpdateError('Checksum mismatch, download rejected'),
    friendlyUpdateError('Server responded with HTTP 503'),
    friendlyUpdateError(undefined),
  ];
  assert.match(shown[0], /Uninstall Cinephile/);
  assert.match(shown[1], /could not be verified/);
  assert.match(shown[2], /Check your connection/);
  for (const m of shown) assert.doesNotMatch(m, /HTTP|SHA|key than|checksum/i);
});

test('the stable download link points at the latest release asset', () => {
  assert.equal(LATEST_APK_URL, 'https://github.com/chimt4chi/cinephile/releases/latest/download/Cinephile.apk');
});

test('an update that never gets installed in the background is offered after a few tries', () => {
  let saved = null;
  for (let i = 1; i <= 4; i++) saved = nextSilentTry(saved, '1.5.0');
  assert.deepEqual(saved, { version: '1.5.0', count: 4 });
  assert.equal(nextSilentTry(saved, '1.5.0'), null);
  assert.deepEqual(nextSilentTry(saved, '1.5.1'), { version: '1.5.1', count: 1 });
  assert.deepEqual(nextSilentTry({ version: '1.5.0', count: 'x' }, '1.5.0'), { version: '1.5.0', count: 1 });
});
