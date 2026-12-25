'use client';

import type { UserResponse } from '@mergedialix/shared';
import { ROUND_ROBIN } from '@/lib/lead-assignment';
import { inputClass } from '@/lib/leads';
import { useUser } from '@/lib/user-context';

interface Props {
  users: UserResponse[];
  value: string;
  onChange: (value: string) => void;
  batch?: boolean;
}

export function LeadOwnerSelect({ users, value, onChange, batch }: Props) {
  const user = useUser();
  if (user.role === 'rep') return null;
  const scope = user.role === 'manager' ? 'your team' : 'the company';
  return <div className="min-w-0">
    <label className="block text-sm font-medium">Owner
      <select className={inputClass + ' mt-1 font-normal'} value={value} onChange={event => onChange(event.target.value)}>
        <option value="">Me</option>
        <option value={ROUND_ROBIN}>Round-robin · {user.role === 'manager' ? 'My team' : 'Company'}</option>
        <optgroup label="Choose a member">
          {users.filter(member => member.id !== user.id).map(member =>
            <option key={member.id} value={member.id}>{member.name}</option>)}
        </optgroup>
      </select>
    </label>
    {value === ROUND_ROBIN && <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-xs font-normal leading-5 text-blue-900">
      {batch ? 'Distribute new leads in turn among active sales reps in ' : 'Assign to the next active sales rep in '}
      {scope}.{batch && ' Skipped rows don’t count.'}
    </p>}
  </div>;
}
