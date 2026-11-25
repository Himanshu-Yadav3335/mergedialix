import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { COMPANY_PLANS } from '@mergedialix/shared';

const companySchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    plan: {
      type: String,
      enum: COMPANY_PLANS,
      default: 'trial',
      required: true,
    },
    settings: {
      recordingEnabled: {
        type: Boolean,
        default: false,
        required: true,
      },
      retentionDays: {
        type: Number,
        default: 90,
        min: 1,
        required: true,
      },
    },
  },
  {
    timestamps: true,
  },
);

export type Company = InferSchemaType<typeof companySchema>;
export type CompanyDocument = HydratedDocument<Company>;
export const CompanyModel = model('Company', companySchema);