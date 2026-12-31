import { NotConfigured, batch } from './db.js';

const BUCKET_MS = 5 * 60 * 1000;
const MAX_BODY = 10000;

/** An answer that is not a success; its message is shown to the person. */
export class Refusal extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Vercel sets this header itself, so a visitor can't make it up. */
export const addressOf = (req) => String(req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown');

export const bearer = (req) => /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || '')?.[1] || null;

function readBody(req) {
  let body;
  try {
    body = req.body; // Vercel parses it here, and throws when it isn't valid JSON
  } catch {
    throw new Refusal(400, 'Bad request');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > MAX_BODY) {
    throw new Refusal(400, 'Bad request');
  }
  return body;
}

const recordLoad = (ms, failed) => batch([
  `INSERT INTO load (bucket, requests, errors, total_ms, max_ms) VALUES (?1, 1, ?2, ?3, ?3)
   ON CONFLICT (bucket) DO UPDATE SET requests = requests + 1, errors = errors + ?2, total_ms = total_ms + ?3, max_ms = MAX(max_ms, ?3)`,
  Math.floor(Date.now() / BUCKET_MS) * BUCKET_MS, failed ? 1 : 0, ms,
]);

/** Runs `run(req, body, res)`, answers with what it returns, and turns errors into answers. */
async function answer(req, res, run, counted) {
  const started = Date.now();
  let status = 200;
  let data;
  try {
    data = await run(req, req.method === 'POST' ? readBody(req) : null, res);
  } catch (error) {
    if (error instanceof Refusal) status = error.status;
    else {
      status = error instanceof NotConfigured ? 503 : 500;
      console.error(error);
    }
    data = { error: status < 500 ? error.message : 'Cinephile’s server isn’t responding. Try again in a minute.' };
  }
  if (counted && status !== 503) {
    // Before answering: a serverless function may be paused as soon as it has answered
    await recordLoad(Date.now() - started, status >= 500).catch(error => console.error(error));
  }
  return res.status(status).json(data ?? { ok: true });
}

/** An endpoint for the apps. They live on other origins and sign in with a token, never a cookie. */
export const forApps = (run) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.status(204).end();
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  return answer(req, res, run, true);
};

/** An endpoint for the dashboard: this site only. Another page can't send the header without permission. */
export const forOwner = (run) => async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.headers['x-cinephile-admin'] !== '1') return res.status(403).json({ error: 'Not allowed' });
  if (req.method !== 'POST' && req.method !== 'GET') return res.status(405).json({ error: 'Not allowed' });
  return answer(req, res, run, false);
};
