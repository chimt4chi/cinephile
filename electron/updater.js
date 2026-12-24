// Downloads, verifies and runs the Windows installer from this repo's latest GitHub release.
// The page only asks for an update; which file to run is decided here.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { LATEST_RELEASE_API, WINDOWS_ASSET_NAME, parseRelease } from '../src/services/updateCheck.js';

const PROGRESS_EVERY_MS = 200;

let controller = null;
let readyInstaller = null;

export async function downloadUpdate({ installedVersion, dir, onProgress, fetchImpl = fetch }) {
  if (controller) throw new Error('An update is already downloading');
  controller = new AbortController();
  const { signal } = controller;
  readyInstaller = null;
  let file = null;
  try {
    const res = await fetchImpl(LATEST_RELEASE_API, { headers: { Accept: 'application/vnd.github+json' }, signal });
    if (!res.ok) throw new Error(`Update check failed (HTTP ${res.status})`);
    const update = parseRelease(await res.json(), installedVersion, WINDOWS_ASSET_NAME);
    if (!update?.hasUpdate) throw new Error('No official update found');
    const expected = /^sha256:([0-9a-f]{64})$/i.exec(update.sha256 || '')?.[1]?.toLowerCase();
    if (!expected) throw new Error('No checksum published for the update');

    const download = await fetchImpl(update.downloadUrl, { signal });
    if (!download.ok) throw new Error(`Download failed (HTTP ${download.status})`);
    const total = Number(download.headers.get('content-length')) || 0;

    await fs.promises.rm(dir, { recursive: true, force: true });
    await fs.promises.mkdir(dir, { recursive: true });
    file = path.join(dir, WINDOWS_ASSET_NAME);
    const out = await fs.promises.open(file, 'w');
    const hash = createHash('sha256');
    const started = Date.now();
    let received = 0;
    let reported = 0;
    try {
      for await (const chunk of download.body) {
        hash.update(chunk);
        await out.writeFile(chunk);
        received += chunk.length;
        const now = Date.now();
        if (now - reported >= PROGRESS_EVERY_MS) {
          reported = now;
          onProgress?.({
            downloadedBytes: received,
            totalBytes: total,
            progress: total ? Math.floor((received / total) * 100) : 0,
            bytesPerSec: Math.round(received / Math.max(0.2, (now - started) / 1000)),
          });
        }
      }
    } finally {
      await out.close();
    }
    if (hash.digest('hex') !== expected) throw new Error('Checksum mismatch, download rejected');
    readyInstaller = file;
  } catch (error) {
    if (file) await fs.promises.rm(file, { force: true }).catch(() => {});
    throw signal.aborted ? new Error('Update cancelled') : error;
  } finally {
    controller = null;
  }
}

export function cancelUpdate() {
  controller?.abort();
}

/** Starts the verified installer; the app must quit right after so its files can be replaced. */
export async function runInstaller() {
  if (!readyInstaller) throw new Error('No verified update to install');
  const child = spawn(readyInstaller, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' });
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve);
    child.once('error', reject);
  });
  child.unref();
}
