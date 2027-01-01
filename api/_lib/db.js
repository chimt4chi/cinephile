// The database: Turso (SQLite over HTTP) when TURSO_DATABASE_URL is set, else a local file for
// development and tests. Files in folders starting with "_" are not served by Vercel.

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, name TEXT NOT NULL, password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL, seen_at INTEGER, blocked_at INTEGER)`,
  // One row per signed-in device, with what is on its screen right now
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'web', version TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, seen_at INTEGER NOT NULL, watching TEXT)`,
  'CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)',
  'CREATE INDEX IF NOT EXISTS sessions_seen ON sessions (seen_at)',
  // What each person watched: one row per title or episode per day
  `CREATE TABLE IF NOT EXISTS plays (
    user_id TEXT NOT NULL, title_key TEXT NOT NULL, season INTEGER NOT NULL, episode INTEGER NOT NULL, day INTEGER NOT NULL,
    type TEXT NOT NULL, title TEXT NOT NULL, poster TEXT, started_at INTEGER NOT NULL, last_at INTEGER NOT NULL,
    seconds INTEGER NOT NULL DEFAULT 0, position INTEGER NOT NULL DEFAULT 0, duration INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, title_key, season, episode, day))`,
  'CREATE INDEX IF NOT EXISTS plays_last ON plays (last_at)',
  // Requests to this server, in five-minute buckets
  `CREATE TABLE IF NOT EXISTS load (
    bucket INTEGER PRIMARY KEY, requests INTEGER NOT NULL, errors INTEGER NOT NULL, total_ms INTEGER NOT NULL, max_ms INTEGER NOT NULL)`,
  'CREATE TABLE IF NOT EXISTS attempts (who TEXT NOT NULL, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS attempts_who ON attempts (who, at)',
  // People whose videos are turned off, and what applies to everybody (see streams.js)
  'CREATE TABLE IF NOT EXISTS stream_stops (user_id TEXT PRIMARY KEY, at INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS settings (name TEXT PRIMARY KEY, value TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS admin_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)',
];

export class NotConfigured extends Error {}

const toArg = (a) => {
  if (a == null) return { type: 'null' };
  if (typeof a === 'number') return Number.isInteger(a) ? { type: 'integer', value: String(a) } : { type: 'float', value: a };
  return { type: 'text', value: String(a) };
};
const fromValue = (v) => {
  if (v.type === 'null') return null;
  return v.type === 'integer' || v.type === 'float' ? Number(v.value) : String(v.value ?? '');
};

function turso(address, token) {
  const base = address.replace(/^libsql:\/\//, 'https://').replace(/\/+$/, '');
  return async (statements) => {
    const response = await fetch(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        requests: [
          ...statements.map(([sql, ...args]) => ({ type: 'execute', stmt: { sql, args: args.map(toArg) } })),
          { type: 'close' },
        ],
      }),
    });
    if (!response.ok) throw new Error(`Database error ${response.status}`);
    const { results = [] } = await response.json();
    return statements.map((_, i) => {
      if (results[i]?.type !== 'ok') throw new Error(`Database error: ${results[i]?.error?.message || 'unknown'}`);
      const { cols = [], rows = [] } = results[i].response?.result || {};
      return rows.map(row => Object.fromEntries(cols.map((c, k) => [c.name, fromValue(row[k])])));
    });
  };
}

async function localFile() {
  const { DatabaseSync } = await import('node:sqlite');
  const file = process.env.CINEPHILE_DB_FILE || 'data/cinephile.db';
  if (file !== ':memory:') {
    const [fs, path] = await Promise.all([import('node:fs'), import('node:path')]);
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  return async (statements) => statements.map(([sql, ...args]) => db.prepare(sql).all(...args.map(a => a ?? null)));
}

let ready = null;

async function open() {
  const { TURSO_DATABASE_URL: address, TURSO_AUTH_TOKEN: token, VERCEL } = process.env;
  if (!address && VERCEL) throw new NotConfigured('Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in the Vercel project.');
  const run = address ? turso(address, token) : await localFile();
  await run(SCHEMA.map(sql => [sql]));
  return run;
}

/** Runs [sql, ...args] statements in order; resolves to one list of rows for each. */
export async function batch(...statements) {
  // A failed start (network, wrong address) must not be remembered
  ready ??= open().catch((error) => { ready = null; throw error; });
  return (await ready)(statements);
}

/** One statement's rows. */
export const query = async (sql, ...args) => (await batch([sql, ...args]))[0];
