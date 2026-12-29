'use client';

import { useEffect, useState } from 'react';
import type { SalesAnalytics, UserResponse } from '@mergedialix/shared';
import { apiFetch, fetchCsv } from '@/lib/api';
import { analyticsPath, average, percent, validRange, type SalesFilters } from '@/lib/analytics';
import { directory } from '@/lib/members';
import { canViewTeam, dateRange, presets } from '@/lib/reports';
import { useUser } from '@/lib/user-context';
import { SalesResults } from './sales-results';

const field = 'mt-1.5 block w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-medium text-slate-900';
const control = 'rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 aria-pressed:bg-blue-600 aria-pressed:text-white';

export default function AnalyticsPage() {
  const user = useUser();
  return canViewTeam(user.role) ? <Report admin={user.role === 'admin'} /> :
    <p role="alert">Only managers and admins can view sales analytics.</p>;
}

function Report({ admin }: { admin: boolean }) {
  const [filters, setFilters] = useState<SalesFilters>(() => ({ ...dateRange('Last 30 days'), interval: 'day' }));
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [directoryError, setDirectoryError] = useState(false);
  const [result, setResult] = useState<{ path: string; data: SalesAnalytics }>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const valid = validRange(filters);
  const path = analyticsPath(filters);
  const report = valid && path === result?.path ? result.data : undefined;
  const change = (patch: Partial<SalesFilters>) => setFilters(old => ({ ...old, ...patch }));
  useEffect(() => {
    const controller = new AbortController();
    directory(url => apiFetch(url, { signal: controller.signal })).then(rows => {
      if (!controller.signal.aborted) setMembers(rows.sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(() => { if (!controller.signal.aborted) setDirectoryError(true); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    setError('');
    setExportError('');
    if (!valid) return;
    const controller = new AbortController();
    apiFetch<SalesAnalytics>(path, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ path, data });
    }).catch((err: Error) => {
      if (!controller.signal.aborted) setError(err.message);
    });
    return () => controller.abort();
  }, [path, valid, version]);

  async function download() {
    setExporting(true);
    setExportError('');
    try {
      const file = await fetchCsv(analyticsPath({ ...filters, stageId: report?.stageId ?? '' }, true));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'sales-' + filters.from + '-' + filters.to + '.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (err) { setExportError((err as Error).message); }
    finally { setExporting(false); }
  }
  const reps = members.filter(m => m.role === 'rep' && (!filters.managerId || filters.managerId === m.managerId));
  const stages = result?.data.stages.filter(s => s.id !== 'unknown') ?? [];
  const totals = report?.totals;
  return <div className="space-y-5 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-semibold tracking-tight">Sales analytics</h1>
        <p className="mt-1 text-sm text-slate-600">Lead outcomes and calling performance · India time (IST)</p></div>
      <div className="flex items-center gap-2">
        <button className={control} onClick={() => { setResult(undefined); setVersion(v => v + 1); }}>Refresh</button>
        <button disabled={!report || exporting || !!error} onClick={download}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">
          {exporting ? 'Exporting…' : 'Export CSV ↓'}</button>
      </div>
    </header>
    <section aria-label="Analytics filters" className="panel space-y-4 p-4 sm:p-5">
      <div className="flex flex-wrap justify-between gap-3">
        <div className="flex flex-wrap gap-1">{presets.map(preset => {
          const range = dateRange(preset);
          return <button key={preset} className={control} aria-pressed={filters.from === range.from && filters.to === range.to}
            onClick={() => change(range)}>{preset}</button>;
        })}</div>
        <div role="group" aria-label="Trend interval" className="flex gap-1 rounded-xl bg-slate-50 p-1">
          {(['day','week','month'] as const).map(interval => <button key={interval}
            className={control} aria-pressed={filters.interval === interval}
            onClick={() => change({ interval })}>{{ day: 'Daily', week: 'Weekly', month: 'Monthly' }[interval]}</button>)}
        </div>
      </div>
      <div className={'grid gap-3 text-xs font-semibold text-slate-600 sm:grid-cols-2 ' + (admin ? 'xl:grid-cols-5' : 'xl:grid-cols-4')}>
        {(['from','to'] as const).map(key => <label className="min-w-0" key={key}>{key === 'from' ? 'From' : 'To'}
          <input className={field} type="date" value={filters[key]} onChange={e => change({ [key]: e.target.value })}/></label>)}
        {admin && <label className="min-w-0">Team<select className={field} value={filters.managerId ?? ''}
          onChange={e => change({ managerId: e.target.value, repId: '' })}><option value="">All teams</option>
          {members.filter(m => m.role === 'manager').map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>}
        <label className="min-w-0">Sales rep<select className={field} value={filters.repId ?? ''} onChange={e => change({ repId: e.target.value })}>
          <option value="">All reps</option>{reps.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select></label>
        <label className="min-w-0">Conversion stage<select className={field}
          value={filters.stageId || result?.data.stageId || ''} onChange={e => change({ stageId: e.target.value })}>
          <option value="" disabled>Choose a stage</option>
          {stages.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      </div>
      {directoryError && <p className="text-sm text-amber-800">Member filters unavailable. Reload to retry.</p>}
    </section>
    {exportError && <p role="alert" className="text-red-700">{exportError}</p>}
    {!valid ? <p role="alert">Select up to 366 days with the start date first.</p> :
      error ? <p role="alert" className="text-red-700">{error} <button className={control}
        onClick={() => { change({ stageId: '', repId: '', managerId: '' }); setVersion(v => v + 1); }}>Reset filters</button></p> :
      !report || !totals ? <p role="status">Loading analytics…</p> :
      <>
        <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {[
            ['New leads', totals.leads, report.repCount === 1 ? '1 sales rep' : report.repCount + ' sales reps'],
            ['Conversion', report.stageId ? percent(totals.converted, totals.leads) : '—',
              report.stageId ? totals.converted + ' in selected stage' : 'Choose a conversion stage'],
            ['Outgoing calls', totals.outgoing, totals.connected + ' connected · ' + totals.missed + ' missed incoming'],
            ['Avg. connected call', average(totals), 'Outgoing · hh:mm:ss'],
          ].map(([label, value, detail]) => <div key={label} className="panel p-4 sm:p-5">
            <dt className="text-sm font-medium text-slate-600">{label}</dt>
            <dd className="mt-2 text-xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</dd>
            <dd className="mt-1 text-xs text-slate-600">{detail}</dd>
          </div>)}
        </dl>
        <SalesResults key={path} report={report} interval={filters.interval} />
      </>}
  </div>;
}
