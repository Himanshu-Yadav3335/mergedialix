import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../errors/app-error';
import { CompanyModel } from '../models/company.model';
import { writeAuditLog } from './audit-log.service';
import type { ScopeAuth } from './role-scope.service';
import type { LeadStatusListResponse, LeadStatusResponse, SavePipelineInput } from '@mergedialix/shared';
import { LeadStatusModel, type LeadStatusDocument } from '../models/lead-status.model';

export function toLeadStatusResponse(status: LeadStatusDocument): LeadStatusResponse {
  const createdAt = status.get('createdAt') as Date;
  const updatedAt = status.get('updatedAt') as Date;
  return {
    id: status._id.toString(),
    companyId: status.companyId.toString(),
    name: status.name,
    position: status.position,
    ...(status.color && { color: status.color }),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export class LeadStatusesService {
  async save(auth: ScopeAuth, { stages }: SavePipelineInput): Promise<LeadStatusListResponse> {
    return mongoose.connection.transaction(async session => {
      // Serialize concurrent edits even when two admins are only appending new stages.
      const company = await CompanyModel.updateOne({ _id: auth.companyId }, { $inc: { __v: 1 } }, { session });
      if (!company.matchedCount) throw new NotFoundError();
      const existing = await LeadStatusModel.find().session(session).exec();
      const byId = new Map(existing.map(row => [String(row._id), row]));
      const stale = () => new ConflictError('PIPELINE_CHANGED', 'The pipeline changed. Reload before editing again.');
      for (const item of stages) {
        if (!item.id) continue;
        const row = byId.get(item.id);
        if (!row) throw new NotFoundError('STAGE_NOT_FOUND', 'Stage unavailable.');
        if (row.updatedAt.toISOString() !== item.updatedAt) throw stale();
      }
      if (existing.length !== stages.filter(item => item.id).length) throw stale();

      // Free old names inside the transaction so two stages can swap names safely.
      for (const item of stages) {
        const row = item.id && byId.get(item.id);
        if (row && row.name !== item.name) {
          row.name = randomUUID();
          await row.save({ session });
        }
      }
      const items: LeadStatusResponse[] = [];
      for (const [position, item] of stages.entries()) {
        const row = item.id ? byId.get(item.id)! : new LeadStatusModel();
        row.set({ name: item.name, position, color: item.color });
        await row.save({ session });
        items.push(toLeadStatusResponse(row));
      }
      await writeAuditLog({
        actorId: auth.userId, action: 'pipeline.update', entity: 'Company', entityId: auth.companyId,
      }, session);
      return { items };
    });
  }

  async list(): Promise<LeadStatusListResponse> {
    const rows = await LeadStatusModel.find({})
      .sort({ position: 1, _id: 1 })
      .exec();
    return {
      items: rows.map(toLeadStatusResponse),
    };
  }
}

export const defaultLeadStatusesService = new LeadStatusesService();
