import React, { useState } from 'react';
import { clock, count, loadBars } from './format';

const HEIGHT = 140;

/** The next round number, so the scale's top line has a readable label. */
function roundUp(n) {
  const step = 10 ** Math.floor(Math.log10(Math.max(n, 1)));
  return [1, 2, 5, 10].map(m => m * step).find(v => v >= n);
}

/** Requests to the server over the last day, one bar for every half hour. */
export default function LoadChart({ buckets, now }) {
  const [at, setAt] = useState(null);
  const bars = loadBars(buckets, now);
  const top = roundUp(Math.max(4, ...bars.map(b => b.requests)));
  const total = bars.reduce((n, b) => n + b.requests, 0);
  const errors = bars.reduce((n, b) => n + b.errors, 0);
  const ms = bars.reduce((n, b) => n + b.totalMs, 0);
  const slowest = Math.max(...bars.map(b => b.maxMs));
  const hour = buckets.filter(b => b.bucket > now - 65 * 60000).reduce((n, b) => n + b.requests, 0);
  const shown = bars[at];

  return (
    <>
      <dl className="facts">
        <div><dt>Requests, last hour</dt><dd>{count(hour)}</dd></div>
        <div><dt>Requests, last 24 hours</dt><dd>{count(total)}</dd></div>
        <div><dt>Average response</dt><dd>{total ? `${count(Math.round(ms / total))} ms` : '–'}</dd></div>
        <div><dt>Slowest response</dt><dd>{total ? `${count(slowest)} ms` : '–'}</dd></div>
        <div><dt>Failed requests</dt><dd>{count(errors)}</dd></div>
      </dl>
      <p className="chart-title" aria-live="off">
        {shown
          ? `${clock(shown.at)} to ${clock(shown.at + 30 * 60000)}: ${count(shown.requests)} requests${shown.requests ? `, ${count(Math.round(shown.totalMs / shown.requests))} ms average` : ''}${shown.errors ? `, ${count(shown.errors)} failed` : ''}`
          : 'Requests every half hour'}
      </p>
      <div className="chart" style={{ height: HEIGHT }} onPointerLeave={() => setAt(null)} role="img"
        aria-label={`Requests every half hour over the last day. ${count(total)} in total, at most ${count(Math.max(...bars.map(b => b.requests)))} in half an hour.`}>
        <span className="chart-line" style={{ bottom: '100%' }}>{count(top)}</span>
        <span className="chart-line" style={{ bottom: '50%' }}>{count(top / 2)}</span>
        {bars.map((b, i) => (
          <span key={b.at} className={`chart-slot ${at === i ? 'active' : ''}`} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)}>
            <span style={{ height: b.requests ? `max(2px, ${(b.requests / top) * 100}%)` : 0 }} />
          </span>
        ))}
      </div>
      <div className="chart-times" aria-hidden="true">
        {[0, 12, 24, 36].map(i => <span key={i}>{clock(bars[i].at)}</span>)}
        <span>Now</span>
      </div>
    </>
  );
}
