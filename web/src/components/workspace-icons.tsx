const paths = {
  billing: 'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM2 10h20M6 15h4',
  setup: 'M3 6l2 2 4-4M12 6h9M3 16l2 2 4-4M12 16h9',
  members: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M19 7v8m-4-4h8',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  leads: 'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8m2 4a5 5 0 0 1 4 5',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2',
  chart: 'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  import: 'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  logout: 'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  phone: 'M4 3h4l2 5-3 2a15 15 0 0 0 7 7l2-3 5 2v4q0 2-3 1A19 19 0 0 1 3 6q-1-3 1-3Z',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  refresh: 'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
};

export function Icon({ name, size = 19 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={paths[name]} />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-slate-950">
      <svg aria-hidden="true" width="35" height="35" viewBox="0 0 36 36" fill="none">
        <rect width="36" height="36" rx="11" fill="#244fe8" />
        <path d="M8 25V11l10 11 10-11v14" stroke="white" strokeWidth="3.6" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="18" cy="11" r="2.6" fill="#80f3dc" />
      </svg>
      Mergedialix
    </span>
  );
}
