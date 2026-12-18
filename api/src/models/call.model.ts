import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { CALL_DIRECTIONS, E164_PHONE_REGEX } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

const callSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    repId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    leadId: {
      type: Schema.Types.ObjectId,
      ref: 'Lead',
      required: false,
    },
    phone: {
      type: String,
      required: true,
      trim: true,
      match: [E164_PHONE_REGEX, 'phone must be in E.164 format'],
    },
    direction: {
      type: String,
      enum: CALL_DIRECTIONS,
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    durationSeconds: {
      type: Number,
      required: true,
      min: 0,
    },
    simSlot: {
      type: Number,
      required: false,
      min: 0,
      max: 2,
    },
    disposition: {
      type: String,
      required: false,
      trim: true,
    },
    note: {
      type: String,
      required: false,
      trim: true,
    },
    recording: {
      key: { type: String, required: false },
      sizeBytes: { type: Number, required: false, min: 0 },
    },
    deviceCallId: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

callSchema.plugin(tenantPlugin);

callSchema.index({ repId: 1, deviceCallId: 1 }, { unique: true });
callSchema.index({ companyId: 1, repId: 1, startedAt: -1 });
callSchema.index({ companyId: 1, direction: 1, startedAt: -1 });
callSchema.index({ leadId: 1, startedAt: -1 });

export type Call = InferSchemaType<typeof callSchema>;
export type CallDocument = HydratedDocument<Call>;
export const CallModel = model('Call', callSchema);
