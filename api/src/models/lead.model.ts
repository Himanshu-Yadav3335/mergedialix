import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { E164_PHONE_REGEX } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin.js';

const leadSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    ownerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    statusId: {
      type: Schema.Types.ObjectId,
      ref: 'LeadStatus',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: [E164_PHONE_REGEX, 'phone must be in E.164 format'],
    },
    altPhone: {
      type: String,
      required: false,
      trim: true,
      match: [E164_PHONE_REGEX, 'altPhone must be in E.164 format'],
    },
    email: {
      type: String,
      required: false,
      trim: true,
      lowercase: true,
    },
    source: {
      type: String,
      required: false,
      trim: true,
    },
    tags: {
      type: [String],
      default: [],
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

leadSchema.plugin(tenantPlugin);

leadSchema.index({ companyId: 1, phone: 1 }, { unique: true });
leadSchema.index({ companyId: 1, ownerId: 1, updatedAt: -1 });

export type Lead = InferSchemaType<typeof leadSchema>;
export type LeadDocument = HydratedDocument<Lead>;
export const LeadModel = model('Lead', leadSchema);