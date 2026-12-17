'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { LeadResponse } from '@mergedialix/shared';
import { LeadForm } from '@/components/lead-form';
import { apiFetch } from '@/lib/api';
import { errorText } from '@/lib/leads';

export default function EditLeadPage() {
  const { id } = useParams<{ id: string }>();
  const [lead, setLead] = useState<LeadResponse | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<LeadResponse>(`/leads/${encodeURIComponent(id)}`)
      .then(setLead)
      .catch((err) => setError(errorText(err)));
  }, [id]);

  return (
    <>
      <h1 className="text-xl font-semibold">Edit lead</h1>
      {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      {!lead && !error && <p className="mt-3 text-sm text-slate-600">Loading…</p>}
      {lead && <LeadForm key={lead.id} lead={lead} />}
    </>
  );
}
