import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin.js';

const leadNoteSchema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
    },
    leadId: {
      type: Schema.Types.ObjectId,
      ref: 'Lead',
      required: true,
    },
    authorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  },
);

leadNoteSchema.plugin(tenantPlugin);

leadNoteSchema.index({ companyId: 1, leadId: 1, createdAt: 1 });

export type LeadNote = InferSchemaType<typeof leadNoteSchema>;
export type LeadNoteDocument = HydratedDocument<LeadNote>;
export const LeadNoteModel = model('LeadNote', leadNoteSchema);