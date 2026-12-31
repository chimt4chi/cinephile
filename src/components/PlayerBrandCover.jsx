import React, { useEffect, useRef } from 'react';

/**
 * Website only: blurs the provider's name in the top-right corner of the embedded player, which
 * a page can't reach into. The installed apps remove it inside the player (public/player-frame.js).
 */
export default function PlayerBrandCover() {
  const ref = useRef(null);

  // The player's own full screen covers the page, except for things opened on top afterwards
  useEffect(() => {
    const onChange = () => {
      const el = ref.current;
      if (!el?.showPopover) return;
      if (document.fullscreenElement?.matches('.player-frame')) {
        el.setAttribute('popover', 'manual');
        el.showPopover();
      } else {
        el.removeAttribute('popover');
      }
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  return <div ref={ref} className="player-brand-cover" aria-hidden="true" />;
}
