import React, { useEffect, useState } from 'react';
import { ArrowBigUp, Delete, Space } from 'lucide-react';

const KEYS = [...'abcdefghijklmnopqrstuvwxyz1234567890'];
const SYMBOLS = [...'._-@!?#$%&*+=/\\|:;,\'"()[]{}<>~^`'];

/**
 * On-screen keyboard for the remote. A real keyboard, if one is attached, types too.
 * `full` adds capitals and symbols, for names and passwords.
 */
export default function TvKeyboard({ value, onChange, full = false }) {
  const [capitals, setCapitals] = useState(false);
  const [symbols, setSymbols] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || (e.altKey && !full)) return;
      const types = full ? /^[^\p{C}]$/u : /^[\p{L}\p{N}' -]$/u;
      if (e.key === 'Backspace') onChange(value.slice(0, -1));
      else if (types.test(e.key) && !(e.key === ' ' && document.activeElement?.tagName === 'BUTTON')) onChange(value + e.key);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [value, onChange, full]);

  const keys = symbols ? SYMBOLS : KEYS.map(k => (capitals ? k.toUpperCase() : k));
  return (
    <div className="tv-keyboard" role="group" aria-label="Keyboard">
      {keys.map((k, i) => (
        <button key={i} type="button" className="tv-key" data-tv-autofocus={i === 0 ? '' : undefined} onClick={() => onChange(value + k)}>{k}</button>
      ))}
      <button type="button" className="tv-key wide" onClick={() => onChange(`${value} `)} aria-label="Space"><Space size={18} /></button>
      <button type="button" className="tv-key wide" onClick={() => onChange(value.slice(0, -1))} aria-label="Delete"><Delete size={18} /></button>
      <button type="button" className="tv-key wide" onClick={() => onChange('')}>Clear</button>
      {full && (
        <>
          <button type="button" className="tv-key half" aria-pressed={capitals} aria-label="Capitals" onClick={() => { setSymbols(false); setCapitals(c => !c); }}>
            <ArrowBigUp size={18} fill={capitals ? 'currentColor' : 'none'} />
          </button>
          <button type="button" className="tv-key half" aria-pressed={symbols} onClick={() => setSymbols(s => !s)}>{symbols ? 'abc' : '#+='}</button>
        </>
      )}
    </div>
  );
}
