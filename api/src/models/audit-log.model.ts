import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin';

const auditLogSchema = new Schema(
  {
    fromOwnerId: { type: Schema.Types.ObjectId, ref: 'User' },
    toOwnerId: { type: Schema.Types.ObjectId, ref: 'User' },
    assignment: { type: String, enum: ['manual', 'round-robin'] },
    fromStatusId: { type: Schema.Types.ObjectId, ref: 'LeadStatus' },
    toStatusId: { type: Schema.Types.ObjectId, ref: 'LeadStatus' },
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    actorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    action: {
      type: String,
      required: true,
      trim: true,
    },
    entity: {
      type: String,
      required: true,
      trim: true,
    },
    entityId: {
      type: Schema.Types.ObjectId,
      required: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

auditLogSchema.plugin(tenantPlugin);

auditLogSchema.index({ companyId: 1, createdAt: -1 });
auditLogSchema.index({ companyId: 1, entityId: 1, createdAt: -1, _id: -1 });

export type AuditLog = InferSchemaType<typeof auditLogSchema>;
export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogModel = model('AuditLog', auditLogSchema);
