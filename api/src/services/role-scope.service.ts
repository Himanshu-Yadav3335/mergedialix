import { Types } from 'mongoose';
import type { UserRole } from '@mergedialix/shared';
import { UserModel } from '../models/user.model';

export interface ScopeAuth {
  userId: string;
  companyId: string;
  role: UserRole;
}

/** Field that holds the owning user on the model being queried. */
export type OwnerField = 'ownerId' | 'repId' | 'assignedTo';

/**
 * A manager's team = the manager plus direct reports (users whose managerId is the manager).
 * Inactive reports are included so their historical records stay visible.
 * Tenant-scoped by the tenant plugin: requires an active tenant context.
 */
export async function getTeamUserIds(auth: ScopeAuth): Promise<Types.ObjectId[]> {
  const self = new Types.ObjectId(auth.userId);
  const reports = await UserModel.find({ managerId: self }).select('_id').lean().exec();
  return [self, ...reports.map((report) => report._id)];
}

/**
 * Mongo filter fragment limiting records to what the caller may see.
 * rep: own records. manager: own + direct reports. admin: everything in the company
 * (the tenant plugin still adds companyId). Unknown role: matches nothing.
 */
export async function buildOwnerScopeFilter(
  auth: ScopeAuth,
  field: OwnerField,
): Promise<Record<string, unknown>> {
  switch (auth.role) {
    case 'admin':
      return {};
    case 'manager': {
      const teamIds = await getTeamUserIds(auth);
      return { [field]: { $in: teamIds } };
    }
    case 'rep':
      return { [field]: new Types.ObjectId(auth.userId) };
    default:
      // Fail closed for any unexpected role value.
      return { [field]: { $in: [] } };
  }
}

/**
 * Single-record check. Callers should turn `false` into a 404 (no existence leak).
 */
export async function canAccessOwner(
  auth: ScopeAuth,
  ownerId: string | Types.ObjectId,
): Promise<boolean> {
  const ownerIdString = String(ownerId);
  if (!Types.ObjectId.isValid(ownerIdString)) {
    return false;
  }

  switch (auth.role) {
    case 'admin':
      return true;
    case 'rep':
      return ownerIdString === auth.userId;
    case 'manager': {
      if (ownerIdString === auth.userId) {
        return true;
      }
      const report = await UserModel.findOne({
        _id: new Types.ObjectId(ownerIdString),
        managerId: new Types.ObjectId(auth.userId),
      })
        .select('_id')
        .lean()
        .exec();
      return report !== null;
    }
    default:
      return false;
  }
}