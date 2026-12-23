import React from 'react';
import { ChevronRight } from 'lucide-react';
import RouteLink from './RouteLink';

/** Row heading. With `to`, the heading itself leads to the full list. */
export default function SectionHeader({ title, to = null, action = null }) {
  return (
    <div className="section-header">
      <h2 className="section-title">
        {to ? (
          <RouteLink to={to} className="section-title-link">
            {title}
            <ChevronRight size={18} aria-hidden="true" />
          </RouteLink>
        ) : title}
      </h2>
      {action}
    </div>
  );
}
