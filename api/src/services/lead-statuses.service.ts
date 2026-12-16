import type { LeadStatusListResponse, LeadStatusResponse } from '@mergedialix/shared';
import { LeadStatusModel, type LeadStatusDocument } from '../models/lead-status.model';

export function toLeadStatusResponse(status: LeadStatusDocument): LeadStatusResponse {
  const createdAt = status.get('createdAt') as Date;
  const updatedAt = status.get('updatedAt') as Date;
  return {
    id: status._id.toString(),
    companyId: status.companyId.toString(),
    name: status.name,
    position: status.position,
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export class LeadStatusesService {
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
