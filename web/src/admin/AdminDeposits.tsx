import { useCallback, useEffect, useState } from 'react';
import { callApi } from '../lib/supabase';
import { dateTime, naira } from '../lib/format';

type Dep = {
  id: string; amount_kobo: number; bank: string; account_number: string; account_name: string; reference: string;
  status: 'awaiting' | 'processing' | 'approved' | 'rejected' | 'cancelled'; created_at: string; paid_at: string | null; email: string; name: string;
};
type Acct = { id: number; bank: string; account_number: string; account_name: string; is_active: boolean };
type State = { deposits: Dep[]; accounts: Acct[]; gateway: boolean; bank: boolean; gateway_configured: boolean };

const TABS: [string, string, Dep['status'][]][] = [
  ['wait', 'Waiting for approval', ['processing']],
  ['open', 'Not marked paid yet', ['awaiting']],
  ['done', 'Done', ['approved', 'rejected', 'cancelled']],
];

export default function AdminDeposits() {
  const [st, setSt] = useState<State | null>(null);
  const [tab, setTab] = useState('wait');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const r = await callApi<State>('deposits_list');
    if (r.ok) setSt(r as unknown as State);
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => void load(), 15000); return () => clearInterval(t); }, [load]);

  async function toggle(which: 'gateway' | 'bank' | 'account', on: boolean, id?: number, label?: string) {
    const word = on ? 'turn ON' : 'MUTE';
    if (!window.confirm(`${word} ${label ?? which}?`)) return;
    setBusy('t');
    const r = await callApi('payment_toggle', { which, on, id });
    setBusy('');
    setMsg(r.ok ? 'Saved.' : r.detail || 'Could not save.');
    await load();
  }

  async function decide(d: Dep, approve: boolean) {
    const amt = amounts[d.id] ?? String(d.amount_kobo / 100);
    const text = approve
      ? `Approve ${naira(Math.round(Number(amt) * 100))} for ${d.email}? Only do this after you have seen the money in your account.`
      : `Reject this deposit from ${d.email}?`;
    if (!window.confirm(text)) return;
    setBusy(d.id);
    const r = await callApi('deposit_decide', { id: d.id, approve, amount_naira: approve ? Number(amt) : undefined });
    setBusy('');
    setMsg(r.ok ? (approve ? 'Approved. The customer wallet has been credited.' : 'Rejected.') : r.detail || 'Something went wrong.');
    await load();
  }

  if (!st) return <div className="panel empty">Loading…</div>;
  const cur = TABS.find((t) => t[0] === tab)!;
  const rows = st.deposits.filter((d) => cur[2].includes(d.status));
  const waiting = st.deposits.filter((d) => d.status === 'processing').length;

  return (
    <>
      <div className="panel stack">
        <h2>Payment controls</h2>
        <div className="cols">
          <div className="acct">
            <div className="row between"><b>Payment gateway (Bizwave)</b><span className={`badge ${st.gateway ? 'on' : ''}`}>{st.gateway ? 'ON' : 'MUTED'}</span></div>
            {!st.gateway_configured && <div className="muted small">Not set up (no Bizwave key), so customers cannot use it anyway.</div>}
            <button className={`btn block ${st.gateway ? 'danger' : ''}`} style={{ marginTop: 10 }} disabled={busy === 't'} onClick={() => toggle('gateway', !st.gateway, undefined, 'the payment gateway')}>
              {st.gateway ? 'Mute payment gateway' : 'Unmute payment gateway'}
            </button>
          </div>
          <div className="acct">
            <div className="row between"><b>Normal bank transfer</b><span className={`badge ${st.bank ? 'on' : ''}`}>{st.bank ? 'ON' : 'MUTED'}</span></div>
            <div className="muted small">Customers pay into one of your accounts and you approve below.</div>
            <button className={`btn block ${st.bank ? 'danger' : ''}`} style={{ marginTop: 10 }} disabled={busy === 't'} onClick={() => toggle('bank', !st.bank, undefined, 'bank transfer funding')}>
              {st.bank ? 'Mute bank transfer' : 'Unmute bank transfer'}
            </button>
          </div>
        </div>
        {!st.gateway && !st.bank && <div className="notice bad">Both are muted, so customers cannot fund their wallets right now.</div>}
        {!st.gateway && st.bank && <div className="notice warn">The gateway is muted. Customers see a note that the bank accounts are used because of a gateway problem.</div>}
        <details>
          <summary className="muted small" style={{ cursor: 'pointer' }}>Accounts shown to customers (picked at random)</summary>
          <div className="stack-s" style={{ marginTop: 8 }}>
            {st.accounts.map((a) => (
              <div className="row between wrap" key={a.id}>
                <span><b>{a.bank}</b> · {a.account_number} · {a.account_name}</span>
                <button className="btn sm ghost" disabled={busy === 't'} onClick={() => toggle('account', !a.is_active, a.id, `${a.bank} account`)}>{a.is_active ? 'Hide this account' : 'Show this account'}</button>
              </div>
            ))}
          </div>
        </details>
      </div>

      <div className="panel stack">
        <h2>Deposits</h2>
        <div className="chips">
          {TABS.map(([k, label]) => (
            <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{label}{k === 'wait' && waiting > 0 ? ` (${waiting})` : ''}</button>
          ))}
        </div>
        {msg && <div className="notice good">{msg}</div>}
        {rows.length === 0 && <div className="empty">Nothing here.</div>}
        {rows.map((d) => {
          const open = d.status === 'processing' || d.status === 'awaiting';
          return (
            <div className="acct" key={d.id}>
              <div className="row between wrap">
                <div><b>{d.name || d.email}</b><div className="muted small">{d.email}</div></div>
                <span className={`badge ${d.status === 'approved' ? 'on' : ''}`}>{d.status === 'processing' ? 'waiting for approval' : d.status}</span>
              </div>
              <div className="acct-row"><span className="muted">Amount asked</span><b>{naira(d.amount_kobo)}</b></div>
              <div className="acct-row"><span className="muted">Paid into</span><b>{d.bank} · {d.account_number}</b></div>
              <div className="acct-row"><span className="muted">Reference</span><b>{d.reference}</b></div>
              <div className="acct-row"><span className="muted">{d.paid_at ? 'Marked paid' : 'Started'}</span><span>{dateTime(d.paid_at ?? d.created_at)}</span></div>
              {(open || d.status === 'rejected' || d.status === 'cancelled') && (
                <div className="row wrap" style={{ marginTop: 8 }}>
                  <label className="row"><span className="muted small">Amount received ₦</span>
                    <input className="in" style={{ width: 120 }} inputMode="numeric" value={amounts[d.id] ?? String(d.amount_kobo / 100)}
                      onChange={(e) => setAmounts({ ...amounts, [d.id]: e.target.value.replace(/\D/g, '') })} /></label>
                  <button className="btn sm" disabled={busy === d.id} onClick={() => decide(d, true)}>Approve</button>
                  {open && <button className="btn sm ghost" disabled={busy === d.id} onClick={() => decide(d, false)}>Reject</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}
