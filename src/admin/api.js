const headers = { 'X-Cinephile-Admin': '1' };

async function call(address, options) {
  let response;
  try {
    response = await fetch(address, { ...options, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error("Couldn't reach the server. Check your connection.");
  }
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  throw Object.assign(new Error(data?.error || 'The server isn’t responding.'), { status: response.status });
}

export const load = (search) => call(`/api/admin?${new URLSearchParams(search)}`, { headers });
export const act = (body) => call('/api/admin', {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
