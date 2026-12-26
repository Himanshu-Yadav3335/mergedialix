'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_STAGES, STAGE_COLORS, savePipelineSchema, type LeadStatusListResponse, type LeadStatusResponse } from '@mergedialix/shared';
import { apiFetch } from '@/lib/api';
import { buttonClass, inputClass, errorText } from '@/lib/leads';
import { reorder, stageColor, stageDrafts, stageInk } from '@/lib/pipeline';

interface Props {
  stages: LeadStatusResponse[];
  close: () => void;
  saved: (stages: LeadStatusResponse[]) => void;
}

const action = 'size-8 rounded-lg border border-slate-200 text-base hover:bg-slate-100 disabled:opacity-30';

export function PipelineSettings({ stages, close, saved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState(() => stageDrafts(stages).map(row => ({ ...row, key: row.id! })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);

  function add() {
    setRows([...rows, { key: crypto.randomUUID(), name: '', color: stageColor(rows.length) }]);
    requestAnimationFrame(() => dialog.current?.querySelectorAll('input').item(rows.length)?.focus());
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const result = savePipelineSchema.safeParse({ stages: rows.map(({ key, ...row }) => row) });
    if (!result.success) return setError(result.error.issues[0]?.message ?? 'Check the stage names.');
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch<LeadStatusListResponse>('/lead-statuses', {
        method: 'PUT', body: JSON.stringify(result.data),
      });
      saved(response.items);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return <dialog ref={dialog} aria-labelledby="pipeline-settings" onCancel={event => busy ? event.preventDefault() : close()}
    className="m-auto w-[min(40rem,95vw)] rounded-2xl bg-white text-sm text-slate-900 shadow-xl backdrop:bg-slate-950/40">
    <form onSubmit={submit} className="flex max-h-[88dvh] flex-col">
      <header className="border-b border-slate-200 p-5">
        <h2 id="pipeline-settings" className="text-lg font-semibold">Pipeline settings</h2>
        <p className="mt-1 text-slate-600">The first stage is the default for new leads. Reordering keeps existing leads in their current stages.</p>
      </header>
      <fieldset disabled={busy} className="min-h-0 space-y-3 overflow-y-auto p-4">
        {rows.map((row, index) => (
          <div key={row.key} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl bg-slate-50 p-3 sm:grid-cols-[1fr_8rem_auto]">
            <label className="col-span-2 min-w-0 sm:col-span-1">
              <span className="mb-1 block text-xs font-medium text-slate-600">Stage {index + 1}{index === 0 && ' · Default'}</span>
              <input className={inputClass} required maxLength={60} placeholder="Stage name" value={row.name}
                onChange={e => setRows(rows.map(item => item === row ? { ...row, name: e.target.value } : item))} />
            </label>
            <select aria-label={'Colour for stage ' + (index + 1)} value={row.color}
              className={inputClass + ' self-end font-semibold capitalize'} style={{ color: stageInk(index, row.color) }}
              onChange={e => {
                const color = STAGE_COLORS.find(value => value === e.target.value);
                if (color) setRows(rows.map(item => item === row ? { ...row, color } : item));
              }}>
              {STAGE_COLORS.map(color => <option key={color} value={color} style={{ color: stageInk(index, color) }}>● {color}</option>)}
            </select>
            <div className="flex gap-1 self-end pb-1">
              <button type="button" className={action} aria-label={'Move stage ' + (index + 1) + ' up'}
                disabled={!index} onClick={() => setRows(reorder(rows, index, -1))}>↑</button>
              <button type="button" className={action} aria-label={'Move stage ' + (index + 1) + ' down'}
                disabled={index === rows.length - 1} onClick={() => setRows(reorder(rows, index, 1))}>↓</button>
              {!row.id && <button type="button" aria-label="Remove unsaved stage" className={action}
                onClick={() => setRows(rows.filter(item => item !== row))}>×</button>}
            </div>
          </div>
        ))}
        <button type="button" disabled={rows.length >= MAX_STAGES} className="p-2 font-medium text-blue-700 disabled:text-slate-400"
          onClick={add}>+ Add stage</button>
      </fieldset>
      <footer className="border-t border-slate-200 p-4">
        {error && <p role="alert" className="mb-3 text-rose-700">{error}</p>}
        <div className="flex items-center justify-end gap-3">
          <button type="button" disabled={busy} className="p-2 font-medium" onClick={close}>Cancel</button>
          <button disabled={busy || !rows.length} className={buttonClass}>{busy ? 'Saving…' : 'Save pipeline'}</button>
        </div>
      </footer>
    </form>
  </dialog>;
}
