import { Schema, model, type Document, type Types } from 'mongoose';
import {
  MAX_EXCLUDED_NUMBERS,
  USER_ROLES,
  normalizePhoneE164,
  type AuthUserSummary,
  type UserRole,
} from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

export interface UserDocument extends Document {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  phone: string;
  email?: string;
  passwordHash?: string;
  sessionVersion: number;
  resetHash?: string;
  resetExpiresAt?: Date;
  invitationHash?: string;
  invitationExpiresAt?: Date;
  role: UserRole;
  managerId?: Types.ObjectId;
  /** E.164 numbers whose calls are never synced (CALL-6). Normalised and deduped on validate. */
  excludedNumbers: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  toAuthSummary(): AuthUserSummary;
}

const userSchema = new Schema<UserDocument>(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
    },
    invitationHash: { type: String, select: false },
    invitationExpiresAt: Date,
    sessionVersion: { type: Number, default: 0 },
    resetHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    passwordHash: {
      type: String,
      select: false,
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      default: 'rep',
    },
    managerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
    },
    excludedNumbers: {
      type: [String],
      default: [],
      validate: {
        validator: (value: string[]) => value.length <= MAX_EXCLUDED_NUMBERS,
        message: `excludedNumbers can hold at most ${MAX_EXCLUDED_NUMBERS} numbers`,
      },
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.pre('validate', function normalizeUserNumbers(this: UserDocument) {
  if (this.phone) {
    const normalized = normalizePhoneE164(this.phone);
    if (!normalized) {
      this.invalidate('phone', 'Phone number must be valid E.164 or parseable number');
      return;
    }
    this.phone = normalized;
  }

  // NOTE: this hook runs on save()/validate() only. updateOne/findOneAndUpdate skip it
  // unless runValidators is set, so any endpoint that changes excludedNumbers must use
  // save() (or runValidators: true) to get normalisation and the size limit.
  if (this.isNew || this.isModified('excludedNumbers')) {
    const unique = new Set<string>();
    for (const raw of this.excludedNumbers ?? []) {
      const normalized = normalizePhoneE164(raw);
      if (!normalized) {
        this.invalidate('excludedNumbers', 'excludedNumbers must contain valid phone numbers');
        return;
      }
      unique.add(normalized);
    }
    this.excludedNumbers = [...unique];
  }
});

userSchema.methods.toAuthSummary = function toAuthSummary(this: UserDocument): AuthUserSummary {
  return {
    id: this._id.toString(),
    companyId: this.companyId.toString(),
    name: this.name,
    phone: this.phone,
    ...(this.email ? { email: this.email } : {}),
    role: this.role,
  };
};

userSchema.plugin(tenantPlugin);

// PRD 8.4 indexes
userSchema.index({ companyId: 1, phone: 1 }, { unique: true });
userSchema.index({ email: 1 }, { unique: true, sparse: true });
userSchema.index({ companyId: 1, isActive: 1 });
userSchema.index({ companyId: 1, role: 1, isActive: 1, _id: 1 });
userSchema.index({ companyId: 1, managerId: 1, role: 1, isActive: 1, _id: 1 });

export const UserModel = model<UserDocument>('User', userSchema);