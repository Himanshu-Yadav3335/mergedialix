import { Schema, model } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin';

// The reserved company ID scopes this request before a workspace exists.
const schema = new Schema({
  companyId: { type: Schema.Types.ObjectId, required: true, unique: true },
  companyName: { type: String, required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, required: true },
  tokenHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
});

schema.plugin(tenantPlugin);
export const RegistrationModel = model('Registration', schema);
