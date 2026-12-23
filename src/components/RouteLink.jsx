import React from 'react';
import { buildHash } from '../services/routes';
import { navigate } from '../services/router';

/**
 * A real link to a page in the app, so open-in-new-tab, copy link and middle click work.
 * Plain clicks run `onNavigate` (default: go there) without the browser's own hash handling.
 */
export default function RouteLink({ to, onNavigate, children, ...rest }) {
  const handleClick = (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (onNavigate) onNavigate();
    else navigate(to);
  };
  return (
    <a href={buildHash(to)} onClick={handleClick} draggable={false} {...rest}>
      {children}
    </a>
  );
}
