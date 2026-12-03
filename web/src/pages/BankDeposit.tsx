import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { callApi } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import { naira } from '../lib/format';
import SupportLines from '../components/SupportLines';

type Deposit = {
  id: string; amount_kobo: number; bank: string; account_number: string; account_name: string;
  reference: string; status: 'awaiting' | 'processing' | 'approved' | 'rejected' | 'cancelled'; created_at: string; paid_at: string | null;
};

export default function BankDeposit() {
  const { id } = useParams();
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [d, setD] = useState<Deposit | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState('');

  const load = useCallback(async () => {
    const r = await callApi<{ deposit: Deposit }>('bank_deposit_get', { id });
    if (r.ok) { setD((prev) => { if (prev && prev.status !== 'approved' && r.deposit.status === 'approved') void refresh(); return r.deposit; }); setErr(''); }
    else if (r.error !== 'network') setErr(r.detail || 'Deposit not found.');
  }, [id, refresh]);

  useEffect(() => { void load(); }, [load]);
  // while we wait, look again every 6 seconds so the page changes as soon as the owner approves
  useEffect(() => {
    if (!d || (d.status !== 'awaiting' && d.status !== 'processing')) return;
    const t = setInterval(() => void load(), 6000);
    return () => clearInterval(t);
  }, [d, load]);

  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1800); } catch { /* the number is on screen anyway */ }
  }
  async function paid() {
    setBusy(true);
    const r = await callApi<{ deposit: Deposit }>('bank_deposit_paid', { id });
    setBusy(false);
    if (r.ok) setD(r.deposit); else setErr(r.detail || 'Something went wrong. Try again.');
  }
  async function cancel() {
    if (!window.confirm('Cancel this deposit? Only do this if you have NOT sent the money.')) return;
    setBusy(true);
    const r = await callApi('bank_deposit_cancel', { id });
    setBusy(false);
    if (r.ok) nav('/wallet'); else setErr(r.detail || 'Could not cancel.');
  }

  if (err && !d) return <div className="panel stack"><div className="notice bad">{err}</div><Link className="btn" to="/wallet">Back to wallet</Link></div>;
  if (!d) return <div className="panel empty">Loading…</div>;

  if (d.status === 'awaiting') {
    return (
      <div className="panel stack">
        <h1 style={{ fontSize: '1.6rem' }}>Make your transfer</h1>
        <div className="notice warn">
          Why a bank account? Our main payment gateway has a problem right now, so we are using normal bank transfer for the moment.
          It will be restored as soon as possible. Your wallet is credited once we confirm your transfer.
        </div>
        <div className="acct">
          <div className="muted small">Send exactly</div>
          <div className="acct-amt">{naira(d.amount_kobo)}</div>
          <div className="acct-row"><span className="muted">Bank</span><b>{d.bank}</b></div>
          <div className="acct-row">
            <span className="muted">Account number</span>
            <span className="row"><b className="acct-num">{d.account_number}</b><button className="btn sm ghost" onClick={() => copy(d.account_number, 'num')}>{copied === 'num' ? 'Copied' : 'Copy'}</button></span>
          </div>
          <div className="acct-row"><span className="muted">Account name</span><b>{d.account_name}</b></div>
          <div className="acct-row">
            <span className="muted">Your reference</span>
            <span className="row"><b>{d.reference}</b><button className="btn sm ghost" onClick={() => copy(d.reference, 'ref')}>{copied === 'ref' ? 'Copied' : 'Copy'}</button></span>
          </div>
        </div>
        <p className="muted small">Put the reference in the transfer remark if your bank app allows it. Send only this amount to this account, then press the button below.</p>
        {err && <div className="notice bad">{err}</div>}
        <button className="btn block" disabled={busy} onClick={paid}>{busy ? 'Please wait…' : 'I have made the transfer'}</button>
        <button className="btn ghost block" disabled={busy} onClick={cancel}>Cancel this deposit</button>
      </div>
    );
  }

  if (d.status === 'processing') {
    return (
      <div className="panel stack">
        <h1 style={{ fontSize: '1.6rem' }}>Processing your payment…</h1>
        <div className="notice warn">We are confirming your transfer of <b>{naira(d.amount_kobo)}</b>. This page updates by itself and your wallet is credited as soon as it is approved. You can leave this page and come back.</div>
        <div className="acct">
          <div className="acct-row"><span className="muted">Amount</span><b>{naira(d.amount_kobo)}</b></div>
          <div className="acct-row"><span className="muted">Paid to</span><b>{d.bank} · {d.account_number}</b></div>
          <div className="acct-row"><span className="muted">Reference</span><b>{d.reference}</b></div>
        </div>
        <p><b>Taking too long?</b> If processing takes longer than expected, contact support for immediate processing. Send your reference and your transfer receipt.</p>
        <SupportLines />
        <Link className="btn ghost block" to="/wallet">Back to wallet</Link>
      </div>
    );
  }

  if (d.status === 'approved') {
    return (
      <div className="panel stack">
        <div className="notice good">Payment received. {naira(d.amount_kobo)} has been added to your wallet.</div>
        <Link className="btn block" to="/products">Start shopping</Link>
        <Link className="btn ghost block" to="/wallet">Back to wallet</Link>
      </div>
    );
  }

  if (d.status === 'rejected') {
    return (
      <div className="panel stack">
        <div className="notice bad">We could not confirm this payment. If you did send the money, please contact support with your reference <b>{d.reference}</b> and your receipt.</div>
        <SupportLines />
        <Link className="btn ghost block" to="/wallet">Back to wallet</Link>
      </div>
    );
  }

  return (
    <div className="panel stack">
      <div className="notice warn">This deposit was cancelled.</div>
      <Link className="btn block" to="/wallet">Back to wallet</Link>
    </div>
  );
}
