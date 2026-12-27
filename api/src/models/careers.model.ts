import { Schema, model } from 'mongoose';
import { APPLICATION_STAGES, JOB_TYPES } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

const companyId = { type: Schema.Types.ObjectId, ref: 'Company', required: true } as const;
const opening = new Schema({
  companyId,
  title: { type: String, required: true },
  location: { type: String, required: true },
  kind: { type: String, enum: JOB_TYPES, required: true },
  description: { type: String, required: true },
  open: { type: Boolean, default: true, required: true },
}, { timestamps: true });
opening.plugin(tenantPlugin);
opening.index({ companyId: 1, open: 1, _id: -1 });

const application = new Schema({
  companyId,
  jobId: { type: Schema.Types.ObjectId, required: true, ref: 'Opening' },
  title: { type: String, required: true },
  name: { type: String, required: true },
  email: { type: String, required: true },
  note: { type: String, default: '' },
  consent: { type: Boolean, required: true },
  resumeKey: { type: String, required: true, select: false },
  stage: { type: String, enum: APPLICATION_STAGES, default: 'New', required: true },
}, { timestamps: true });
application.plugin(tenantPlugin);
application.index({ companyId: 1, _id: -1 });
application.index({ companyId: 1, jobId: 1, email: 1 }, { unique: true });
export const OpeningModel = model('Opening', opening);
export const ApplicationModel = model('Application', application);
