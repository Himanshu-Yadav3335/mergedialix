import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { E164_PHONE_REGEX, USER_ROLES } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin.js';

const userSchema = new Schema(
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
    phone: {
      type: String,
      required: true,
      trim: true,
      match: [E164_PHONE_REGEX, 'phone must be in E.164 format'],
    },
    email: {
      type: String,
      required: false,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      required: false,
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
      required: false,
    },
    excludedNumbers: {
      type: [String],
      default: [],
      validate: {
        validator: (numbers: string[]) =>
          numbers.every((num) => E164_PHONE_REGEX.test(num)),
        message: 'All excludedNumbers entries must be in valid E.164 format',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

userSchema.plugin(tenantPlugin);

userSchema.index({ companyId: 1, phone: 1 }, { unique: true });
userSchema.index(
  { companyId: 1, email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: 'string' } },
  },
);
userSchema.index({ companyId: 1, managerId: 1 });

export type User = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<User>;
export const UserModel = model('User', userSchema);