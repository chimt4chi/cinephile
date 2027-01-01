import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { act, load } from './api';
import { ago, date, length, platformName, titleOf } from './format';

/** One person: their history, devices, and what the owner can do with the account. */
export default function PersonView({ id, onBack, onError }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null); // 'password' | 'remove'
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => load({ view: 'person', id }).then(setData).catch(onError), [id, onError]);
  useEffect(() => { refresh(); }, [refresh]);
  if (!data) return <div className="view-fallback"><div className="spinner" role="status" aria-label="Loading" /></div>;

  const { user, history, devices } = data;
  const run = async (action, done, extra = {}) => {
    setBusy(true);
    setMessage('');
    try {
      await act({ action, id, ...extra });
      if (action === 'remove') { onBack(); return; }
      setForm(null);
      setPassword('');
      setMessage(done);
      await refresh();
    } catch (error) {
      if (error.status === 401) onError(error);
      else setMessage(error.message);
    }
    setBusy(false);
  };

  return (
    <>
      <button type="button" className="text-btn" onClick={onBack}><ArrowLeft size={17} />All people</button>
      <h1>{user.name}</h1>
      <p className="note">{user.username} · joined {date(user.created_at)} · last seen {ago(user.seen_at).toLowerCase()}{user.blocked_at ? ' · blocked' : ''}{user.stopped_at ? ' · videos off' : ''}</p>

      <div className="account-actions person-actions">
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm('password')}>Set new password</button>
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => run('signout', 'Signed out on every device.')}>Sign out everywhere</button>
        {user.stopped_at
          ? <button type="button" className="btn-secondary" disabled={busy} onClick={() => run('allowvideo', 'They can play videos again.')}>Allow videos</button>
          : <button type="button" className="btn-secondary" disabled={busy} onClick={() => run('stopvideo', 'Videos are off for them. Open apps notice within a minute.')}>Stop videos</button>}
        {user.blocked_at
          ? <button type="button" className="btn-secondary" disabled={busy} onClick={() => run('unblock', 'Unblocked. They can sign in again.')}>Unblock</button>
          : <button type="button" className="btn-secondary" disabled={busy} onClick={() => run('block', 'Blocked and signed out.')}>Block</button>}
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => setForm('remove')}>Delete account</button>
      </div>
      <p className="note" role="status">{message}</p>

      {form === 'password' && (
        <form className="account-form" onSubmit={(e) => { e.preventDefault(); run('password', 'Password set. Send it to them; they can change it in Settings.', { password }); }}>
          <div className="signin-field">
            <label htmlFor="new-password">New password (at least 8 characters)</label>
            <input id="new-password" type="text" autoComplete="off" minLength={8} maxLength={200} required value={password} onChange={e => setPassword(e.target.value)} />
          </div>
          <div className="account-actions">
            <button type="submit" className="btn-primary" disabled={busy}>Set password</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}
      {form === 'remove' && (
        <div className="account-form">
          <p>This deletes {user.name}’s account and everything they watched. It can’t be undone.</p>
          <div className="account-actions">
            <button type="button" className="btn-primary" disabled={busy} onClick={() => run('remove')}>Delete for good</button>
            <button type="button" className="btn-secondary" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      <section>
        <h2>Watched in the last 90 days</h2>
        {history.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Title</th><th>Day</th><th>Time watched</th><th>Reached</th></tr></thead>
              <tbody>
                {history.map(h => (
                  <tr key={[h.title_key, h.season, h.episode, h.day].join()}>
                    <td>{titleOf(h)}</td>
                    <td>{date(h.last_at)}</td>
                    <td>{length(h.seconds)}</td>
                    <td>{h.duration ? `${Math.min(100, Math.round((h.position / h.duration) * 100))}%` : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="note">Nothing yet.</p>}
      </section>

      <section>
        <h2>Signed-in devices</h2>
        {devices.length ? (
          <ul className="devices">{devices.map((d, i) => <li key={i}>{platformName(d.platform)} {d.version} <span className="note">{ago(d.seen_at)}</span></li>)}</ul>
        ) : <p className="note">None.</p>}
      </section>
    </>
  );
}
