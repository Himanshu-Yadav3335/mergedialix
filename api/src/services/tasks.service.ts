import mongoose, { Types, type ClientSession } from 'mongoose';
import type {
  CreateTaskInput,
  CalendarQuery,
  CalendarCounts,
  ListTasksQuery,
  TaskDueFilter,
  TaskListResponse,
  TaskResponse,
  UpdateTaskInput,
} from '@mergedialix/shared';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../errors/app-error';
import { LeadModel } from '../models/lead.model';
import { TaskModel, type TaskDocument } from '../models/task.model';
import { UserModel } from '../models/user.model';
import { buildOwnerScopeFilter, canAccessOwner, type ScopeAuth } from './role-scope.service';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;
// Asia/Kolkata is fixed UTC+05:30 with no daylight saving time transitions.
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const taskClock = {
  now: (): Date => new Date(),
};

function taskNotFound(): NotFoundError {
  return new NotFoundError('TASK_NOT_FOUND', 'Task not found');
}

function leadNotFound(): NotFoundError {
  return new NotFoundError('LEAD_NOT_FOUND', 'Lead not found');
}

function taskClosed(): ConflictError {
  return new ConflictError('TASK_CLOSED', 'Completed or cancelled tasks cannot be modified');
}

function assigneeNotAllowed(): ForbiddenError {
  return new ForbiddenError('ASSIGNEE_NOT_ALLOWED', 'You cannot assign a task to that user');
}

function invalidAssignee(): AppError {
  return new AppError(
    400,
    'INVALID_ASSIGNEE',
    'assignedTo must reference an active user in your company',
  );
}

/** Malformed ids are treated as "not found" so nothing leaks about existence. */
function parseObjectId(id: string, notFound: () => NotFoundError): Types.ObjectId {
  if (!OBJECT_ID_REGEX.test(id)) {
    throw notFound();
  }
  return new Types.ObjectId(id);
}

function andFilter(conditions: Array<Record<string, unknown>>): Record<string, unknown> {
  const nonEmpty = conditions.filter((condition) => Object.keys(condition).length > 0);
  return nonEmpty.length > 0 ? { $and: nonEmpty } : {};
}

function encodeCursor(dueAt: Date, id: Types.ObjectId): string {
  return Buffer.from(`${dueAt.toISOString()}|${id.toString()}`, 'utf8').toString('base64url');
}

function decodeCursor(cursor: string): { dueAt: Date; id: Types.ObjectId } {
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    throw new ValidationError('Invalid cursor');
  }
  const parts = decoded.split('|');
  if (parts.length !== 2) {
    throw new ValidationError('Invalid cursor');
  }
  const [iso, idStr] = parts;
  const dueAt = new Date(iso ?? '');
  if (!iso || Number.isNaN(dueAt.getTime()) || !idStr || !OBJECT_ID_REGEX.test(idStr)) {
    throw new ValidationError('Invalid cursor');
  }
  return { dueAt, id: new Types.ObjectId(idStr) };
}

function getNextIstMidnight(now: Date): Date {
  const istNow = new Date(now.getTime() + IST_OFFSET_MS);
  const nextMidnightUtcMs =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + 1, 0, 0, 0, 0) -
    IST_OFFSET_MS;
  return new Date(nextMidnightUtcMs);
}

// Both query dates are inclusive IST days. Exclude the following midnight.
function pendingRange(from: string, to: string) {
  const start = new Date(from + 'T00:00:00+05:30');
  const end = new Date(Date.parse(to + 'T00:00:00+05:30') + 86_400_000);
  return { status: 'pending', dueAt: { $gte: start, $lt: end } };
}

function buildDueFilter(due: TaskDueFilter, now: Date): Record<string, unknown> {
  const nextMidnight = getNextIstMidnight(now);
  switch (due) {
    case 'overdue':
      return { status: 'pending', dueAt: { $lt: now } };
    case 'today':
      return { status: 'pending', dueAt: { $gte: now, $lt: nextMidnight } };
    case 'upcoming':
      return { status: 'pending', dueAt: { $gte: nextMidnight } };
  }
}

export function toTaskResponse(task: TaskDocument): TaskResponse {
  const createdAt = task.get('createdAt') as Date;
  const updatedAt = task.get('updatedAt') as Date;
  return {
    id: task._id.toString(),
    companyId: task.companyId.toString(),
    leadId: task.leadId.toString(),
    assignedTo: task.assignedTo.toString(),
    title: task.title,
    ...(task.note ? { note: task.note } : {}),
    dueAt: task.dueAt.toISOString(),
    status: task.status,
    ...(task.completedAt ? { completedAt: task.completedAt.toISOString() } : {}),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export class TasksService {
  private async findScopedTask(
    auth: ScopeAuth,
    id: string,
    session: ClientSession | null,
  ): Promise<TaskDocument> {
    const taskId = parseObjectId(id, taskNotFound);
    const scope = await buildOwnerScopeFilter(auth, 'assignedTo');
    const task = await TaskModel.findOne(andFilter([{ _id: taskId }, scope]))
      .session(session)
      .exec();
    if (!task) {
      throw taskNotFound();
    }
    return task;
  }

  private async resolveAssigneeId(
    auth: ScopeAuth,
    requested: string | undefined,
    session: ClientSession,
  ): Promise<Types.ObjectId> {
    const assigneeId = new Types.ObjectId(requested ?? auth.userId);

    switch (auth.role) {
      case 'admin':
        break;
      case 'rep':
        if (assigneeId.toString() !== auth.userId) {
          throw assigneeNotAllowed();
        }
        break;
      case 'manager':
        if (!(await canAccessOwner(auth, assigneeId))) {
          throw assigneeNotAllowed();
        }
        break;
      default:
        throw assigneeNotAllowed();
    }

    const user = await UserModel.findOne({ _id: assigneeId, isActive: true })
      .select('_id')
      .session(session)
      .lean()
      .exec();
    if (!user) {
      throw invalidAssignee();
    }
    return assigneeId;
  }

  async calendar(auth: ScopeAuth, query: CalendarQuery): Promise<CalendarCounts> {
    const scope = await buildOwnerScopeFilter(auth, 'assignedTo');
    const days = await TaskModel.aggregate<{ _id: string; count: number }>([
      { $match: { ...scope, ...pendingRange(query.from, query.to) } },
      { $group: {
        _id: { $dateToString: { date: '$dueAt', format: '%Y-%m-%d', timezone: '+05:30' } },
        count: { $sum: 1 },
      } },
    ]).exec();
    return Object.fromEntries(days.map(day => [day._id, day.count]));
  }

  async list(auth: ScopeAuth, query: ListTasksQuery): Promise<TaskListResponse> {
    const scope = await buildOwnerScopeFilter(auth, 'assignedTo');
    const conditions: Array<Record<string, unknown>> = [scope];

    if (query.taskId) conditions.push({ _id: new Types.ObjectId(query.taskId) });

    // ANDed with the role scope, so another user's or company's lead adds nothing.
    if (query.leadId) {
      conditions.push({ leadId: new Types.ObjectId(query.leadId) });
    }

    if (query.due) {
      conditions.push(buildDueFilter(query.due, taskClock.now()));
    } else if (query.from && query.to) {
      conditions.push(pendingRange(query.from, query.to));
    }

    if (query.cursor) {
      const cursor = decodeCursor(query.cursor);
      conditions.push({
        $or: [
          { dueAt: { $gt: cursor.dueAt } },
          { dueAt: cursor.dueAt, _id: { $gt: cursor.id } },
        ],
      });
    }

    const rows = await TaskModel.find(andFilter(conditions))
      .sort({ dueAt: 1, _id: 1 })
      .limit(query.limit + 1)
      .exec();

    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toTaskResponse),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.dueAt, last._id) : null,
    };
  }

  async create(auth: ScopeAuth, input: CreateTaskInput): Promise<TaskResponse> {
    const leadId = parseObjectId(input.leadId, leadNotFound);

    return mongoose.connection.transaction(async (session) => {
      const assignedTo = await this.resolveAssigneeId(auth, input.assignedTo, session);
      const leadScope = await buildOwnerScopeFilter(auth, 'ownerId');
      const lead = await LeadModel.findOneAndUpdate(
        andFilter([{ _id: leadId }, leadScope]),
        { $set: { updatedAt: new Date() } },
        { session },
      )
        .select('_id')
        .lean()
        .exec();

      if (!lead) {
        throw leadNotFound();
      }

      const task = new TaskModel({
        leadId,
        assignedTo,
        title: input.title,
        ...(input.note !== undefined ? { note: input.note } : {}),
        dueAt: new Date(input.dueAt),
        status: 'pending',
      });
      await task.save({ session });
      return toTaskResponse(task);
    });
  }

  async update(auth: ScopeAuth, id: string, input: UpdateTaskInput): Promise<TaskResponse> {
    return mongoose.connection.transaction(async (session) => {
      const task = await this.findScopedTask(auth, id, session);
      if (task.status !== 'pending') {
        throw taskClosed();
      }

      if (input.title !== undefined) {
        task.title = input.title;
      }
      if (input.note !== undefined) {
        if (input.note === null) {
          if (task.get('note') !== undefined) {
            task.set('note', undefined);
          }
        } else {
          task.note = input.note;
        }
      }
      if (input.dueAt !== undefined) {
        task.dueAt = new Date(input.dueAt);
      }
      if (input.assignedTo !== undefined) {
        task.assignedTo = await this.resolveAssigneeId(auth, input.assignedTo, session);
      }
      if (input.status === 'cancelled') {
        task.status = 'cancelled';
      }

      await task.save({ session });
      return toTaskResponse(task);
    });
  }

  async complete(auth: ScopeAuth, id: string): Promise<TaskResponse> {
    return mongoose.connection.transaction(async (session) => {
      const task = await this.findScopedTask(auth, id, session);
      if (task.status === 'cancelled') {
        throw taskClosed();
      }
      if (task.status === 'completed') {
        return toTaskResponse(task);
      }

      task.status = 'completed';
      task.completedAt = new Date();
      await task.save({ session });
      return toTaskResponse(task);
    });
  }
}

export const defaultTasksService = new TasksService();
