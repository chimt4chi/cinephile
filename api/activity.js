// POST /api/activity { platform, version, watching }: sent once a minute by every open app.
// Answers { stop }: why videos can't be played now, or null.
import { batch } from './_lib/db.js';
import { Refusal, forApps } from './_lib/http.js';
import { SESSION_MS, cleanText, cleanUp, readDevice, requireUser } from './_lib/accounts.js';
import { knowsStops, stopFor } from './_lib/streams.js';

const DAY = 24 * 60 * 60 * 1000;
// A gap between two reports longer than this wasn't spent watching
const MAX_GAP_S = 90;

const number = (value, max) => (Number.isFinite(value) ? Math.min(Math.max(Math.round(value), 0), max) : 0);

function readWatching(w) {
  if (!w || typeof w !== 'object') return null;
  const key = cleanText(w.key, 60);
  const title = cleanText(w.title, 200);
  if (!key || !title) return null;
  const poster = cleanText(w.poster, 400);
  return {
    key,
    title,
    type: w.type === 'tv' ? 'tv' : 'movie',
    poster: poster.startsWith('https://') ? poster : null,
    season: number(w.season, 10000),
    episode: number(w.episode, 100000),
    position: number(w.position, 360000),
    duration: number(w.duration, 360000),
    playing: w.playing === true,
  };
}

export default forApps(async (req, body) => {
  const user = await requireUser(req);
  const device = readDevice(body);
  const w = readWatching(body.watching);
  const now = Date.now();
  const stop = stopFor(user, device);
  if (stop && w) {
    if (!knowsStops(body)) {
      await batch(['DELETE FROM sessions WHERE token_hash = ?', user.session]);
      throw new Refusal(401, stop);
    }
    w.playing = false;
  }
  await batch(
    ['UPDATE sessions SET seen_at = ?, expires_at = ?, platform = ?, version = ?, watching = ? WHERE token_hash = ?',
      now, now + SESSION_MS, device.platform, device.version, w && JSON.stringify(w), user.session],
    ['UPDATE users SET seen_at = ? WHERE id = ?', now, user.id],
    ...(w?.playing ? [[
      `INSERT INTO plays (user_id, title_key, season, episode, day, type, title, poster, started_at, last_at, position, duration)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, ?10, ?11)
       ON CONFLICT (user_id, title_key, season, episode, day) DO UPDATE SET
         seconds = seconds + CASE WHEN excluded.last_at - last_at <= ${MAX_GAP_S * 1000} THEN (excluded.last_at - last_at) / 1000 ELSE 0 END,
         last_at = excluded.last_at, position = excluded.position, duration = excluded.duration`,
      user.id, w.key, w.season, w.episode, Math.floor(now / DAY), w.type, w.title, w.poster, now, w.position, w.duration,
    ]] : []),
    ...(Math.random() < 0.01 ? cleanUp(now) : []),
  );
  return { stop };
});
