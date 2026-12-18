export type DemoLead = {
  name: string;
  company: string;
  owner: string;
  calls: number;
  outcome: 'New' | 'Interested' | 'No answer';
  callback: 'Today' | 'Tomorrow' | null;
};

export const sampleLeads: readonly DemoLead[] = [
  { name: 'Asha Rao', company: 'Fern Studio', owner: 'Meera', calls: 0, outcome: 'New', callback: null },
  { name: 'Kabir Roy', company: 'Lake Works', owner: 'Arjun', calls: 2, outcome: 'Interested', callback: 'Today' },
  { name: 'Neha Das', company: 'Pine Labs Demo', owner: 'Meera', calls: 1, outcome: 'No answer', callback: 'Tomorrow' },
];

export type DemoAction =
  | { type: 'call'; outcome: Exclude<DemoLead['outcome'], 'New'> }
  | { type: 'schedule'; day: NonNullable<DemoLead['callback']> }
  | { type: 'complete' };

export function updateLead(lead: DemoLead, action: DemoAction): DemoLead {
  switch (action.type) {
    case 'call': return { ...lead, calls: lead.calls + 1, outcome: action.outcome };
    case 'schedule': return { ...lead, callback: action.day };
    case 'complete': return { ...lead, callback: null };
  }
}
