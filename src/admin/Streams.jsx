import React, { useState } from 'react';
import { CURRENT_APP_VERSION } from '../services/otaService';
import { compareVersions } from '../services/updateCheck';
import { act } from './api';

/** Stops and allows videos for everybody, and sets the oldest app version that may play them. */
export default function Streams({ rules, onChanged, onError }) {
  const [form, setForm] = useState(null); // 'stop' | 'version'
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async (change, done) => {
    setBusy(true);
    setMessage('');
    try {
      await act({ action: 'streams', ...change });
      await onChanged();
      setForm(null);
      setMessage(done);
    } catch (error) {
      if (error.status === 401) onError(error);
      else setMessage(error.message);
    }
    setBusy(false);
  };
  const open = (name, value) => { setForm(name); setText(value); setMessage(''); };
  const saveVersion = (event) => {
    event.preventDefault();
    const minVersion = text.trim();
    if (compareVersions(minVersion, CURRENT_APP_VERSION) > 0) {
      setMessage(`The newest version is ${CURRENT_APP_VERSION}. A higher number would stop videos in every app.`);
      return;
    }
    save({ minVersion }, minVersion ? `Apps older than ${minVersion} can no longer play videos.` : 'Every app version can play videos.');
  };

  return (
    <>
      <p className="stream-state">{rules.off ? 'Videos are stopped for everyone.' : 'Videos are on.'}</p>
      {rules.off && rules.message && <p className="note">People see: “{rules.message}”</p>}
      <p className="note">{rules.minVersion ? `Apps older than ${rules.minVersion} can’t play videos.` : 'No app version is turned off.'}</p>
      <div className="account-actions person-actions">
        {rules.off
          ? <button type="button" className="btn-primary" disabled={busy} onClick={() => save({ off: false }, 'Videos are on again. Open apps notice within a minute.')}>Allow videos again</button>
          : <button type="button" className="btn-secondary" disabled={busy} onClick={() => open('stop', rules.message)}>Stop videos for everyone</button>}
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => open('version', rules.minVersion)}>Turn off old app versions</button>
      </div>
      {form === 'stop' && (
        <form className="account-form" onSubmit={(e) => { e.preventDefault(); save({ off: true, message: text }, 'Stopped. Open apps notice within a minute.'); }}>
          <div className="signin-field">
            <label htmlFor="stop-message">Message people see (optional)</label>
            <input id="stop-message" type="text" autoComplete="off" maxLength={200} placeholder="Videos are paused right now. Please try again later." value={text} onChange={e => setText(e.target.value)} />
          </div>
          <div className="account-actions">
            <button type="submit" className="btn-primary" disabled={busy}>Stop videos</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}
      {form === 'version' && (
        <form className="account-form" onSubmit={saveVersion}>
          <div className="signin-field">
            <label htmlFor="min-version">Oldest version that may play videos</label>
            <input id="min-version" type="text" inputMode="decimal" autoComplete="off" pattern="\d+\.\d+\.\d+" title="Like 1.4.0" placeholder={CURRENT_APP_VERSION} value={text} onChange={e => setText(e.target.value)} />
            <p className="signin-hint">Leave empty to allow every version. Versions before 1.4.0 never contact this server, so they can’t be stopped.</p>
          </div>
          <div className="account-actions">
            <button type="submit" className="btn-primary" disabled={busy}>Save</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}
      <p className="note" role="status">{message}</p>
    </>
  );
}
