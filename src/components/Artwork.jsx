import React, { useState } from 'react';

/**
 * Image that works through `sources` as they fail, and ends on a tile with the title's name
 * rather than a broken or blank picture. Give it a `key` if the title it shows can change.
 */
export default function Artwork({ sources, label = '', className = '', eager = false }) {
  const [failed, setFailed] = useState(0);
  const src = sources.filter(Boolean)[failed];

  if (!src) return <span className={`artwork-fallback ${className}`} aria-hidden="true">{label}</span>;
  return (
    <img
      src={src}
      alt=""
      className={className}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
      draggable={false}
      onError={() => setFailed(n => n + 1)}
    />
  );
}
