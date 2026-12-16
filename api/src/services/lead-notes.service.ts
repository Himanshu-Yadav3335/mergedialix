import mongoose, { Types } from 'mongoose';
import type {
  CreateLeadNoteInput,
  LeadNoteListResponse,
  LeadNoteResponse,
  ListLeadNotesQuery,
} from '@mergedialix/shared';
import { NotFoundError } from '../errors/app-error';
import { LeadModel } from '../models/lead.model';
import { LeadNoteModel, type LeadNoteDocument } from '../models/lead-note.model';
import { buildOwnerScopeFilter, type ScopeAuth } from './role-scope.service';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

function leadNotFound(): NotFoundError {
  return new NotFoundError('LEAD_NOT_FOUND', 'Lead not found');
}

/** Malformed ids are treated as "not found" so nothing leaks about existence. */
function parseLeadId(id: string): Types.ObjectId {
  if (!OBJECT_ID_REGEX.test(id)) {
    throw leadNotFound();
  }
  return new Types.ObjectId(id);
}

function andFilter(conditions: Array<Record<string, unknown>>): Record<string, unknown> {
  const nonEmpty = conditions.filter((condition) => Object.keys(condition).length > 0);
  return nonEmpty.length > 0 ? { $and: nonEmpty } : {};
}

export function toLeadNoteResponse(note: LeadNoteDocument): LeadNoteResponse {
  const createdAt = note.get('createdAt') as Date;
  return {
    id: note._id.toString(),
    companyId: note.companyId.toString(),
    leadId: note.leadId.toString(),
    authorId: note.authorId.toString(),
    body: note.body,
    createdAt: createdAt.toISOString(),
  };
}

export class LeadNotesService {
  async list(
    auth: ScopeAuth,
    id: string,
    query: ListLeadNotesQuery,
  ): Promise<LeadNoteListResponse> {
    const leadId = parseLeadId(id);
    const scope = await buildOwnerScopeFilter(auth, 'ownerId');
    const lead = await LeadModel.findOne(andFilter([{ _id: leadId }, scope]))
      .select('_id')
      .lean()
      .exec();
    if (!lead) {
      throw leadNotFound();
    }

    const conditions: Array<Record<string, unknown>> = [{ leadId }];
    if (query.cursor) {
      conditions.push({ _id: { $gt: new Types.ObjectId(query.cursor) } });
    }

    const rows = await LeadNoteModel.find(andFilter(conditions))
      .sort({ _id: 1 })
      .limit(query.limit + 1)
      .exec();

    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toLeadNoteResponse),
      nextCursor: rows.length > query.limit && last ? last._id.toString() : null,
    };
  }

  /**
   * Updates lead.updatedAt in-scope before inserting the note in one transaction,
   * preventing orphan notes if the lead is deleted concurrently.
   */
  async create(
    auth: ScopeAuth,
    id: string,
    input: CreateLeadNoteInput,
  ): Promise<LeadNoteResponse> {
    const leadId = parseLeadId(id);
    return mongoose.connection.transaction(async (session) => {
      const scope = await buildOwnerScopeFilter(auth, 'ownerId');
      const lead = await LeadModel.findOneAndUpdate(
        andFilter([{ _id: leadId }, scope]),
        { $set: { updatedAt: new Date() } },
        { session },
      )
        .select('_id')
        .lean()
        .exec();

      if (!lead) {
        throw leadNotFound();
      }

      const note = new LeadNoteModel({
        leadId,
        authorId: new Types.ObjectId(auth.userId),
        body: input.body,
      });
      await note.save({ session });
      return toLeadNoteResponse(note);
    });
  }
}

export const defaultLeadNotesService = new LeadNotesService();
