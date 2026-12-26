import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { STAGE_COLORS } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

const leadStatusSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    color: { type: String, enum: STAGE_COLORS },
    position: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

leadStatusSchema.plugin(tenantPlugin);

leadStatusSchema.index({ companyId: 1, name: 1 }, { unique: true });

export type LeadStatus = InferSchemaType<typeof leadStatusSchema>;
export type LeadStatusDocument = HydratedDocument<LeadStatus>;
export const LeadStatusModel = model('LeadStatus', leadStatusSchema);