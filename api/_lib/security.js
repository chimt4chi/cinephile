import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { batch } from './db.js';

const derive = promisify(scrypt);

export const newToken = () => randomBytes(32).toString('hex');
export const newId = () => randomBytes(12).toString('hex');
export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${(await derive(password, salt, 32)).toString('hex')}`;
}

// Checked when there is no such user, so that answer takes as long as a wrong password
const NOBODY = `scrypt$${'0'.repeat(32)}$${'0'.repeat(64)}`;

export async function checkPassword(password, stored) {
  const [, salt, hash] = (stored || NOBODY).split('$');
  const got = await derive(password, Buffer.from(salt, 'hex'), 32);
  return timingSafeEqual(got, Buffer.from(hash, 'hex')) && Boolean(stored);
}

export const sameText = (a, b) => timingSafeEqual(Buffer.from(sha256(a), 'hex'), Buffer.from(sha256(b), 'hex'));

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Counts a try for each [name, limit] and says whether any of them had too many in the last
 * 15 minutes. Counted before the password is checked, so many tries at once count too.
 */
export async function tooManyTries(...limits) {
  const now = Date.now();
  const results = await batch(
    ['DELETE FROM attempts WHERE at < ?', now - WINDOW_MS],
    ...limits.map(([who]) => ['INSERT INTO attempts (who, at) VALUES (?, ?)', sha256(who), now]),
    ...limits.map(([who]) => ['SELECT COUNT(*) AS n FROM attempts WHERE who = ?', sha256(who)]),
  );
  return limits.some(([, limit], i) => results[1 + limits.length + i][0].n > limit);
}

export const forgetTries = (who) => batch(['DELETE FROM attempts WHERE who = ?', sha256(who)]);
