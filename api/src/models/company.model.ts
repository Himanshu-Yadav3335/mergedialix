import type { Subscription } from '@mergedialix/shared';
import { Schema, model, type Document, type Types } from 'mongoose';

export interface CompanySettings {
  recordingEnabled: boolean;
  retentionDays: number;
}

export interface CompanyDocument extends Document {
  _id: Types.ObjectId;
  name: string;
  plan: 'free' | 'starter' | 'growth' | 'enterprise';
  settings: CompanySettings;
  testSubscription?: Subscription;
  billingLock?: string;
  createdAt: Date;
  updatedAt: Date;
}

const companySchema = new Schema<CompanyDocument>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    plan: {
      type: String,
      enum: ['free', 'starter', 'growth', 'enterprise'],
      default: 'free',
    },
    testSubscription: { type: new Schema({
      id: String, plan: String, cycle: String, seats: Number, status: String, paid: Boolean,
      end: Number, checkout: String, scheduled: Boolean, stopping: Boolean,
    }, { _id: false }), select: false },
    billingLock: { type: String, select: false },
    settings: {
      recordingEnabled: {
        type: Boolean,
        default: false,
      },
      retentionDays: {
        type: Number,
        default: 90,
        min: 1,
      },
    },
  },
  {
    timestamps: true,
  },
);

export const CompanyModel = model<CompanyDocument>('Company', companySchema);
