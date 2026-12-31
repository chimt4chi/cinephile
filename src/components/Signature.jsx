import React from 'react';
import './signature.css';

// The maker's branding, shared with the Mujik app: the name in the colours of an evening sky
// over a line of sound.
const NAME = [...'Rohit'];
const WAVE = [3, 6, 4, 9, 5, 11, 7, 12, 6, 10, 5, 8, 4, 3];
const SKY = [[183, 156, 255], [255, 126, 182], [255, 107, 91], [255, 181, 71]];

/** A colour of the evening sky, from violet (0) over pink and coral to amber (1). */
function sky(p) {
  const i = Math.min(2, Math.floor(p * 3));
  return `rgb(${SKY[i].map((c, k) => Math.round(c + (SKY[i + 1][k] - c) * (p * 3 - i))).join(', ')})`;
}

/** The name over its wave. Sized by the font size around it. */
export function MakerName() {
  return (
    <span className="maker-name" aria-hidden="true">
      <span className="maker-letters">
        {NAME.map((letter, i) => (
          <span key={i} style={{ color: sky(i / (NAME.length - 1)), '--i': i }}>{letter}</span>
        ))}
      </span>
      <span className="maker-wave">
        {WAVE.map((h, i) => (
          <span key={i} style={{ height: `${h / 12}em`, backgroundColor: sky(i / (WAVE.length - 1)), '--i': i }} />
        ))}
      </span>
    </span>
  );
}

export default function Signature() {
  return (
    <div className="signature" role="img" aria-label="Rohit made this for people who live for movies">
      <MakerName />
      <span className="signature-text">made this for people<br />who live for movies</span>
    </div>
  );
}
