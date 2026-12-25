import { Schema, model } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin';

const schema = new Schema({
  companyId: { type: Schema.Types.ObjectId, required: true },
  pool: { type: String, required: true },
  lastOwnerId: { type: Schema.Types.ObjectId, ref: 'User' },
});

schema.plugin(tenantPlugin);
schema.index({ companyId: 1, pool: 1 }, { unique: true });

export const AssignmentCursorModel = model('AssignmentCursor', schema);
