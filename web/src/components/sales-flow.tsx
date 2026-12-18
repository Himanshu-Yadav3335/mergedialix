'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from './workspace-icons';

const steps = [
  ['leads', 'Add a lead', 'Capture the enquiry', 'Asha from Fern Studio asks for a product tour. Add her contact details and the source of the enquiry.'],
  ['leads', 'Assign a rep', 'Give Meera ownership', 'The manager assigns Asha to Meera. Meera can now find the lead in her own list.'],
  ['phone', 'Call & sync', 'Call from an Android SIM', 'Meera calls Asha from her usual dialler. With business call sync enabled, the call appears in the CRM.'],
  ['calendar', 'Follow up', 'Choose a call outcome', 'Meera records the outcome and sets a reminder. Pick an outcome to see what happens next.'],
  ['chart', 'Review', 'Check the result', 'The manager reviews activity and the lead history. A completed call and a won deal are tracked separately.'],
] as const;

export function SalesFlow() {
  const [stage, setStage] = useState(0);
  const [answered, setAnswered] = useState(true);
  const [, , title, copy] = steps[stage] ?? steps[0];
  const outcome = answered ? 'Interested' : 'No answer';
  const task = answered ? 'Product tour' : 'Retry call';
  return (
    <div className="mt-9">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5" role="group" aria-label="Sales workflow steps">
        {steps.map(([icon, label], index) => (
          <button key={label} onClick={() => setStage(index)} aria-pressed={index === stage}
            className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-3 text-left text-sm font-semibold hover:border-blue-500 aria-pressed:border-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white md:p-5 md:text-base">
            <span className="flex w-full items-center justify-between"><Icon name={icon} />0{index + 1}</span>
            {label}
          </button>
        ))}
      </div>
      <div className="mt-4 grid items-center gap-6 rounded-3xl bg-slate-50 p-5 sm:p-9 md:grid-cols-2">
        <div aria-live="polite">
          <h3 className="text-2xl font-bold tracking-tight">{title}</h3>
          <p className="mt-3 mb-5 max-w-md leading-relaxed text-slate-600">{copy}</p>
          {stage < 4 ?
            <button className="inline-flex items-center gap-2 font-semibold text-blue-700" onClick={() => setStage(stage + 1)}>
              Next step <Icon name="arrow" />
            </button> :
            <Link className="font-semibold text-blue-700" href="/demo">Try for free →</Link>}
        </div>
        <div className="panel p-5">
          <div className="flex items-center gap-3">
            <strong className="rounded-full bg-blue-100 p-3 text-blue-700">AR</strong>
            <div><strong>Asha Rao</strong><p className="text-sm text-slate-500">Fern Studio · Website enquiry</p></div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-sm">
            {['New', 'Assigned', 'Call synced', outcome, answered ? 'Won after tour' : 'Retry pending'].slice(0, stage+1).map((label, i) => (
              <span key={label} className="inline-flex items-center gap-1">
                {i > 0 && <Icon name="arrow" size={14} />}
                <span className="rounded-md bg-blue-50 px-2 py-1 text-blue-800">{label}</span>
              </span>
            ))}
          </div>
          {stage >= 1 && <p className="mt-3 text-sm">Owner · Meera</p>}
          {stage === 3 && (
            <div role="group" aria-label="Sample call outcome" className="mt-4 flex flex-wrap gap-2">
              {['Interested', 'No answer'].map((option, i) => (
                <button key={option} aria-pressed={option === outcome} onClick={() => setAnswered(i === 0)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold aria-pressed:bg-slate-950 aria-pressed:text-white">{option}</button>
              ))}
            </div>
          )}
          {stage >= 3 && <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-teal-50 p-3 text-sm font-semibold text-teal-900">
            <Icon name="calendar" />{task} · {stage === 4 && answered ? 'Completed' : 'Tomorrow at 11 am'}
          </p>}
        </div>
      </div>
    </div>
  );
}
