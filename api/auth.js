// POST /api/auth { action, ... }: accounts. Everything but register and login needs the token.
import { batch, query } from './_lib/db.js';
import { Refusal, addressOf, forApps } from './_lib/http.js';
import { checkPassword, forgetTries, hashPassword, newId, tooManyTries } from './_lib/security.js';
import { deleteUser, normalUsername, openSession, readDevice, readName, readNewPassword, readNewUsername, requireUser } from './_lib/accounts.js';
import { refuseOldApp } from './_lib/streams.js';

const BUSY = 'Too many tries. Wait 15 minutes, then try again.';
const readPassword = (value) => (typeof value === 'string' ? value.slice(0, 200) : '');

const actions = {
  async register(req, body) {
    const name = readName(body.name);
    const username = readNewUsername(body.username);
    const password = readNewPassword(body.password);
    if (await tooManyTries([`register ${addressOf(req)}`, 20])) throw new Refusal(429, BUSY);
    await refuseOldApp(body, readDevice(body));
    const id = newId();
    const added = await query(
      'INSERT INTO users (id, username, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (username) DO NOTHING RETURNING id',
      id, username, name, await hashPassword(password), Date.now());
    if (!added.length) throw new Refusal(409, 'That username is taken. Try another one.');
    return { token: await openSession(id, readDevice(body)), user: { username, name } };
  },

  async login(req, body) {
    const username = normalUsername(body.username);
    if (!username || !body.password) throw new Refusal(400, 'Enter your username and password.');
    if (await tooManyTries([`login ${username}`, 10], [`login from ${addressOf(req)}`, 50])) throw new Refusal(429, BUSY);
    const [user] = await query('SELECT id, name, password_hash, blocked_at FROM users WHERE username = ?', username);
    if (!await checkPassword(readPassword(body.password), user?.password_hash)) throw new Refusal(403, 'Wrong username or password.');
    if (user.blocked_at) throw new Refusal(403, 'This account has been blocked.');
    await forgetTries(`login ${username}`);
    await refuseOldApp(body, readDevice(body), user.id);
    return { token: await openSession(user.id, readDevice(body)), user: { username, name: user.name } };
  },

  async logout(req) {
    const { session } = await requireUser(req);
    await query('DELETE FROM sessions WHERE token_hash = ?', session);
  },

  async rename(req, body) {
    const { id, username } = await requireUser(req);
    const name = readName(body.name);
    await query('UPDATE users SET name = ? WHERE id = ?', name, id);
    return { user: { username, name } };
  },

  /** Also signs out every other device. */
  async password(req, body) {
    const user = await confirmed(req, body);
    const password = readNewPassword(body.newPassword);
    await batch(
      ['UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), user.id],
      ['DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', user.id, user.session],
    );
  },

  async remove(req, body) {
    await deleteUser((await confirmed(req, body)).id);
  },
};

/** The signed-in user, after they typed their password once more. */
async function confirmed(req, body) {
  const user = await requireUser(req);
  if (await tooManyTries([`confirm ${user.id}`, 10])) throw new Refusal(429, BUSY);
  if (!await checkPassword(readPassword(body.password), user.password_hash)) throw new Refusal(403, 'Wrong password.');
  return user;
}

export default forApps((req, body) => {
  if (!Object.hasOwn(actions, body.action)) throw new Refusal(400, 'Bad request');
  return actions[body.action](req, body);
});
