import { startTransition } from 'react';

// Work that can wait, done one piece at a time while the app is idle
const waiting = [];
let running = false;
const START_MS = 500;
const whenIdle = (work) => (typeof requestIdleCallback === 'function'
  ? requestIdleCallback(work, { timeout: 1500 })
  : setTimeout(work, 50));

function next() {
  const work = waiting.shift();
  if (!work) {
    running = false;
    return;
  }
  startTransition(work);
  whenIdle(next);
}

/** Queues a state update. Returns a function that takes it out of the queue again. */
export function whenIdleUpdate(work) {
  waiting.push(work);
  if (!running) {
    running = true;
    setTimeout(() => whenIdle(next), START_MS);
  }
  return () => {
    const i = waiting.indexOf(work);
    if (i !== -1) waiting.splice(i, 1);
  };
}
