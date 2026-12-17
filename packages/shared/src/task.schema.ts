import { z } from 'zod';
import type { TaskStatus } from './constants';

const objectIdString = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const MAX_TASK_TITLE_LENGTH = 200;
export const MAX_TASK_NOTE_LENGTH = 2000;

export const TASK_DUE_FILTERS = ['today', 'overdue', 'upcoming'] as const;
export type TaskDueFilter = (typeof TASK_DUE_FILTERS)[number];

const taskTitleSchema = z
  .string()
  .trim()
  .min(1, 'Title is required')
  .max(MAX_TASK_TITLE_LENGTH, `Title must be at most ${MAX_TASK_TITLE_LENGTH} characters`);

const taskNoteSchema = z
  .string()
  .trim()
  .min(1, 'Note cannot be empty')
  .max(MAX_TASK_NOTE_LENGTH, `Note must be at most ${MAX_TASK_NOTE_LENGTH} characters`);

const dueAtSchema = z.iso.datetime({ offset: true, message: 'dueAt must be an ISO datetime with timezone offset' });

export const createTaskSchema = z.strictObject({
  leadId: objectIdString,
  title: taskTitleSchema,
  dueAt: dueAtSchema,
  note: taskNoteSchema.optional(),
  assignedTo: objectIdString.optional(),
});

export const updateTaskSchema = z
  .strictObject({
    title: taskTitleSchema.optional(),
    note: taskNoteSchema.nullable().optional(),
    dueAt: dueAtSchema.optional(),
    assignedTo: objectIdString.optional(),
    status: z.literal('cancelled').optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field is required',
  });

export const listTasksQuerySchema = z.strictObject({
  due: z.enum(TASK_DUE_FILTERS).optional(),
  leadId: objectIdString.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().trim().min(1).max(128).optional(),
});

export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;
export type ListTasksQuery = z.infer<typeof listTasksQuerySchema>;

export interface TaskResponse {
  id: string;
  companyId: string;
  leadId: string;
  assignedTo: string;
  title: string;
  note?: string;
  dueAt: string;
  status: TaskStatus;
  completedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskListResponse {
  items: TaskResponse[];
  nextCursor: string | null;
}
