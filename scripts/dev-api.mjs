// Runs the functions in api/ inside the Vite dev server, the way Vercel runs them, with a local
// database file (data/cinephile.db). ADMIN_PASSWORD and other settings are read from .env.local.
import fs from 'node:fs';

const MAX_BODY = 1000000;

/** Adds the parts of Vercel's request and response that the functions use. */
export async function serve(handler, req, res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) { res.statusCode = 413; res.end(); return; }
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  const isJson = /^application\/json/.test(req.headers['content-type'] || '');
  Object.defineProperty(req, 'body', { get: () => (isJson && text ? JSON.parse(text) : text || undefined) });
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (data) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(data)); return res; };
  await handler(req, res);
}

export default function devApi() {
  return {
    name: 'cinephile-dev-api',
    apply: 'serve',
    configureServer(server) {
      if (fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/api\/([a-z]+)(?:\?|$)/.exec(req.originalUrl || req.url)?.[1];
        if (!name || !fs.existsSync(`api/${name}.js`)) return next();
        try {
          const { default: handler } = await server.ssrLoadModule(`/api/${name}.js`);
          await serve(handler, req, res);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
