import React, { useEffect } from 'react';
import { Delete, Space } from 'lucide-react';

const KEYS = [...'abcdefghijklmnopqrstuvwxyz1234567890'];

/** On-screen keyboard for the remote. A real keyboard, if one is attached, types too. */
export default function TvKeyboard({ value, onChange }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Backspace') onChange(value.slice(0, -1));
      else if (/^[\p{L}\p{N}' -]$/u.test(e.key) && !(e.key === ' ' && document.activeElement?.tagName === 'BUTTON')) onChange(value + e.key);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [value, onChange]);

  return (
    <div className="tv-keyboard" role="group" aria-label="Keyboard">
      {KEYS.map((k, i) => (
        <button key={k} type="button" className="tv-key" data-tv-autofocus={i === 0 ? '' : undefined} onClick={() => onChange(value + k)}>{k}</button>
      ))}
      <button type="button" className="tv-key wide" onClick={() => onChange(`${value} `)} aria-label="Space"><Space size={18} /></button>
      <button type="button" className="tv-key wide" onClick={() => onChange(value.slice(0, -1))} aria-label="Delete"><Delete size={18} /></button>
      <button type="button" className="tv-key wide" onClick={() => onChange('')}>Clear</button>
    </div>
  );
}
