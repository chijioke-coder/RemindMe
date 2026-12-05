import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import Icon from '../components/Icon';

/** Opened from the link in the reset email. Supabase signs the person in briefly so they may choose a new password. */
export default function ResetPassword() {
  const nav = useNavigate();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    // an expired or used link comes back with an error in the address
    if (/error=|error_code=/.test(window.location.hash + window.location.search)) setFailed(true);
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!alive) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) { setReady(true); setFailed(false); }
    });
    supabase.auth.getSession().then(({ data }) => { if (alive && data.session) { setReady(true); setFailed(false); } });
    const t = setTimeout(() => { if (alive) setFailed(true); }, 7000); // no session after a few seconds: the link is not valid
    return () => { alive = false; clearTimeout(t); sub.subscription.unsubscribe(); };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (pw.length < 8) return setError('Use a password with at least 8 characters.');
    if (pw !== pw2) return setError('The two passwords are not the same.');
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setError(/same|different/i.test(error.message) ? 'Please choose a password you have not used before.' : error.message);
    await supabase.auth.signOut();   // do not stay signed in: the person signs in again with the new password
    setDone(true);
    setTimeout(() => nav('/login', { replace: true }), 2500);
  }

  if (done) {
    return (
      <div className="panel auth stack">
        <h2>Password changed</h2>
        <div className="notice good">Your password has been changed. Please sign in with your new password.</div>
        <Link to="/login" className="btn">Go to sign in</Link>
      </div>
    );
  }
  if (!ready) {
    return failed ? (
      <div className="panel auth stack">
        <h2>This link does not work</h2>
        <div className="notice bad">The reset link has expired, or it was already used. Please ask for a new one.</div>
        <Link to="/forgot-password" className="btn">Get a new link</Link>
      </div>
    ) : <p className="muted">Checking your link…</p>;
  }
  return (
    <form className="panel auth stack" onSubmit={submit}>
      <h2>Choose a new password</h2>
      <label className="f"><span>New password</span>
        <div style={{ position: 'relative' }}>
          <input className="in" style={{ paddingRight: 52 }} type={show ? 'text' : 'password'} required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" autoFocus />
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}
            style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 38, height: 38, border: 0, background: 'transparent', color: 'var(--mute)', display: 'grid', placeItems: 'center', cursor: 'pointer', borderRadius: 10 }}>
            <Icon name={show ? 'eye-off' : 'eye'} />
          </button>
        </div>
      </label>
      <label className="f"><span>Type it again</span><input className="in" type={show ? 'text' : 'password'} required value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" /></label>
      {error && <div className="notice bad">{error}</div>}
      <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
    </form>
  );
}
