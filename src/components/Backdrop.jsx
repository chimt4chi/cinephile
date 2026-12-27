import React, { useEffect, useState } from 'react';

/**
 * Full-size artwork that can change. A new picture is downloaded and decoded first and then
 * faded in over the one before it, so there is never a blank or half-drawn frame.
 */
export default function Backdrop({ sources }) {
  const wanted = sources.filter(Boolean).join('\n');
  const [layers, setLayers] = useState([]); // [previous, current]

  useEffect(() => {
    let active = true;
    (async () => {
      for (const src of wanted.split('\n').filter(Boolean)) {
        const img = new Image();
        img.src = src;
        try {
          await img.decode();
        } catch {
          continue; // missing: try the next one
        }
        if (active) setLayers(prev => (prev.at(-1) === src ? prev : [...prev.slice(-1), src]));
        return;
      }
      if (active) setLayers([]);
    })();
    return () => { active = false; };
  }, [wanted]);

  return layers.map(src => <img key={src} src={src} alt="" className="backdrop-layer" draggable={false} />);
}
