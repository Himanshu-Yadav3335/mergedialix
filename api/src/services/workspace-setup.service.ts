import type { WorkspaceSetup } from '@mergedialix/shared';
import { AppError } from '../errors/app-error';
import { CompanyModel } from '../models/company.model';
import { UserModel } from '../models/user.model';
import { LeadModel } from '../models/lead.model';
import { CallModel } from '../models/call.model';
import { TaskModel } from '../models/task.model';
import type { ScopeAuth } from './role-scope.service';

function missingCompany() {
  return new AppError(404, 'COMPANY_NOT_FOUND', 'Workspace not found.');
}

export async function setupStatus({ companyId, userId }: ScopeAuth): Promise<WorkspaceSetup> {
  const [company, teammate, lead, call, task] = await Promise.all([
    CompanyModel.findById(companyId).select('name').lean(),
    UserModel.exists({
      _id: { $ne: userId }, isActive: true,
      $or: [{ passwordHash: { $exists: true } }, { invitationExpiresAt: { $gt: new Date() } }],
    }),
    LeadModel.exists({}),
    CallModel.exists({ leadId: { $ne: null } }),
    TaskModel.exists({ status: { $in: ['pending', 'completed'] } }),
  ]);
  if (!company) throw missingCompany();
  return {
    companyName: company.name, hasTeammate: Boolean(teammate), hasLead: Boolean(lead),
    hasSyncedCall: Boolean(call), hasFollowUp: Boolean(task),
  };
}

export async function renameWorkspace(companyId: string, name: string) {
  const result = await CompanyModel.updateOne({ _id: companyId }, { $set: { name } }, { runValidators: true });
  if (!result.matchedCount) throw missingCompany();
}
