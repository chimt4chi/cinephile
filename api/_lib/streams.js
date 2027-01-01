// Who may play videos right now. The owner decides on the dashboard; every open app hears it in
// the answer to its next report (api/activity.js).
import { query } from './db.js';
import { Refusal } from './http.js';
import { compareVersions } from '../../src/services/updateCheck.js';

const PAUSED = 'Videos are paused right now. Please try again later.';
const ACCOUNT = 'Videos are turned off for this account.';
const OLD = 'This version of Cinephile can no longer play videos. Update the app to keep watching.';

/** Columns for a query on users `u`, read by stopFor. */
export const STREAM_COLUMNS = `(SELECT at FROM stream_stops WHERE user_id = u.id) AS stopped_at,
  (SELECT value FROM settings WHERE name = 'streams') AS streams`;

export function readRules(text) {
  let saved = null;
  try { saved = JSON.parse(text); } catch { /* treated as never set */ }
  return { off: saved?.off === true, message: saved?.message || '', minVersion: saved?.minVersion || '' };
}

/** Why this person can't play videos on this device, in words to show them; null when they can. */
export function stopFor({ stopped_at: stoppedAt, streams }, device) {
  const { off, message, minVersion } = readRules(streams);
  // The website is always the newest version
  if (minVersion && device.platform !== 'web' && compareVersions(device.version, minVersion) < 0) return OLD;
  if (off) return message || PAUSED;
  return stoppedAt ? ACCOUNT : null;
}

/**
 * Version 1.4.0 doesn't know about stopped videos, but it does sign out when told to. So it is
 * signed out when it plays one, and told why when it signs in again.
 */
export const knowsStops = (body) => body.knowsStops === true;

export async function refuseOldApp(body, device, userId = '') {
  if (knowsStops(body)) return;
  const [row] = await query(`SELECT ${STREAM_COLUMNS} FROM (SELECT ? AS id) u`, userId);
  const stop = stopFor(row, device);
  if (stop) throw new Refusal(403, stop);
}
