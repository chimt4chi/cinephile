import React, { useState } from 'react';
import { changePassword, deleteAccount, rename, signOut, useUser } from '../services/account';
import { isTv } from '../services/tv';
import '../views/signin.css';

const FORMS = {
  name: {
    button: 'Save name', done: 'Name saved.',
    fields: [['name', 'Name', 'text', 'name']],
    run: (v) => rename(v.name),
  },
  password: {
    button: 'Change password', done: 'Password changed. Your other devices were signed out.',
    fields: [['password', 'Current password', 'password', 'current-password'], ['next', 'New password (at least 8 characters)', 'password', 'new-password']],
    run: (v) => changePassword(v.password, v.next),
  },
  remove: {
    button: 'Delete account for good',
    note: 'This deletes your account and the record of what you watched. It can’t be undone.',
    fields: [['password', 'Your password', 'password', 'current-password']],
    run: (v) => deleteAccount(v.password),
  },
};

export default function AccountSetting() {
  const user = useUser();
  const [open, setOpen] = useState(null);
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const form = FORMS[open];
  if (!user) return null;

  const show = (name) => {
    setOpen(name === open ? null : name);
    setValues(name === 'name' ? { name: user.name } : {});
    setError('');
    setDone('');
  };
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await form.run(values);
      setDone(form.done || '');
      setOpen(null);
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  };

  return (
    <div className="setting">
      <div className="setting-text">
        <h2>{user.name}</h2>
        <p>Signed in as {user.username}. When you use Cinephile and what you watch is recorded with your name, and what you watched is deleted after 90 days.</p>
      </div>
      <div className="account-actions">
        {/* Typing is slow with a remote: these are for a phone or computer */}
        {!isTv() && (
          <>
            <button type="button" className="btn-secondary" aria-expanded={open === 'name'} onClick={() => show('name')}>Edit name</button>
            <button type="button" className="btn-secondary" aria-expanded={open === 'password'} onClick={() => show('password')}>Change password</button>
            <button type="button" className="btn-secondary" aria-expanded={open === 'remove'} onClick={() => show('remove')}>Delete account</button>
          </>
        )}
        <button type="button" className="btn-secondary" onClick={signOut}>Sign out</button>
      </div>
      {done && <p className="account-done" role="status">{done}</p>}
      {form && (
        <form className="account-form" onSubmit={submit}>
          {form.note && <p>{form.note}</p>}
          {form.fields.map(([key, label, type, autoComplete]) => (
            <div key={`${open}-${key}`} className="signin-field">
              <label htmlFor={`account-${key}`}>{label}</label>
              <input id={`account-${key}`} type={type} autoComplete={autoComplete} maxLength={key === 'name' ? 40 : 200} required
                value={values[key] || ''} onChange={e => setValues(v => ({ ...v, [key]: e.target.value }))} />
            </div>
          ))}
          {error && <p className="signin-error" role="alert">{error}</p>}
          <div className="account-actions">
            <button type="submit" className="btn-primary" disabled={busy}>{form.button}</button>
            <button type="button" className="btn-secondary" onClick={() => show(open)}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
