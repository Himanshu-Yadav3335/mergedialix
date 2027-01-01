'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { terminalStatuses, type BillingAction, type BillingSummary } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { estimate, inr, teamSize, type Billing } from '@/lib/pricing';
import { useUser } from '@/lib/user-context';
import { Icon } from '@/components/workspace-icons';
import { fix, seatLabel, workspaceMessage } from '@/lib/billing';

const panel = 'rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm';
const primary = 'block rounded-xl bg-blue-700 px-5 py-3 text-center font-semibold text-white hover:bg-blue-800 disabled:opacity-50';
const read = () => apiFetch<BillingSummary>('/billing');

export default function BillingPage() {
  const user = useUser();
  const admin = user.role === 'admin';
  const [data, setData] = useState<BillingSummary>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cycle, setCycle] = useState<Billing>('monthly');
  const [plan, setPlan] = useState<'Starter' | 'Growth'>('Starter');
  const [count, setCount] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!admin) return;
    let current = true;
    read().then(result => {
      if (!current) return;
      setData(result);
      setCycle(result.subscription?.cycle ?? 'monthly');
      setPlan(result.subscription?.plan ?? 'Starter');
      setCount(String(Math.max(result.members, result.subscription?.seats ?? 1)));
    }).catch((err: Error) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [admin]);

  async function run(input?: BillingAction) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (input) await apiFetch('/billing', { method: 'POST', body: JSON.stringify(input) });
      const latest = await read();
      setData(latest);
      window.dispatchEvent(new Event('billing-updated'));
      if (!input) {
        setNotice(latest.enabled ? 'Configuration checks passed. Test checkout is enabled.' : 'Checked again. Test checkout is still unavailable.');
        return;
      }
      setNotice(input.action === 'refresh' ? 'Status refreshed.' : 'Request received. Check your subscription status below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update billing.');
    } finally { setBusy(false); }
  }

  if (!admin) return <p>Only workspace administrators can manage billing.</p>;
  if (!data) return error ? <p role="alert">{error} <button onClick={() => location.reload()}>Retry</button></p>
    : <p role="status">Loading billing…</p>;

  const sub = data.subscription;
  const setup = data.setup;
  const blocked = !data.enabled && setup?.workspace === 'matched';
  const seats = teamSize(count);
  const valid = seats && seats >= data.members;
  const quote = valid ? estimate(plan, seats, cycle) : null;
  const change = sub && !terminalStatuses.includes(sub.status);
  const editable = !change || (sub.status === 'active' && !sub.stopping && !sub.scheduled);
  const unchanged = change && sub.plan === plan && sub.cycle === cycle && sub.seats === seats;
  const period = cycle === 'annual' ? 'year' : 'month';

  return <div className="space-y-5 text-sm text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight">Billing & plans</h1>
      {data.enabled && <button disabled={busy} onClick={() => run({ action: 'refresh' })}
        className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 font-medium">
        <Icon name="refresh" size={16} />{busy ? 'Updating…' : 'Refresh status'}</button>}
    </header>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}
    {notice && <p role="status" className="text-teal-800">{notice}</p>}
    <section className="grid items-center gap-5 rounded-2xl bg-slate-950 p-6 text-white sm:grid-cols-3 sm:p-8">
      <div><p className="mb-2 font-medium text-teal-300">{data.enabled ? 'Test mode · No real charges' : 'Workspace plan'}</p>
        <h2 className="text-3xl font-bold capitalize">{change ? sub.plan : data.plan}</h2></div>
      <div className="sm:border-l sm:border-slate-700 sm:pl-6">
        <p className="mb-1 text-slate-300">Active members</p>
        <strong className="text-xl">{data.members}</strong>{change && ' / ' + seatLabel(sub.seats)}</div>
      <div><p className="mb-1 text-slate-300">Subscription</p>
        <strong className="capitalize">{sub ? sub.status + ' · ' + sub.cycle : data.enabled ? 'No test subscription' : blocked ? 'Setup incomplete' : 'Managed by request'}</strong>
        {sub?.end && <p className="mt-1 text-slate-300">Cycle ends {new Date(sub.end).toLocaleDateString('en-IN')}</p>}</div>
    </section>
    {!data.enabled && setup && <details key={setup.workspace} open={blocked}
      className={blocked ? 'rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950' : panel}>
      <summary className="cursor-pointer font-semibold">{blocked ? 'Test checkout needs attention' : 'Test workspace settings'}</summary>
      <p className="mt-3 break-words">{workspaceMessage[setup.workspace]}</p>
      {blocked ? <ul className="mt-3 divide-y divide-amber-200">
        {setup.issues.map(({ field, reason }) => <li key={field} className="grid gap-1 py-2 xl:grid-cols-[17rem_1fr]">
          <code className="break-all text-xs font-semibold">{field}</code>
          <span>{fix[reason]}</span>
        </li>)}
      </ul> : <p className="mt-2">Current workspace ID <code className="select-all break-all">{user.companyId}</code>.
        Only enable billing tests in a dedicated workspace. Growth features will be restricted immediately.</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p>After updating the API environment in Render, wait for deployment to finish.</p>
        <button type="button" disabled={busy} onClick={() => run()}
          className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold text-blue-700">
          <Icon name="refresh" size={16} />{busy ? 'Checking…' : 'Recheck settings'}
        </button>
      </div>
    </details>}
    {data.reminder && <p className="rounded-xl bg-amber-50 p-4 text-amber-900">{data.reminder}</p>}
    <div className="grid gap-5 xl:grid-cols-[1.65fr_1fr]">
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Compare plans</h2>
          <div className="flex rounded-xl bg-slate-100 p-1">
            {(['monthly','annual'] as const).map(value => <button key={value} aria-pressed={cycle === value}
              className="rounded-lg px-3 py-2 font-medium capitalize aria-pressed:bg-white aria-pressed:text-blue-700 aria-pressed:shadow-sm"
              onClick={() => setCycle(value)}>{value}</button>)}</div>
        </div>
        <div className="my-5 grid gap-3 sm:grid-cols-2">
          {(['Starter','Growth'] as const).map(name => <button key={name} aria-pressed={name === plan}
            onClick={() => setPlan(name)} className="rounded-xl border border-slate-200 p-4 text-left aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:ring-1 aria-pressed:ring-blue-600">
            <span className="flex justify-between font-semibold text-blue-800">{name}<span>{name === plan && '✓'}</span></span>
            <span className="my-3 block text-2xl font-bold">{inr(estimate(name, 1, cycle)!.perUser)}
              <span className="text-xs font-normal text-slate-600"> / seat / {period}</span></span>
            <span className="block text-slate-600">{name === 'Starter' ? 'Leads, call history and follow-ups' : 'Starter plus attendance, alerts and team reports'}</span>
          </button>)}
        </div>
        <label className="flex items-center justify-between gap-3 font-semibold">Team seats
          <input type="number" min={data.members} max={9999} value={count} onChange={e => setCount(e.target.value)}
            className="w-24 rounded-lg border border-slate-300 px-3 py-2" /></label>
        {!valid && <p className="mt-2 text-red-700">Enter {data.members} to 9,999 whole seats.</p>}
        <p className="mt-4 text-slate-600">Need Enterprise? <Link className="font-semibold text-blue-700" href="/contact">Contact sales →</Link></p>
      </section>
      <section className={panel + ' flex flex-col gap-4'}>
        <h2 className="text-lg font-semibold">Your estimate</h2>
        <p>{plan} · {cycle} · {valid ? seatLabel(seats) : '— seats'}</p>
        <p className="border-t border-slate-200 pt-4 text-3xl font-bold">{quote ? inr(quote.total) : '—'}
          <span className="text-sm font-normal text-slate-600"> / {period} before tax</span></p>
        {quote && cycle === 'annual' && <p className="font-medium text-teal-700">Save {inr(quote.annualSavings)} a year</p>}
        <div className="mt-auto space-y-3">
          {blocked ? <p className="rounded-lg bg-amber-50 p-3 text-amber-950">Resolve the settings above to enable test checkout.</p> :
            !data.enabled ? <Link className={primary} href="/pricing">Request a quote</Link> :
            editable ? <button className={primary + ' w-full'} disabled={busy || !quote || !!unchanged} onClick={() => {
              if (quote && seats && window.confirm('Test ' + plan + ' for ' + seatLabel(seats) + ' at ' + inr(quote.total) +
                ' per ' + period + (change ? ' starting next cycle?' : ' for up to five years?'))) {
                void run({ action: change ? 'change' : 'start', plan, seats, cycle });
              }
            }}>{unchanged ? 'Current selection' : change ? 'Change next cycle' : 'Create test checkout'}</button> :
            sub.checkout ? <><a className={primary} href={sub.checkout} target="_blank" rel="noopener noreferrer">Open Razorpay checkout ↗</a>
              <p>Return here and refresh status after checkout.</p></> :
              <p>{sub.stopping ? 'Cancellation requested for cycle end.' : sub.scheduled ? 'Plan change scheduled.' : 'Refresh to check your payment status.'}</p>}
          {data.enabled && change && editable && <button className="w-full py-2 text-red-700" disabled={busy} onClick={() => {
            if (window.confirm('Cancel this test subscription at the end of the cycle?')) void run({ action: 'cancel' });
          }}>Cancel at cycle end</button>}
        </div>
      </section>
    </div>
    <section className={panel}>
      <h2 className="mb-3 text-lg font-semibold">Recent invoices</h2>
      {!data.invoices ? <p role="alert">Invoices unavailable. Refresh to retry.</p> :
        !data.invoices.length ? <p className="text-slate-600">Invoices for this subscription will appear here after billing.</p> :
        data.invoices.map(invoice => <div key={invoice.id} className="flex flex-wrap items-center gap-4 border-t border-slate-100 py-3">
          <span className="mr-auto break-all">{invoice.id}</span><span className="capitalize">{invoice.status}</span>
          <strong>{inr(invoice.amount)}</strong>{invoice.url && <a className="font-semibold text-blue-700" href={invoice.url}
            target="_blank" rel="noopener noreferrer">View invoice ↗</a>}</div>)}
    </section>
  </div>;
}
