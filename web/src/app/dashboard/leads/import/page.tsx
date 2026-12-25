'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { IMPORT_BATCH_SIZE, type ImportResult } from '@mergedialix/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { checkFile, fields, keys, parseCsv, previewRows, type Mapping } from '@/lib/lead-csv';
import { buttonClass, errorText, inputClass, useLeadOptions } from '@/lib/leads';
import { LeadOwnerSelect } from '@/components/lead-owner-select';
import { assignmentInput } from '@/lib/lead-assignment';

const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6';
const link = 'text-sm font-medium text-blue-700 hover:underline';
const tones = {
  created: 'bg-emerald-50 text-emerald-800',
  duplicate: 'bg-amber-50 text-amber-900',
  invalid: 'bg-rose-50 text-rose-800',
  ready: 'bg-blue-50 text-blue-800',
  pending: 'bg-slate-100 text-slate-600',
};

type Sheet = ReturnType<typeof parseCsv> & { name: string };

export default function ImportPage() {
  const [sheet, setSheet] = useState<Sheet>();
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);

  async function open(files: FileList | null) {
    if (!files?.length || reading) return;
    setError('');
    setReading(true);
    try {
      const file = files[0];
      if (!file || files.length !== 1) throw new Error('Choose one CSV file at a time.');
      checkFile(file);
      const buffer = await file.arrayBuffer();
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch {
        throw new Error('Save the file as UTF-8 CSV and try again.');
      }
      setSheet({ ...parseCsv(text), name: file.name });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="space-y-5">
      <Link className={link} href="/dashboard/leads">← Leads</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Import leads</h1>
        <a href="/lead-template.csv" download className={link}>↓ Download CSV template</a>
      </div>
      {sheet ? <Review sheet={sheet} reset={() => setSheet(undefined)} /> : (
        <section className={card}>
          <label
            onDragOver={event => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              void open(event.dataTransfer.files);
            }}
            className={`flex cursor-pointer flex-col items-center rounded-xl border-2 border-dashed px-4 py-14 text-center transition focus-within:ring-2 focus-within:ring-blue-600 ${dragging ? 'border-blue-600 bg-blue-100' : 'border-blue-200 bg-blue-50/50 hover:bg-blue-50'}`}>
            <svg aria-hidden="true" className="mb-5 size-14 rounded-2xl bg-white p-3 text-blue-700 shadow-sm" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5" />
            </svg>
            <span className="text-lg font-semibold">Drop your CSV here</span>
            <span className="mb-5 mt-1 text-sm text-slate-600">UTF-8 CSV · 1 MiB max · 500 leads · 50 columns</span>
            <span className={buttonClass}>{reading ? 'Reading file…' : 'Choose file'}</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" disabled={reading}
              onChange={event => { void open(event.target.files); event.target.value = ''; }} />
          </label>
          {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
          <p className="mt-5 text-sm leading-6 text-slate-600">
            Include a header row, name and phone. You can match columns and review every row before saving.
            Existing leads keep their current details.
          </p>
        </section>
      )}
    </div>
  );
}

function Review({ sheet, reset }: { sheet: Sheet; reset: () => void }) {
  const options = useLeadOptions();
  const [mapping, setMapping] = useState<Mapping>(sheet.mapping);
  const [ownerId, setOwnerId] = useState('');
  const [statusId, setStatusId] = useState('');
  const [results, setResults] = useState<Record<number, ImportResult>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const rows = useMemo(
    () => previewRows(sheet.rows, sheet.headers.length, mapping, sheet.numbers),
    [sheet, mapping],
  );
  const mapped = Object.values(mapping).filter(value => value !== undefined);
  const warning = mapping.name === undefined || mapping.phone === undefined
    ? 'Match both name and phone to continue.'
    : new Set(mapped).size !== mapped.length ? 'Use each CSV column only once.' : '';
  const remaining = rows.filter(row => !row.result && !results[row.number]);
  const processed = rows.length - remaining.length;
  const [noReps, setNoReps] = useState(false);
  const started = busy || !!error || Object.keys(results).length > 0;
  const done = !warning && remaining.length === 0;

  useEffect(() => {
    if (!busy) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  async function submit() {
    setNoReps(false);
    setBusy(true);
    setError('');
    try {
      for (let i = 0; i < remaining.length; i += IMPORT_BATCH_SIZE) {
        const batch = remaining.slice(i, i + IMPORT_BATCH_SIZE);
        const response = await apiFetch<{ results: ImportResult[] }>('/leads/import', {
          method: 'POST',
          body: JSON.stringify({
            rows: batch.map(row => row.values), ...assignmentInput(ownerId), statusId: statusId || undefined,
          }),
        });
        if (response.results.length !== batch.length) throw new Error('Incomplete batch response.');
        const updates: Record<number, ImportResult> = {};
        batch.forEach((row, index) => {
          const result = response.results[index];
          if (!result) throw new Error('Missing row result.');
          updates[row.number] = result;
        });
        setResults(current => ({ ...current, ...updates }));
      }
    } catch (err) {
      setNoReps(err instanceof ApiError && err.code === 'NO_ACTIVE_REPS');
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="min-w-0 break-all font-semibold">{sheet.name} <span className="font-normal text-slate-500">· {rows.length} rows</span></h2>
          <button className={link} disabled={busy} onClick={reset}>{started ? 'Import another file' : 'Change file'}</button>
        </div>
        {!started && (
          <fieldset className="mt-5 grid gap-4 border-t border-slate-100 pt-4 text-sm font-medium sm:grid-cols-2 lg:grid-cols-3">
            {keys.map(key => (
              <label key={key}>{fields[key]}{(key === 'name' || key === 'phone') && ' *'}
                <select className={inputClass + ' mt-1.5 font-normal'} value={mapping[key] ?? ''}
                  onChange={e => setMapping({ ...mapping, [key]: e.target.value === '' ? undefined : Number(e.target.value) })}>
                  <option value="">{key === 'name' || key === 'phone' ? 'Choose column' : 'Ignore'}</option>
                  {sheet.headers.map((header, i) => <option key={i} value={i}>{i + 1}. {header || 'Untitled'}</option>)}
                </select>
              </label>
            ))}
            <LeadOwnerSelect batch users={options.users} value={ownerId} onChange={setOwnerId} />
            <label>Initial status
              <select className={inputClass + ' mt-1.5 font-normal'} value={statusId} onChange={e => setStatusId(e.target.value)}>
                <option value="">Default status</option>
                {options.statuses.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          </fieldset>
        )}
        {(warning || options.error) && <p role="alert" className="mt-3 text-sm text-amber-800">{warning || options.error}</p>}
      </section>
      {!warning && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">{done ? started ? 'Import complete' : 'No rows ready to import' : started ? 'Import progress' : 'Review leads'}</h2>
            <div className="flex flex-wrap gap-2 text-xs font-semibold" aria-live="polite">
              {(['created', 'duplicate', 'invalid'] as const).map(status => (
                <span key={status} className={`rounded-full px-3 py-1 capitalize ${tones[status]}`}>
                  {status} · {rows.filter(row => (row.result ?? results[row.number])?.status === status).length}
                </span>
              ))}
            </div>
          </div>
          {started && (
            <div className="mt-4 flex items-center gap-4 text-sm tabular-nums">
              <progress aria-label="Rows processed" className="h-2 w-full accent-blue-600" value={processed} max={rows.length} />
              {processed}/{rows.length}
            </div>
          )}
          <div className="my-5 max-h-96 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-100 text-xs text-slate-600">
                <tr className="[&>th]:whitespace-nowrap [&>th]:p-3">
                  <th>Row</th><th>Result</th>
                  {keys.map(key => mapping[key] !== undefined && <th key={key}>{fields[key]}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map(row => {
                  const result = row.result ?? results[row.number];
                  const status = result?.status ?? (started ? 'pending' : 'ready');
                  return (
                    <tr key={row.number} className="[&>td]:p-3">
                      <td className="text-slate-500">{row.number}</td>
                      <td className="min-w-32">
                        <span className={`rounded-md px-2 py-1 text-xs font-medium capitalize ${tones[status]}`}>{status}</span>
                        {row.issue && <p className="mt-1 text-xs text-slate-600">{row.issue}</p>}
                        {!row.issue && result?.status === 'invalid' && <p className="mt-1 text-xs text-red-700">{result.message}</p>}
                      </td>
                      {keys.map(key => mapping[key] !== undefined && (
                        <td key={key} className="max-w-60 break-words">{row.values[key] || '—'}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {noReps && <div className="mb-3 max-w-sm">
            <LeadOwnerSelect batch users={options.users} value={ownerId} onChange={setOwnerId} />
          </div>}
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error} Completed rows are saved. Retry to continue.</p>}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-lg text-sm text-slate-600">{done
              ? 'Duplicates and invalid rows were skipped. You can correct and re-upload the file.'
              : 'Keep this tab open and stay on this page until the import finishes. Existing phone numbers will be skipped.'}</p>
            {done ? <Link href="/dashboard/leads" className={buttonClass}>View leads</Link> : (
              <button disabled={busy} className={buttonClass} onClick={submit}>
                {busy ? 'Importing…' : error ? 'Retry remaining rows' : 'Import ' + remaining.length + (remaining.length === 1 ? ' lead' : ' leads')}
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
