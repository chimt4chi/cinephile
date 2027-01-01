import test from 'node:test';
import assert from 'node:assert/strict';

process.env.CINEPHILE_DB_FILE = ':memory:';
process.env.ADMIN_PASSWORD = 'dashboard-test-password';
delete process.env.TURSO_DATABASE_URL;
delete process.env.VERCEL;
const [{ default: auth }, { default: activity }, { default: admin }, { query }] = await Promise.all([
  import('../api/auth.js'), import('../api/activity.js'), import('../api/admin.js'), import('../api/_lib/db.js'),
]);

async function call(handler, { method = 'POST', body, token, url = '/', headers = {} } = {}) {
  const out = { headers: {} };
  const res = {
    setHeader(name, value) { out.headers[name] = value; },
    status(code) { out.status = code; return this; },
    json(data) { out.data = data; return this; },
    end() { return this; },
  };
  await handler({
    method, url, body, headers: { 'x-real-ip': '10.0.0.1', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
  }, res);
  return out;
}
const register = (username, more) => call(auth, { body: { action: 'register', name: 'Asha Rao', username, password: 'correct horse', ...more } });
const login = (username, password) => call(auth, { body: { action: 'login', username, password } });

const owner = { 'x-cinephile-admin': '1' };
async function dashboard() {
  const entered = await call(admin, { body: { action: 'enter', password: process.env.ADMIN_PASSWORD }, headers: owner });
  owner.cookie = entered.headers['Set-Cookie'].split(';')[0];
  return (view) => call(admin, { method: 'GET', url: `/api/admin?${view}`, headers: owner });
}

test('an account keeps its name, and usernames are unique whatever their case', async () => {
  const made = await register('Asha.Rao');
  assert.equal(made.status, 200);
  assert.deepEqual(made.data.user, { username: 'asha.rao', name: 'Asha Rao' });
  assert.equal((await register('ASHA.RAO')).status, 409);
  const back = await login(' asha.RAO ', 'correct horse');
  assert.equal(back.data.user.name, 'Asha Rao');
  const renamed = await call(auth, { token: back.data.token, body: { action: 'rename', name: '  Asha \u202e R ' } });
  assert.equal(renamed.data.user.name, 'Asha R');
});

test('neither passwords nor tokens are stored', async () => {
  const { data } = await register('secret');
  const everything = JSON.stringify([await query('SELECT * FROM users'), await query('SELECT * FROM sessions')]);
  assert.ok(!everything.includes('correct horse'));
  assert.ok(!everything.includes(data.token));
});

test('bad input is refused', async () => {
  for (const more of [{ name: ' ' }, { name: 'x'.repeat(41) }, { username: 'a b' }, { username: 'ab' }, { password: 'short' }, { password: { a: 1 } }]) {
    assert.equal((await register('valid', more)).status, 400, JSON.stringify(more));
  }
  assert.equal((await call(auth, { body: { action: 'constructor' } })).status, 400);
  assert.equal((await call(auth, { body: 'text' })).status, 400);
});

test('the installed apps may call the server from their own origins', async () => {
  const { status, headers } = await call(activity, { method: 'OPTIONS' });
  assert.equal(status, 204);
  assert.equal(headers['Access-Control-Allow-Origin'], '*');
  assert.match(headers['Access-Control-Allow-Headers'], /Authorization/);
  assert.equal((await call(admin, { method: 'OPTIONS' })).headers['Access-Control-Allow-Origin'], undefined);
});

test('guessing a password is stopped, even with the right one at the end', async () => {
  await register('guessed');
  assert.equal((await login('nobody', 'x')).data.error, (await login('guessed', 'x')).data.error);
  for (let i = 0; i < 9; i++) assert.equal((await login('guessed', `wrong ${i}`)).status, 403);
  assert.equal((await login('guessed', 'correct horse')).status, 429);
});

test('watching is recorded, and only time that was really watched counts', async (t) => {
  let now = Date.UTC(2030, 0, 1, 12);
  t.mock.method(Date, 'now', () => now);
  const { data: { token } } = await register('viewer', { name: 'Viewer' });
  const report = (watching) => call(activity, { token, body: { platform: 'tv', version: '1.4.0', watching } });
  const show = { key: 'tt1', type: 'tv', title: 'A Show', season: 1, episode: 2, position: 60, duration: 3000, playing: true };
  assert.equal((await report(show)).status, 200);
  now += 60000;
  await report({ ...show, position: 120 });
  now += 60 * 60000; // the app was closed for an hour
  await report({ ...show, position: 130 });
  now += 60000;
  await report({ ...show, playing: false });

  const see = await dashboard();
  const { data } = await see('view=overview');
  const person = data.people.find(p => p.username === 'viewer');
  assert.equal(person.seconds, 60);
  assert.equal(data.online[0].watching.title, 'A Show');
  assert.equal(data.online[0].watching.playing, false);
  assert.equal(data.counts.online, 1);
  assert.ok(data.load.reduce((n, b) => n + b.requests, 0) >= 5);
  assert.equal(data.top[0].title, 'A Show');
  const { data: detail } = await see(`view=person&id=${person.id}`);
  assert.equal(detail.history[0].episode, 2);
  assert.ok(!JSON.stringify([data, detail]).includes('scrypt$'));

  now += 91 * 24 * 60 * 60000;
  await login('asha.rao', 'correct horse');
  assert.deepEqual(await query('SELECT * FROM plays'), []);
});

test('the dashboard is closed without its password', async () => {
  assert.equal((await call(admin, { method: 'GET', headers: { 'x-cinephile-admin': '1' } })).status, 401);
  assert.equal((await call(admin, { method: 'GET', headers: { cookie: owner.cookie } })).status, 403);
  const { data: { token } } = await register('curious');
  assert.equal((await call(admin, { method: 'GET', token, headers: { 'x-cinephile-admin': '1' } })).status, 401);
  const expected = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_PASSWORD = '';
  assert.equal((await call(admin, { body: { action: 'enter', password: '' }, headers: { 'x-cinephile-admin': '1' } })).status, 403);
  process.env.ADMIN_PASSWORD = expected;
});

test('the owner can stop videos for everyone, one person or old apps', async () => {
  const see = await dashboard();
  const { data: { token } } = await register('streamer');
  const { id } = (await see('view=overview')).data.people.find(p => p.username === 'streamer');
  const act = (body) => call(admin, { body, headers: owner });
  const watching = { key: 'tt2', type: 'movie', title: 'A Film', playing: true };
  const report = (more) => call(activity, { token, body: { platform: 'android', version: '1.5.0', knowsStops: true, watching, ...more } });
  assert.equal((await report()).data.stop, null);

  assert.equal((await act({ action: 'streams', off: true, message: 'Back at 9.' })).status, 200);
  await query('DELETE FROM plays');
  assert.deepEqual((await report()).data, { stop: 'Back at 9.' });
  assert.deepEqual(await query('SELECT * FROM plays'), []);
  assert.equal((await act({ action: 'streams', off: false })).status, 200);
  assert.equal((await report()).data.stop, null);

  await act({ action: 'stopvideo', id });
  assert.match((await report()).data.stop, /^Stream failed/);
  assert.ok((await see(`view=person&id=${id}`)).data.user.stopped_at);
  await act({ action: 'allowvideo', id });
  assert.equal((await report()).data.stop, null);

  assert.equal((await act({ action: 'streams', minVersion: 'newest' })).status, 400);
  await act({ action: 'streams', minVersion: '1.10.0' });
  assert.match((await report({ version: '1.9.9' })).data.stop, /Update Cinephile/);
  assert.equal((await report({ version: '1.10.0' })).data.stop, null);
  assert.equal((await report({ platform: 'web', version: '1.4.0' })).data.stop, null);

  // 1.4.0 can't show a stop. Nobody is signed out or kept from signing in because of one.
  const old = { platform: 'android', version: '1.4.0', knowsStops: undefined };
  assert.equal((await report(old)).status, 200);
  assert.equal((await query('SELECT watching FROM sessions WHERE version = ? AND watching IS NOT NULL', '1.4.0')).map(r => JSON.parse(r.watching).playing).at(-1), true);
  await act({ action: 'stopvideo', id });
  await act({ action: 'streams', off: true, message: '' });
  assert.equal((await login('streamer', 'correct horse')).status, 200);
  assert.equal((await register('newcomer', old)).status, 200);
  assert.match((await report()).data.stop, /^Stream failed/);
  await act({ action: 'allowvideo', id });
  await act({ action: 'streams', off: false });
  await act({ action: 'streams', minVersion: '' });
  assert.equal((await login('streamer', 'correct horse')).status, 200);
});

test('the owner can block, reset and delete; the person can leave', async () => {
  const see = await dashboard();
  const { data: { token } } = await register('member');
  const { id } = (await see('view=overview')).data.people.find(p => p.username === 'member');
  const act = (action, more) => call(admin, { body: { action, id, ...more }, headers: owner });

  await act('block');
  assert.equal((await call(activity, { token, body: {} })).status, 401);
  assert.equal((await login('member', 'correct horse')).status, 403);
  await act('unblock');
  await act('password', { password: 'a new password' });
  assert.equal((await login('member', 'correct horse')).status, 403);
  const { data } = await login('member', 'a new password');
  assert.equal((await call(auth, { token: data.token, body: { action: 'remove', password: 'wrong' } })).status, 403);
  assert.equal((await call(auth, { token: data.token, body: { action: 'remove', password: 'a new password' } })).status, 200);
  assert.equal((await call(activity, { token: data.token, body: {} })).status, 401);
  assert.equal((await act('block')).status, 404);
});
