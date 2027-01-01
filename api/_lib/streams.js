// Who may play videos right now. The owner decides on the dashboard; every open app hears it in
// the answer to its next report (api/activity.js).
import { compareVersions } from '../../src/services/updateCheck.js';

// Shown on the video itself. Nobody is signed out or kept from signing in.
const FAILED = 'Stream failed. Please try again later.';
const OLD = 'Stream failed. Update Cinephile, then try again.';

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
  if (off) return message || FAILED;
  return stoppedAt ? FAILED : null;
}

/** Apps before 1.4.1 ignore the answer and go on playing, so what they report stays true. */
export const knowsStops = (body) => body.knowsStops === true;
