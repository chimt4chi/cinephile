import { batch, query } from './db.js';
import { Refusal, bearer } from './http.js';
import { newToken, sha256 } from './security.js';
import { STREAM_COLUMNS } from './streams.js';

const DAY = 24 * 60 * 60 * 1000;
export const SESSION_MS = 180 * DAY;
export const HISTORY_MS = 90 * DAY;
const PLATFORMS = ['web', 'android', 'tv', 'windows'];

export const cleanText = (value, max) => (typeof value === 'string'
  ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
  : '');

export function readName(value) {
  const name = cleanText(value, 41);
  if (!name) throw new Refusal(400, 'Enter your name.');
  if (name.length > 40) throw new Refusal(400, 'Use a name of up to 40 characters.');
  return name;
}

export const normalUsername = (value) => (typeof value === 'string' ? value.trim().toLowerCase().slice(0, 100) : '');

export function readNewUsername(value) {
  const username = normalUsername(value);
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) {
    throw new Refusal(400, 'Use 3 to 20 letters, numbers, dots or underscores for your username.');
  }
  return username;
}

export function readNewPassword(value) {
  if (typeof value !== 'string' || value.length < 8) throw new Refusal(400, 'Use a password of at least 8 characters.');
  if (value.length > 200) throw new Refusal(400, 'That password is too long.');
  return value;
}

export const readDevice = ({ platform, version }) => ({
  platform: PLATFORMS.includes(platform) ? platform : 'web',
  version: cleanText(version, 20),
});

/** Signs a device in; returns the token it has to send along. Only its hash is stored. */
export async function openSession(userId, device) {
  const token = newToken();
  const now = Date.now();
  await batch(
    [`INSERT INTO sessions (token_hash, user_id, platform, version, created_at, expires_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      sha256(token), userId, device.platform, device.version, now, now + SESSION_MS, now],
    ['UPDATE users SET seen_at = ? WHERE id = ?', now, userId],
    ...cleanUp(now),
  );
  return token;
}

export const cleanUp = (now) => [
  ['DELETE FROM sessions WHERE expires_at < ?', now],
  ['DELETE FROM plays WHERE last_at < ?', now - HISTORY_MS],
  ['DELETE FROM load WHERE bucket < ?', now - 30 * DAY],
];

/** The signed-in user and their session, or a 401. */
export async function requireUser(req) {
  const token = bearer(req);
  const session = token && sha256(token);
  const [user] = session ? await query(
    `SELECT u.id, u.username, u.name, u.password_hash, ${STREAM_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.blocked_at IS NULL`, session, Date.now()) : [];
  if (!user) throw new Refusal(401, 'Sign in again.');
  return { ...user, session };
}

export const deleteUser = (id) => batch(
  ['DELETE FROM sessions WHERE user_id = ?', id],
  ['DELETE FROM plays WHERE user_id = ?', id],
  ['DELETE FROM stream_stops WHERE user_id = ?', id],
  ['DELETE FROM users WHERE id = ?', id],
);
