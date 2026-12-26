import { z } from 'zod';

export const STAGE_COLORS = ['blue', 'amber', 'orange', 'violet', 'green', 'red', 'teal', 'slate'] as const;
export type StageColor = typeof STAGE_COLORS[number];
export const MAX_STAGES = 50;

const stage = z.strictObject({
  id: z.string().regex(/^[a-f\d]{24}$/).optional(),
  updatedAt: z.iso.datetime().optional(),
  name: z.string().trim().min(1).max(60),
  color: z.enum(STAGE_COLORS),
}).refine(item => Boolean(item.id) === Boolean(item.updatedAt), 'Existing stages need an ID and timestamp.');

export const savePipelineSchema = z.strictObject({
  stages: z.array(stage).min(1).max(MAX_STAGES),
}).refine(({ stages }) => new Set(stages.map(item => item.name.toLowerCase())).size === stages.length,
  'Stage names must be unique.').refine(({ stages }) => {
    const ids = stages.flatMap(item => item.id ? [item.id] : []);
    return new Set(ids).size === ids.length;
  }, 'Each existing stage must appear once.');

export type SavePipelineInput = z.infer<typeof savePipelineSchema>;

export const listLeadStatusesQuerySchema = z.strictObject({});

export type ListLeadStatusesQuery = z.infer<typeof listLeadStatusesQuerySchema>;

export interface LeadStatusResponse {
  id: string;
  companyId: string;
  name: string;
  position: number;
  color?: StageColor;
  createdAt: string;
  updatedAt: string;
}

export interface LeadStatusListResponse {
  items: LeadStatusResponse[];
}
