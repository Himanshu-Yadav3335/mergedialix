'use client';

import { useState } from 'react';
import { Icon } from './workspace-icons';

const series = [
  { label: 'Calls', icon: 'phone', values: [24, 38, 27, 48, 35, 21, 15] },
  { label: 'New leads', icon: 'leads', values: [5, 4, 7, 3, 9, 2, 2] },
  { label: 'Follow-ups', icon: 'calendar', values: [3, 7, 4, 5, 6, 2, 1] },
] as const;
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ActivityPreview() {
  const [metric, selectMetric] = useState<number>(0);
  const { label, values } = series[metric] ?? series[0];
  const peak = Math.max(...values);
  return (
    <section aria-label="Interactive dashboard preview" className="rounded-3xl bg-blue-600 p-3 shadow-xl shadow-blue-900/15 sm:p-5">
      <div className="mb-4 flex items-center justify-between px-2 pt-1 text-white">
        <span className="flex items-center gap-2 font-semibold"><Icon name="overview" />Team overview</span>
        <span className="text-xs text-blue-100">Sample week</span>
      </div>
      <div className="rounded-2xl bg-white p-3 sm:p-6">
        <div className="grid grid-cols-3 gap-1 sm:gap-3">
          {series.map((item, index) => (
            <button key={item.label} type="button" aria-pressed={metric === index}
              onClick={() => selectMetric(index)}
              className="rounded-xl border border-slate-200 px-1 py-3 text-left text-slate-600 hover:bg-slate-50 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:text-blue-700 sm:px-3">
              <Icon name={item.icon} />
              <span className="mt-2 block text-[11px] sm:text-sm">{item.label}</span>
              <strong className="text-xl sm:text-2xl">{item.values.reduce<number>((a,b) => a+b, 0)}</strong>
            </button>
          ))}
        </div>
        <div aria-live="polite">
          <h2 className="mt-6 text-sm font-semibold">{label} by day</h2>
          <div className="mt-3 flex justify-between gap-2 text-center text-xs text-slate-600">
            {values.map((value, i) => (
              <div key={days[i]} className="flex flex-1 flex-col items-center">
                <div className="flex h-32 w-full flex-col items-center justify-end gap-1">
                  {value}
                  <div style={{height: 80 * value / peak + '%'}}
                    className={`w-3/4 max-w-9 rounded-t-md ${value === peak ? 'bg-blue-600' : 'bg-blue-200'}`} />
                </div>
                <span className="mt-2">{days[i]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
