import React, { useState } from 'react';

/** A title's own logo art where there is one, otherwise its name set in type. */
export default function TitleLogo({ item, as: Tag = 'h1', className = '' }) {
  const [failed, setFailed] = useState(false);
  const useLogo = item.logo && !failed;
  return (
    <Tag className={`title-logo ${useLogo ? 'has-art' : ''} ${className}`}>
      {useLogo ? <img src={item.logo} alt={item.title} onError={() => setFailed(true)} draggable={false} /> : item.title}
    </Tag>
  );
}
