import React, { useEffect, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import Segmented from '../components/Segmented';
import Signature from '../components/Signature';
import TvKeyboard from '../tv/TvKeyboard';
import { signIn, signUp } from '../services/account';
import { isTv } from '../services/tv';
import './signin.css';

const MODES = [{ id: 'in', label: 'Sign in' }, { id: 'up', label: 'Create account' }];
const FIELDS = {
  name: { label: 'Name', hint: 'Shown to you around Cinephile.', autoComplete: 'name', maxLength: 40 },
  username: { label: 'Username', hint: '3 to 20 letters, numbers, dots or underscores.', autoComplete: 'username', maxLength: 20, autoCapitalize: 'none', spellCheck: false },
  password: { label: 'Password', hint: 'At least 8 characters.', maxLength: 200 },
};
const NOTICE = 'Cinephile records when you use it and what you watch. The person who runs Cinephile can see this with your name. What you watched is deleted after 90 days.';

/** On a TV the whole room can read along: only a password's last letter shows, to check typing. */
const shown = (field, value) => (field === 'password' ? '•'.repeat(Math.max(0, value.length - 1)) + value.slice(-1) : value);

export default function SignInView() {
  const tvMode = isTv();
  const [mode, setMode] = useState('in');
  const [values, setValues] = useState({ name: '', username: '', password: '' });
  const [active, setActive] = useState('username'); // TV: the field the on-screen keyboard types in
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const creating = mode === 'up';
  const fields = creating ? ['name', 'username', 'password'] : ['username', 'password'];

  useEffect(() => {
    if (tvMode) document.documentElement.setAttribute('data-theme', 'dark');
  }, [tvMode]);

  const change = (field, value) => {
    setError('');
    setValues(v => ({ ...v, [field]: value.slice(0, FIELDS[field].maxLength) }));
  };
  const switchTo = (next) => {
    setMode(next);
    setError('');
    setActive(next === 'up' ? 'name' : 'username');
  };

  const submit = async (event) => {
    event?.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      // On success this page is replaced by the app
      await (creating ? signUp(values) : signIn({ username: values.username, password: values.password }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const head = (
    <>
      <p className="signin-brand"><span className="brand-mark" aria-hidden="true"><Play size={13} fill="currentColor" /></span>Cinephile</p>
      <h1>{creating ? 'Create your account' : 'Sign in to watch'}</h1>
      <Segmented options={MODES} value={mode} onChange={switchTo} label="Account" />
    </>
  );
  const message = <p className="signin-error" role="alert">{error}</p>;
  const buttonText = <>{busy && <Loader2 size={17} className="spin" aria-hidden="true" />}{creating ? 'Create account' : 'Sign in'}</>;

  if (tvMode) {
    return (
      <main className="signin is-tv">
        <div className="signin-box">
          {head}
          {fields.map(field => (
            <button key={field} type="button" className={`signin-tv-field ${active === field ? 'active' : ''}`} aria-pressed={active === field} onClick={() => setActive(field)}>
              <span>{FIELDS[field].label}</span>
              <strong>{shown(field, values[field]) || (creating ? <em>{FIELDS[field].hint}</em> : ' ')}</strong>
            </button>
          ))}
          {message}
          <button type="button" className="btn-secondary signin-submit" aria-disabled={busy} onClick={submit}>{buttonText}</button>
          <p className="signin-notice">{NOTICE}</p>
        </div>
        <TvKeyboard key={active} full value={values[active]} onChange={(value) => change(active, value)} />
      </main>
    );
  }

  return (
    <main className="signin">
      <form className="signin-box" onSubmit={submit}>
        {head}
        {fields.map(field => {
          const { label, hint, ...input } = FIELDS[field];
          const isPassword = field === 'password';
          return (
            <div key={field} className="signin-field">
              <label htmlFor={`signin-${field}`}>{label}</label>
              <input
                {...input}
                id={`signin-${field}`}
                name={field}
                type={isPassword && !showPassword ? 'password' : 'text'}
                autoComplete={isPassword ? (creating ? 'new-password' : 'current-password') : input.autoComplete}
                value={values[field]}
                onChange={e => change(field, e.target.value)}
                aria-describedby={creating ? `signin-${field}-hint` : undefined}
                required
              />
              {isPassword && (
                <button type="button" className="text-btn signin-show" aria-pressed={showPassword} onClick={() => setShowPassword(s => !s)}>
                  {showPassword ? 'Hide' : 'Show'}<span className="visually-hidden"> password</span>
                </button>
              )}
              {creating && <p id={`signin-${field}-hint`} className="signin-hint">{hint}</p>}
            </div>
          );
        })}
        {message}
        <button type="submit" className="btn-primary signin-submit" disabled={busy}>{buttonText}</button>
        <p className="signin-notice">{NOTICE}</p>
      </form>
      <Signature />
    </main>
  );
}
