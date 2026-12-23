import React from 'react';

/** On/off switch with its label. A plain button, so it also works with a TV remote. */
export default function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="toggle" onClick={() => onChange(!checked)}>
      <span>{label}</span>
      <span className="toggle-track" aria-hidden="true" />
    </button>
  );
}
