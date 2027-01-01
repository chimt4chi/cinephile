import { useSyncExternalStore } from 'react';

// Why videos can't be played right now (text to show), or null when they can. The server says so
// in its answer to each activity report. Remembered, so reopening the app doesn't forget it.

const KEY = 'cinephile_stream_stop';
const listeners = new Set();
let stop = read();

function read() {
  try {
    return localStorage.getItem(KEY) || null;
  } catch {
    return null;
  }
}

export function setStreamStop(next) {
  const text = typeof next === 'string' && next ? next : null;
  if (text === stop) return;
  stop = text;
  try {
    if (text) localStorage.setItem(KEY, text);
    else localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable (private mode): known until the app is closed
  }
  listeners.forEach(l => l());
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useStreamStop = () => useSyncExternalStore(subscribe, () => stop);
