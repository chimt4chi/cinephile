import { useSyncExternalStore } from 'react';
import { isNativeApp } from './native';
import { isDesktopApp } from './desktop';
import { isTv } from './tv';
import { CURRENT_APP_VERSION } from './otaService';

// Who is signed in on this device. The token is kept here; the server stores only its hash.

const KEY = 'cinephile_account';
// The installed apps are not served by the website, so they need its full address
const SERVER = isNativeApp || isDesktopApp ? 'https://cinephile-theta.vercel.app' : '';
const TIMEOUT_MS = 20000;

const listeners = new Set();
let account = read();

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.token && saved.user?.name ? saved : null;
  } catch {
    return null;
  }
}

function store(next) {
  account = next;
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable (private mode): signed in until the app is closed
  }
  listeners.forEach(l => l());
}

// Signing in or out in one tab does so in the others
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    account = read();
    listeners.forEach(l => l());
  });
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** { username, name } of the signed-in person, or null. */
export const useUser = () => useSyncExternalStore(subscribe, () => account?.user ?? null);
export const isSignedIn = () => Boolean(account);

const device = () => ({
  platform: isTv() ? 'tv' : isNativeApp ? 'android' : isDesktopApp ? 'windows' : 'web',
  version: CURRENT_APP_VERSION,
  // This version shows why when videos are stopped (api/_lib/streams.js)
  knowsStops: true,
});

/** Calls the server. Throws an Error whose message can be shown as it is. */
export async function post(endpoint, body) {
  const token = account?.token;
  let response;
  try {
    response = await fetch(`${SERVER}/api/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ ...device(), ...body }),
      credentials: 'omit',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("Couldn't reach Cinephile. Check your connection, then try again.");
  }
  const data = await response.json().catch(() => null);
  // Signed out from the dashboard or another device. Never because of a connection problem.
  if (response.status === 401 && token && account?.token === token) store(null);
  if (!response.ok || !data) throw new Error(data?.error || "Cinephile's server isn't responding. Try again in a minute.");
  return data;
}

export const signIn = async (fields) => store(await post('auth', { action: 'login', ...fields }));
export const signUp = async (fields) => store(await post('auth', { action: 'register', ...fields }));

export function signOut() {
  post('auth', { action: 'logout' }).catch(() => {});
  store(null);
}

export async function rename(name) {
  const { user } = await post('auth', { action: 'rename', name });
  if (account) store({ ...account, user });
}

export const changePassword = (password, newPassword) => post('auth', { action: 'password', password, newPassword });

export async function deleteAccount(password) {
  await post('auth', { action: 'remove', password });
  store(null);
}
