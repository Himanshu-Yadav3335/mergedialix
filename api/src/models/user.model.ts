import { Schema, model, type Document, type Types } from 'mongoose';
import { USER_ROLES, normalizePhoneE164, type AuthUserSummary, type UserRole } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

export interface UserDocument extends Document {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  name: string;
  phone: string;
  email?: string;
  passwordHash?: string;
  role: UserRole;
  managerId?: Types.ObjectId;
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

userSchema.pre('validate', function normalizeUserPhone(this: UserDocument) {
  if (this.phone) {
    const normalized = normalizePhoneE164(this.phone);
    if (!normalized) {
      this.invalidate('phone', 'Phone number must be valid E.164 or parseable number');
      return;
    }
    this.phone = normalized;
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

export const UserModel = model<UserDocument>('User', userSchema);
