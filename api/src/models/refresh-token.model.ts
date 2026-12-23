import { Schema, model, type Document, type Types } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin';

export interface RefreshTokenDocument extends Document {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  userId: Types.ObjectId;
  tokenHash: string;
  sessionVersion: number;
  deviceId?: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedByTokenHash?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const refreshTokenSchema = new Schema<RefreshTokenDocument>(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    sessionVersion: { type: Number, default: 0 },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
    },
    deviceId: {
      type: String,
      trim: true,
      maxlength: 128,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

refreshTokenSchema.plugin(tenantPlugin);

// PRD 8.4: TTL index on expiresAt
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
refreshTokenSchema.index({ companyId: 1, userId: 1, revokedAt: 1 });

export const RefreshTokenModel = model<RefreshTokenDocument>('RefreshToken', refreshTokenSchema);
