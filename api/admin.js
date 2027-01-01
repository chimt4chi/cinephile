// The owner's dashboard. ADMIN_PASSWORD opens it; the browser then keeps a cookie for 30 days.
// GET ?view=overview | GET ?view=person&id= | POST { action, ... }
import { batch, query } from './_lib/db.js';
import { Refusal, addressOf, forOwner } from './_lib/http.js';
import { forgetTries, hashPassword, newToken, sameText, sha256, tooManyTries } from './_lib/security.js';
import { HISTORY_MS, cleanText, deleteUser, readNewPassword } from './_lib/accounts.js';
import { readRules } from './_lib/streams.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const COOKIE_DAYS = 30;
const MIN_ADMIN_PASSWORD = 12;
// Apps report every minute: not heard from for longer means closed
const ONLINE_MS = 2.5 * MINUTE;

const setCookie = (res, value, seconds) => res.setHeader('Set-Cookie',
  `cinephile_admin=${value}; Path=/api/admin; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict`);
const cookieHash = (req) => {
  const token = /(?:^|;\s*)cinephile_admin=([0-9a-f]{64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  return token ? sha256(token) : null;
};
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

async function requireOwner(req) {
  const hash = cookieHash(req);
  const rows = hash ? await query('SELECT 1 FROM admin_sessions WHERE token_hash = ? AND expires_at > ?', hash, Date.now()) : [];
  if (!rows.length) throw new Refusal(401, 'Enter the dashboard password.');
}

async function enter(req, body, res) {
  // Changing ADMIN_PASSWORD in Vercel is the way back in when it was forgotten
  const expected = process.env.ADMIN_PASSWORD || '';
  if (expected.length < MIN_ADMIN_PASSWORD) {
    throw new Refusal(403, `Set ADMIN_PASSWORD (at least ${MIN_ADMIN_PASSWORD} characters) in the Vercel project first.`);
  }
  const who = `admin ${addressOf(req)}`;
  if (await tooManyTries([who, 5], ['admin', 60])) throw new Refusal(429, 'Too many tries. Wait 15 minutes, then try again.');
  if (typeof body.password !== 'string' || !sameText(body.password, expected)) throw new Refusal(403, 'Wrong password.');
  await forgetTries(who);
  const token = newToken();
  const now = Date.now();
  await batch(
    ['DELETE FROM admin_sessions WHERE expires_at < ?', now],
    ['INSERT INTO admin_sessions (token_hash, expires_at) VALUES (?, ?)', sha256(token), now + COOKIE_DAYS * DAY],
  );
  setCookie(res, token, COOKIE_DAYS * 24 * 60 * 60);
}

async function overview() {
  const now = Date.now();
  const [online, people, top, load, [counts], [streams]] = await batch(
    [`SELECT u.id, u.name, u.username, s.platform, s.version, s.watching, s.seen_at, st.at AS stopped_at
      FROM sessions s JOIN users u ON u.id = s.user_id LEFT JOIN stream_stops st ON st.user_id = u.id
      WHERE s.seen_at > ? ORDER BY u.name LIMIT 1000`, now - ONLINE_MS],
    [`SELECT u.id, u.name, u.username, u.created_at, u.seen_at, u.blocked_at,
        (SELECT at FROM stream_stops WHERE user_id = u.id) AS stopped_at,
        COALESCE(SUM(p.seconds), 0) AS seconds, COUNT(DISTINCT p.title_key) AS titles
      FROM users u LEFT JOIN plays p ON p.user_id = u.id AND p.last_at > ?
      GROUP BY u.id ORDER BY COALESCE(u.seen_at, u.created_at) DESC LIMIT 2000`, now - HISTORY_MS],
    [`SELECT title_key, MAX(title) AS title, MAX(type) AS type, MAX(poster) AS poster, COUNT(DISTINCT user_id) AS people, SUM(seconds) AS seconds
      FROM plays WHERE last_at > ? GROUP BY title_key ORDER BY people DESC, seconds DESC LIMIT 10`, now - 7 * DAY],
    ['SELECT bucket, requests, errors, total_ms, max_ms FROM load WHERE bucket > ? ORDER BY bucket', now - DAY],
    ['SELECT COUNT(*) AS users, COALESCE(SUM(created_at > ?1), 0) AS fresh, COALESCE(SUM(seen_at > ?2), 0) AS today FROM users', now - 7 * DAY, now - DAY],
    ["SELECT value FROM settings WHERE name = 'streams'"],
  );
  return {
    now,
    counts: { ...counts, online: new Set(online.map(s => s.id)).size },
    online: online.map(({ watching, ...s }) => ({ ...s, watching: parse(watching) })),
    people,
    top,
    load,
    streams: readRules(streams?.value),
  };
}

async function person(id) {
  const [[user], history, devices] = await batch(
    [`SELECT id, name, username, created_at, seen_at, blocked_at, (SELECT at FROM stream_stops WHERE user_id = users.id) AS stopped_at
      FROM users WHERE id = ?`, id],
    [`SELECT title_key, season, episode, day, type, title, poster, started_at, last_at, seconds, position, duration
      FROM plays WHERE user_id = ? AND last_at > ? ORDER BY last_at DESC LIMIT 300`, id, Date.now() - HISTORY_MS],
    ['SELECT platform, version, seen_at FROM sessions WHERE user_id = ? ORDER BY seen_at DESC LIMIT 50', id],
  );
  if (!user) throw new Refusal(404, 'This account no longer exists.');
  return { user, history, devices };
}

const signOut = (id) => ['DELETE FROM sessions WHERE user_id = ?', id];
const deeds = {
  block: (id) => batch(['UPDATE users SET blocked_at = ? WHERE id = ?', Date.now(), id], signOut(id)),
  unblock: (id) => batch(['UPDATE users SET blocked_at = NULL WHERE id = ?', id]),
  signout: (id) => batch(signOut(id)),
  password: async (id, body) => batch(
    ['UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(readNewPassword(body.password)), id], signOut(id)),
  stopvideo: (id) => batch(['INSERT INTO stream_stops (user_id, at) VALUES (?, ?) ON CONFLICT (user_id) DO NOTHING', id, Date.now()]),
  allowvideo: (id) => batch(['DELETE FROM stream_stops WHERE user_id = ?', id]),
  remove: deleteUser,
};

/** Changes what applies to everybody's videos; anything left out stays as it was. */
async function setStreams({ off, message, minVersion }) {
  const [saved] = await query("SELECT value FROM settings WHERE name = 'streams'");
  const rules = readRules(saved?.value);
  if (typeof off === 'boolean') rules.off = off;
  if (typeof message === 'string') rules.message = cleanText(message, 200);
  if (typeof minVersion === 'string') {
    if (minVersion && !/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(minVersion)) throw new Refusal(400, 'Write the version like 1.4.0.');
    rules.minVersion = minVersion;
  }
  await query("INSERT INTO settings (name, value) VALUES ('streams', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value", JSON.stringify(rules));
}

export default forOwner(async (req, body, res) => {
  if (body?.action === 'enter') return enter(req, body, res);
  await requireOwner(req);
  if (!body) {
    const { searchParams } = new URL(req.url, 'http://localhost');
    return searchParams.get('view') === 'person' ? person(searchParams.get('id') || '') : overview();
  }
  if (body.action === 'leave') {
    await query('DELETE FROM admin_sessions WHERE token_hash = ?', cookieHash(req));
    return setCookie(res, '', 0);
  }
  if (body.action === 'streams') return setStreams(body);
  if (!Object.hasOwn(deeds, body.action) || typeof body.id !== 'string') throw new Refusal(400, 'Bad request');
  if (!(await query('SELECT 1 FROM users WHERE id = ?', body.id)).length) throw new Refusal(404, 'This account no longer exists.');
  await deeds[body.action](body.id, body);
  return { ok: true };
});
