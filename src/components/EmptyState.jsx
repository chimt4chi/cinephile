import React from 'react';

/** What a page shows when it has nothing to list: what happened, and the way forward. */
export default function EmptyState({ title, text, children, as: Heading = 'h2' }) {
  return (
    <div className="empty-state">
      <Heading className="empty-state-title">{title}</Heading>
      {text && <p className="empty-state-text">{text}</p>}
      {children && <div className="empty-state-actions">{children}</div>}
    </div>
  );
}
