'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Brand, Icon } from '@/components/workspace-icons';
import { sampleLeads, updateLead, type DemoAction } from '@/lib/demo';

const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold hover:border-blue-600 hover:text-blue-700';

export default function DemoPage() {
  const [leads, setLeads] = useState(sampleLeads);
  const [selected, select] = useState(0);
  const [message, setMessage] = useState('');
  const lead = leads[selected]!;
  const stats = [
    ['Leads', leads.length],
    ['Calls', leads.reduce((total, row) => total + row.calls, 0)],
    ['Follow-ups', leads.filter(row => row.callback).length],
  ];

  function act(action: DemoAction, feedback: string) {
    setLeads(rows => rows.map((row, index) => index === selected ? updateLead(row, action) : row));
    setMessage(feedback);
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <Link href="/"><Brand /></Link>
        <nav className="flex gap-5 font-semibold text-blue-700">
          <Link href="/login">Log in</Link>
          <Link href="/onboarding">Set up your team →</Link>
        </nav>
      </header>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-950 p-6 text-white">
        <div>
          <h1 className="text-2xl font-bold">Sales workspace demo</h1>
          <p className="mt-2 text-sm text-slate-300">Fictional leads only. No calls are placed. Refresh to start over.</p>
        </div>
        <button className="flex items-center gap-2 text-sm font-semibold text-teal-300" onClick={() => {
          setLeads(sampleLeads);
          select(0);
          setMessage('Demo reset.');
        }}><Icon name="refresh" /> Reset demo</button>
      </div>
      <dl className="my-5 grid grid-cols-3 gap-2 sm:gap-5">
        {stats.map(([label, value]) => (
          <div className="panel p-3 sm:p-5" key={label}>
            <dt className="text-xs text-slate-600 sm:text-sm">{label}</dt>
            <dd className="mt-1 text-2xl font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid items-start gap-5 md:grid-cols-[2fr_3fr]">
        <section className="panel p-4">
          <h2 className="mb-3 font-bold">Select a lead</h2>
          {leads.map((row, index) => (
            <button key={row.name} aria-pressed={selected === index} onClick={() => {
              select(index);
              setMessage('');
            }} className="flex w-full items-center justify-between gap-2 rounded-xl p-3 text-left hover:bg-slate-50 aria-pressed:bg-blue-50 aria-pressed:text-blue-700">
              <span className="font-semibold">{row.name}<span className="block text-xs font-normal text-slate-600">{row.company}</span></span>
              <span className="text-xs">{row.outcome}</span>
            </button>
          ))}
        </section>
        <section className="panel p-5 sm:p-7">
          <h2 className="text-2xl font-bold">{lead.name}</h2>
          <p className="mt-1 text-sm text-slate-600">{lead.company} · Assigned to {lead.owner} · Calls {lead.calls}</p>
          <h3 className="mt-6 mb-3 flex items-center gap-2 font-semibold"><Icon name="phone" />Log a sample call</h3>
          <div className="flex flex-wrap gap-2">
            {(['Interested', 'No answer'] as const).map(outcome => (
              <button className={button} key={outcome} onClick={() => act({type: 'call', outcome}, 'Call logged as ' + outcome + '.')}>{outcome}</button>
            ))}
          </div>
          <h3 className="mt-6 mb-3 flex items-center gap-2 font-semibold"><Icon name="calendar" />{lead.callback ? 'Reschedule follow-up' : 'Schedule a follow-up'}</h3>
          <div className="flex flex-wrap gap-2">
            {(['Today', 'Tomorrow'] as const).map(day => (
              <button className={button + ' aria-pressed:border-blue-600 aria-pressed:bg-blue-50'} aria-pressed={lead.callback === day} key={day}
                onClick={() => act({ type: 'schedule', day }, 'Follow-up scheduled for ' + day.toLowerCase() + '.')}>{day}</button>
            ))}
            {lead.callback && <button className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              onClick={() => act({type: 'complete'}, 'Follow-up completed.')}>Mark complete</button>}
          </div>
          <p role="status" className="mt-4 min-h-5 text-sm text-teal-800">{message}</p>
        </section>
      </div>
    </main>
  );
}
