import React, { useCallback, useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { countDownloads } from '../services/downloads';
import { compareVersions } from '../services/updateCheck';
import { act, load } from './api';
import { ago, count, date, length, platformName, titleOf } from './format';
import LoadChart from './LoadChart';
import PersonView from './PersonView';
import Streams from './Streams';

const REFRESH_MS = 20000;

function Enter({ onDone, message }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(message);
  const submit = async (event) => {
    event.preventDefault();
    try {
      await act({ action: 'enter', password });
      onDone();
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <main className="signin">
      <form className="signin-box" onSubmit={submit}>
        <h1>Cinephile dashboard</h1>
        <div className="signin-field">
          <label htmlFor="admin-password">Dashboard password</label>
          <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
        </div>
        <p className="signin-error" role="alert">{error}</p>
        <button type="submit" className="btn-primary">Open dashboard</button>
      </form>
    </main>
  );
}

function Tile({ label, value, note }) {
  return <div className="tile"><h2>{label}</h2><strong>{value}</strong><p>{note}</p></div>;
}

function Online({ online, now, onPerson, onVideo }) {
  if (!online.length) return <p className="note">Nobody has Cinephile open.</p>;
  // Playing first, then paused, then people who are browsing
  const rank = ({ watching: w }) => (w?.playing ? 0 : w ? 1 : 2);
  return (
    <ul className="online">
      {[...online].sort((a, b) => rank(a) - rank(b)).map((s, i) => {
        const w = s.watching;
        return (
          <li key={i}>
            {w?.poster ? <img src={w.poster} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="no-poster" />}
            <div>
              <button type="button" className="link" onClick={() => onPerson(s.id)}>{s.name}</button>
              <p>{w ? titleOf(w) : 'Browsing'}</p>
              <p className="note">
                {w && (w.playing ? <><Play size={12} fill="currentColor" /> Playing</> : <><Pause size={12} fill="currentColor" /> Not playing</>)}
                {w?.duration > 0 && ` · ${length(w.position)} of ${length(w.duration)}`}
                {w && ' · '}{platformName(s.platform)}
                {compareVersions(s.version, '1.4.1') < 0 && ` · version ${s.version}, can’t be stopped`}
                {!w && now - s.seen_at > 90000 && ' · just left'}
              </p>
              {s.stopped_at
                ? <button type="button" className="link note" onClick={() => onVideo('allowvideo', s.id)}>Videos off. Allow again</button>
                : w && <button type="button" className="link note" onClick={() => onVideo('stopvideo', s.id)}>Stop videos</button>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function People({ people, now, onPerson }) {
  const [filter, setFilter] = useState('');
  const text = filter.trim().toLowerCase();
  const shown = text ? people.filter(p => `${p.name} ${p.username}`.toLowerCase().includes(text)) : people;
  return (
    <>
      {people.length > 8 && <input className="find" type="search" placeholder="Find a name or username" aria-label="Find a name or username" value={filter} onChange={e => setFilter(e.target.value)} />}
      {shown.length ? (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Username</th><th>Last seen</th><th>Joined</th><th>Titles, 90 days</th><th>Time watched</th></tr></thead>
            <tbody>
              {shown.map(p => (
                <tr key={p.id}>
                  <td><button type="button" className="link" onClick={() => onPerson(p.id)}>{p.name}</button>{p.blocked_at ? <span className="note"> Blocked</span> : p.stopped_at ? <span className="note"> Videos off</span> : null}</td>
                  <td>{p.username}</td>
                  <td>{ago(p.seen_at, now)}</td>
                  <td>{date(p.created_at)}</td>
                  <td>{count(p.titles)}</td>
                  <td>{length(p.seconds)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="note">{text ? 'Nobody by that name.' : 'No accounts yet.'}</p>}
    </>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [locked, setLocked] = useState(null); // null: not known yet
  const [error, setError] = useState('');
  const [downloads, setDownloads] = useState(null);
  const [person, setPerson] = useState(null);

  const fail = useCallback((e) => {
    if (e.status === 401) { setLocked(true); setData(null); } else setError(e.message);
  }, []);
  const refresh = useCallback(async () => {
    try {
      setData(await load({ view: 'overview' }));
      setLocked(false);
      setError('');
    } catch (e) {
      fail(e);
    }
  }, [fail]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (locked !== false || person) return undefined;
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [locked, person, refresh]);
  useEffect(() => {
    if (locked !== false) return;
    countDownloads().then(setDownloads).catch(() => setDownloads(false));
  }, [locked]);

  if (locked) return <Enter onDone={refresh} message="" />;
  if (!data) return error ? <main className="admin"><p role="alert">{error}</p></main> : <div className="view-fallback"><div className="spinner" role="status" aria-label="Loading" /></div>;
  if (person) {
    return <main className="admin"><PersonView id={person} onError={fail} onBack={() => { setPerson(null); refresh(); }} />{error && <p role="alert">{error}</p>}</main>;
  }

  const { counts, online, people, top, load: buckets, streams, now } = data;
  const watching = online.filter(s => s.watching?.playing).length;
  const open = (id) => { setPerson(id); window.scrollTo(0, 0); };
  return (
    <main className="admin">
      <header>
        <h1>Cinephile dashboard</h1>
        <button type="button" className="btn-secondary" onClick={() => act({ action: 'leave' }).then(() => setLocked(true)).catch(fail)}>Sign out</button>
      </header>
      {error && <p role="alert">{error} The numbers below may be old.</p>}

      <div className="tiles">
        <Tile label="Online now" value={count(counts.online)} note={`${count(watching)} playing something`} />
        <Tile label="Users" value={count(counts.users)} note={`${count(counts.fresh)} new in 7 days, ${count(counts.today)} active today`} />
        <Tile label="App downloads" value={downloads ? count(downloads.android + downloads.windows) : '–'}
          note={downloads ? `${count(downloads.android)} Android, ${count(downloads.windows)} Windows. Includes updates.` : downloads === false ? 'GitHub isn’t answering' : 'Asking GitHub…'} />
      </div>

      <section>
        <h2>On Cinephile now</h2>
        <Online online={online} now={now} onPerson={open} onVideo={(action, id) => act({ action, id }).then(refresh).catch(fail)} />
      </section>
      <section>
        <h2>Videos</h2>
        <Streams rules={streams} onChanged={refresh} onError={fail} />
      </section>
      <section>
        <h2>Most watched this week</h2>
        {top.length ? (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Title</th><th>People</th><th>Time watched</th></tr></thead>
              <tbody>{top.map(t => <tr key={t.title_key}><td>{t.title}</td><td>{count(t.people)}</td><td>{length(t.seconds)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="note">Nothing yet.</p>}
      </section>
      <section>
        <h2>People</h2>
        <People people={people} now={now} onPerson={open} />
      </section>
      <section>
        <h2>Server load</h2>
        <LoadChart buckets={buckets} now={now} />
        <p className="note">Counts sign-ins and activity reports. Videos and film details come from other services and put no load on your server.</p>
      </section>
    </main>
  );
}
