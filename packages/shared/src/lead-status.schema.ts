import { z } from 'zod';

export const listLeadStatusesQuerySchema = z.strictObject({});

export type ListLeadStatusesQuery = z.infer<typeof listLeadStatusesQuerySchema>;

export interface LeadStatusResponse {
  id: string;
  companyId: string;
  name: string;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface LeadStatusListResponse {
  items: LeadStatusResponse[];
}
