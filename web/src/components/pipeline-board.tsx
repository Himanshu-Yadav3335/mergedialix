'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { LeadResponse, LeadStatusResponse } from '@mergedialix/shared';
import { stageInk } from '@/lib/pipeline';

interface BoardProps {
  stages: LeadStatusResponse[];
  leads: LeadResponse[];
  ownerName: (id: string) => string;
  move: (lead: LeadResponse, statusId: string) => void;
  disabled: boolean;
  more: boolean;
}

export function PipelineBoard({ stages, leads, ownerName, move, disabled, more }: BoardProps) {
  const [dragging, setDragging] = useState('');
  const [target, setTarget] = useState('');
  const grouped = new Map(stages.map(stage => [stage.id, [] as LeadResponse[]]));
  for (const lead of leads) grouped.get(lead.statusId)?.push(lead);

  function reset() {
    setDragging('');
    setTarget('');
  }

  return <section aria-label="Sales pipeline" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
      <p>Drag a card or use its stage menu to move it.</p>
      <p>{leads.length} loaded{more && ' · Load more below for additional leads'}</p>
    </div>
    {leads.some(lead => !grouped.has(lead.statusId)) &&
      <p role="alert" className="text-sm text-amber-900">Some stages are unavailable. Reload or switch to List to see all leads.</p>}
    <div className="flex items-stretch gap-4 overflow-x-auto pb-4" tabIndex={0} role="region" aria-label="Pipeline columns">
      {stages.map((stage, index) => {
        const cards = grouped.get(stage.id)!;
        const ink = stageInk(index, stage.color);
        return <section key={stage.id} aria-label={stage.name}
          className={'min-h-60 w-[min(17.5rem,82vw)] shrink-0 rounded-2xl border border-slate-200 p-3 ' +
            (target === stage.id ? 'bg-blue-50 ring-2 ring-inset ring-blue-500' : 'bg-slate-100/80')}
          onDragOver={event => {
            if (!dragging || disabled) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            setTarget(stage.id);
          }}
          onDragLeave={event => {
            if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTarget('');
          }}
          onDrop={event => {
            event.preventDefault();
            const lead = leads.find(item => item.id === dragging);
            reset();
            if (lead && !disabled) move(lead, stage.id);
          }}>
          <header className="mb-3 flex items-center gap-2 rounded-t-lg border-t-[3px] px-1 pt-3" style={{ borderColor: ink }}>
            <h2 className="min-w-0 break-words text-sm font-semibold">{stage.name}</h2>
            <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-semibold" style={{ color: ink }}>{cards.length}</span>
          </header>
          <div className="max-h-[60dvh] space-y-3 overflow-y-auto">
            {!cards.length && <p className="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-500">
              {more ? 'No cards loaded' : 'No leads here'}
            </p>}
            {cards.map(lead => (
              <article key={lead.id} draggable={!disabled}
                className={'rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm ' +
                  (dragging === lead.id ? 'opacity-50' : 'cursor-grab active:cursor-grabbing')}
                onDragStart={event => {
                  event.dataTransfer.setData('application/x-mergedialix-lead', lead.id);
                  event.dataTransfer.effectAllowed = 'move';
                  setDragging(lead.id);
                }} onDragEnd={reset}>
                <Link draggable={false} className="break-words font-semibold text-slate-900 hover:text-blue-700 hover:underline"
                  href={'/dashboard/leads/' + lead.id}>{lead.name}</Link>
                <p className="mt-1 text-xs tabular-nums text-slate-500">{lead.phone}</p>
                <div className="my-3 flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="truncate">{ownerName(lead.ownerId)}</span>
                  {lead.source && <span className="max-w-[50%] truncate rounded bg-slate-100 px-2 py-1">{lead.source}</span>}
                </div>
                <select aria-label={'Stage for ' + lead.name} value={stage.id} disabled={disabled}
                  className="w-full cursor-pointer rounded-lg px-2 py-2 text-xs font-semibold disabled:opacity-50"
                  style={{ color: ink, backgroundColor: ink + '10' }}
                  onChange={event => move(lead, event.target.value)}>
                  {stages.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
              </article>
            ))}
          </div>
        </section>;
      })}
    </div>
  </section>;
}
