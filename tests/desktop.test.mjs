import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAppUrl, isExternalAllowed, resolveAppFile } from '../electron/guard.js';
import { cancelUpdate, downloadUpdate, runInstaller } from '../electron/updater.js';
import { LATEST_RELEASE_FILE, WINDOWS_ASSET_NAME } from '../src/services/updateCheck.js';

test('only the app itself may fill the window', () => {
  assert.equal(isAppUrl('app://cinephile/#/movies'), true);
  assert.equal(isAppUrl('app://other/'), false);
  assert.equal(isAppUrl('https://cinephile/'), false);
  assert.equal(isAppUrl('nonsense'), false);
});

test('only this project on GitHub opens in the browser', () => {
  assert.equal(isExternalAllowed('https://github.com/chimt4chi/cinephile/releases/tag/v1.2.0'), true);
  assert.equal(isExternalAllowed('https://github.com/chimt4chi/cinephile-fake'), false);
  assert.equal(isExternalAllowed('https://github.com.evil.example/chimt4chi/cinephile/'), false);
  assert.equal(isExternalAllowed('file:///C:/Windows/System32/calc.exe'), false);
});

test('app addresses resolve inside the web build only', () => {
  const root = path.resolve('dist');
  assert.equal(resolveAppFile(root, 'app://cinephile/'), path.join(root, 'index.html'));
  assert.equal(resolveAppFile(root, 'app://cinephile/assets/a.js?x=1#/y'), path.join(root, 'assets', 'a.js'));
  assert.equal(resolveAppFile(root, 'app://cinephile/..%2f..%2fpackage.json'), null);
  assert.equal(resolveAppFile(root, 'app://cinephile/..%5cpackage.json'), process.platform === 'win32' ? null : path.join(root, '..\\package.json'));
  assert.equal(resolveAppFile(root, 'app://cinephile/%E0%A4%A'), null);
});

const EXE = Buffer.from('pretend installer');
const digest = 'sha256:' + createHash('sha256').update(EXE).digest('hex');
const serve = (assetDigest, body = () => new Response(EXE)) => async (url, { signal } = {}) => {
  if (url !== LATEST_RELEASE_FILE) return body(signal);
  return Response.json({
    tag_name: 'v9.0.0',
    assets: [{
      name: WINDOWS_ASSET_NAME,
      digest: assetDigest,
      browser_download_url: `https://github.com/chimt4chi/cinephile/releases/download/v9.0.0/${WINDOWS_ASSET_NAME}`,
    }],
  });
};
const tempDir = (t) => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'cinephile-test-'));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  return path.join(base, 'update');
};

test('a Windows update is kept only when its checksum matches', async (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, WINDOWS_ASSET_NAME);
  const progress = [];
  await downloadUpdate({ installedVersion: '1.0.0', dir, fetchImpl: serve(digest), onProgress: p => progress.push(p) });
  assert.deepEqual(fs.readFileSync(file), EXE);
  assert.equal(progress[0].downloadedBytes, EXE.length);

  const runs = [];
  const spawnImpl = (exe, args) => { runs.push([exe, args]); return Object.assign(new EventEmitter(), { unref() {}, once(name, fn) { if (name === 'spawn') fn(); } }); };
  await runInstaller({ reopen: false, spawnImpl });
  await runInstaller({ spawnImpl });
  assert.deepEqual(runs, [[file, ['--updated', '/S']], [file, ['--updated', '/S', '--force-run']]]);
  fs.appendFileSync(file, 'changed since');
  await assert.rejects(runInstaller({ spawnImpl }), /Checksum/);
  assert.equal(runs.length, 2);

  await assert.rejects(downloadUpdate({ installedVersion: '1.0.0', dir, fetchImpl: serve('sha256:' + '0'.repeat(64)) }), /Checksum/);
  assert.equal(fs.existsSync(file), false);
  await assert.rejects(downloadUpdate({ installedVersion: '1.0.0', dir, fetchImpl: serve(undefined) }), /checksum/);
  await assert.rejects(downloadUpdate({ installedVersion: '9.0.0', dir, fetchImpl: serve(digest) }), /No official update/);
  await assert.rejects(runInstaller(), /No verified update/);
});

test('cancelling a Windows update leaves nothing behind', async (t) => {
  const dir = tempDir(t);
  const slow = (signal) => new Response(new ReadableStream({
    start(c) {
      c.enqueue(EXE);
      signal.addEventListener('abort', () => c.error(signal.reason));
    },
  }));
  await assert.rejects(downloadUpdate({
    installedVersion: '1.0.0', dir, fetchImpl: serve(digest, slow), onProgress: () => cancelUpdate(),
  }), /cancelled/);
  assert.equal(fs.existsSync(path.join(dir, WINDOWS_ASSET_NAME)), false);
});
