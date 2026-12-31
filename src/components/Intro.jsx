import React, { useCallback, useEffect, useState } from 'react';
import { Heart, Play } from 'lucide-react';
import { useBackHandler } from '../services/backStack';
import { MakerName } from './Signature';

const SHOW_MS = 2600;
const LEAVE_MS = 500;
const OPENED_KEY = 'cinephile_opened';

/**
 * Only when the app is opened, not when a page is refreshed. A link straight to a video skips it
 * too: the video would start playing behind it.
 */
function shouldShow() {
  try {
    const before = sessionStorage.getItem(OPENED_KEY);
    sessionStorage.setItem(OPENED_KEY, '1');
    return !before && !window.location.hash.startsWith('#/watch/');
  } catch {
    return false;
  }
}
// Decided once per page load, so rendering twice can't change the answer
const SHOW = shouldShow();

/** The opening: "developed with ♥ by Rohit", over the app while it loads. A tap or key skips it. */
export default function Intro() {
  const [stage, setStage] = useState(SHOW ? 'on' : 'gone'); // on -> leaving -> gone
  const leave = useCallback(() => setStage(s => (s === 'on' ? 'leaving' : s)), []);

  useEffect(() => {
    if (stage === 'gone') return undefined;
    const timer = stage === 'on' ? setTimeout(leave, SHOW_MS) : setTimeout(() => setStage('gone'), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [stage, leave]);

  // A key press skips the opening instead of acting on the page hidden behind it
  useEffect(() => {
    if (stage !== 'on') return undefined;
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      leave();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [stage, leave]);
  useBackHandler(stage === 'on', leave);

  if (stage === 'gone') return null;
  return (
    <div className={`intro ${stage === 'leaving' ? 'is-leaving' : ''}`} onClick={leave}>
      <div className="intro-content" role="img" aria-label="Cinephile, developed with love by Rohit">
        <span className="intro-mark"><Play fill="currentColor" /></span>
        <span className="intro-line">
          <span>developed with</span>
          <span className="intro-heart"><Heart fill="currentColor" /></span>
          <span>by</span>
        </span>
        <MakerName />
      </div>
    </div>
  );
}
