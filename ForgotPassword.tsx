import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
    setBusy(false);
    // we never say whether the email has an account, so nobody can use this page to find out who is registered
    if (error && (error.status === 429 || /rate|seconds|too many/i.test(error.message))) return setError('Please wait a minute before asking for another email.');
    if (error && error.status && error.status >= 500) return setError('We could not send the email right now. Please try again in a few minutes.');
    setSent(true);
  }

  if (sent) {
    return (
      <div className="panel auth stack">
        <h2>Check your email</h2>
        <div className="notice good">If <b>{email}</b> has an account, we have sent a link to reset the password. It can take a minute. Also look in your spam folder.</div>
        <p className="muted small">The link works for a short time and only once. If it expires, ask for a new one.</p>
        <div className="row wrap">
          <button className="btn ghost" onClick={() => setSent(false)}>Use another email</button>
          <Link to="/login" className="btn">Back to sign in</Link>
        </div>
      </div>
    );
  }
  return (
    <form className="panel auth stack" onSubmit={submit}>
      <h2>Forgot your password?</h2>
      <p className="muted">Enter your email and we will send you a link to choose a new password.</p>
      <label className="f"><span>Email</span><input className="in" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus /></label>
      {error && <div className="notice bad">{error}</div>}
      <button className="btn block" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
      <p className="muted small"><Link to="/login">Back to sign in</Link></p>
    </form>
  );
}
