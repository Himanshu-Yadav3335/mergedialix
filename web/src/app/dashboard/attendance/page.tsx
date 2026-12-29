'use client';

import { useEffect, useState } from 'react';
import type { AttendanceAction, AttendanceMonth, AttendanceTeam, UserResponse } from '@mergedialix/shared';
import { useUser } from '@/lib/user-context';
import { apiFetch, fetchCsv } from '@/lib/api';
import { directory } from '@/lib/members';
import { attendanceUrls } from '@/lib/attendance';
import { indiaDate, canViewTeam } from '@/lib/reports';
import { Calendar } from './calendar';
import { Team } from './team';
import { TimeCard } from './time-card';

const field = 'block w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal';
const button = 'rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50';

export default function Attendance() {
  const user = useUser();
  const manager = canViewTeam(user.role);
  const [selection, setSelection] = useState('');
  const [today, setToday] = useState(indiaDate);
  const [employee, setEmployee] = useState('');
  const [members, setMembers] = useState<UserResponse[]>([]);
  const [directoryFailed, setDirectoryFailed] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [month, setMonth] = useState<{ url: string; report: AttendanceMonth }>();
  const [team, setTeam] = useState<{ url: string; report: AttendanceTeam }>();
  const date = selection || today;
  const urls = attendanceUrls(date, employee, pages.at(-1));
  const update = () => setRefresh(v => v + 1);
  const pickDate = (value: string) => { setSelection(value); setPages([]); };
  const pickEmployee = (id: string) => { setEmployee(id); setPages([]); };

  useEffect(() => {
    if (!manager) return;
    const controller = new AbortController();
    directory(url => apiFetch(url, { signal: controller.signal })).then(items => {
      if (!controller.signal.aborted) setMembers(items.sort((a, b) => a.name.localeCompare(b.name)));
    }).catch(() => { if (!controller.signal.aborted) setDirectoryFailed(true); });
    return () => controller.abort();
  }, [manager]);

  useEffect(() => {
    const timer = setInterval(update, 30000);
    window.addEventListener('focus', update);
    return () => { clearInterval(timer); window.removeEventListener('focus', update); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setFailure('');
    const load = async () => {
      try {
        const data = await apiFetch<AttendanceMonth>(urls.calendar, options);
        if (controller.signal.aborted) return;
        setToday(data.today.date);
        setMonth({ url: urls.calendar, report: data });
        if (manager) {
          const rows = await apiFetch<AttendanceTeam>(urls.team, options);
          if (!controller.signal.aborted) setTeam({ url: urls.team, report: rows });
        }
      } catch (err) { if (!controller.signal.aborted) setFailure((err as Error).message); }
    };
    void load();
    return () => controller.abort();
  }, [urls.calendar, urls.team, refresh, manager]);

  async function change(action: AttendanceAction['action']) {
    if (!month || busy) return;
    setBusy(true);
    setMessage('');
    const { version, date } = month.report.today;
    try {
      await apiFetch('/attendance', { method: 'POST', body: JSON.stringify({ action, version, date }) });
      setMessage('Attendance saved.');
    } catch (err) { setMessage((err as Error).message); }
    finally { setBusy(false); update(); }
  }

  async function download() {
    setExporting(true);
    setMessage('');
    try {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await fetchCsv(urls.csv));
      link.download = 'attendance-' + date.slice(0, 7) + '.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch (err) { setMessage((err as Error).message); }
    finally { setExporting(false); }
  }

  return <div className="space-y-5 text-slate-900">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
        <p className="mt-1 text-sm text-slate-600">Monday–Friday · 9 am–6 pm IST · One shift per day</p></div>
      <button className={button} onClick={update}>Refresh</button>
    </header>
    {failure && <p role="alert" className="text-red-700">{failure}</p>}
    {message && <p role="status" className="text-sm">{message}</p>}
    {month ? <TimeCard key={today} day={month.report.today} busy={busy} change={change}/> :
      !failure && <p role="status">Loading attendance…</p>}
    <div className="panel flex flex-wrap items-end gap-3 p-4 text-sm font-semibold">
      <label className="min-w-0 flex-1 basis-44">Report date
        <input className={field} type="date" min="1900-01-01" max="2199-12-31" value={date}
          onChange={e => { if (e.target.validity.valid) pickDate(e.target.value); }}/></label>
      <button className={button} onClick={() => pickDate('')}>Today</button>
      {manager && <>
        <label className="min-w-0 flex-1 basis-56">Employee
          <select className={field} value={employee} onChange={e => pickEmployee(e.target.value)}>
            <option value="">All employees</option>
            {members.map(m => <option value={m.id} key={m.id}>{m.name}{m.isActive ? '' : ' (inactive)'}</option>)}
            {employee && !members.some(m => m.id === employee) && <option value={employee}>Selected employee</option>}
          </select>
        </label>
        <button className="rounded-lg bg-blue-600 px-4 py-2.5 text-white hover:bg-blue-700 disabled:opacity-50"
          disabled={exporting || date.slice(0, 7) > today.slice(0, 7)} onClick={download}>
          {exporting ? 'Exporting…' : 'Export month CSV ↓'}</button>
      </>}
      {directoryFailed && <p className="text-amber-800">Employee list unavailable. Select a name below.</p>}
    </div>
    <div className={manager ? 'grid items-start gap-5 xl:grid-cols-[minmax(340px,0.85fr)_minmax(0,1.45fr)]' : 'max-w-2xl'}>
      {month?.url === urls.calendar ? <Calendar report={month.report} date={date} select={pickDate}/> :
        <div>{!failure && 'Loading calendar…'}</div>}
      {manager && (team?.url === urls.team ? <Team report={team.report} date={date} select={pickEmployee}
        previous={pages.length ? () => setPages(pages.slice(0,-1)) : undefined}
        next={cursor => setPages([...pages, cursor])}/> : !failure && <p>Loading team…</p>)}
    </div>
    <p className="text-xs leading-5 text-slate-600">Check-ins from 9:01 am are late on weekdays. Absences appear at 6 pm once tracking starts.
      Weekends are off. Days before tracking began are untracked. A missing check-out is marked incomplete at midnight IST.</p>
  </div>;
}
