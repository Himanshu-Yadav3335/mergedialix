import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';
import { TASK_STATUSES } from '@mergedialix/shared';
import { tenantPlugin } from '../plugins/tenant.plugin';

const taskSchema = new Schema(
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
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    note: {
      type: String,
      required: false,
      trim: true,
    },
    dueAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: TASK_STATUSES,
      default: 'pending',
      required: true,
    },
    completedAt: {
      type: Date,
      required: false,
    },
  },
  {
    timestamps: true,
  },
);

taskSchema.plugin(tenantPlugin);
taskSchema.index({ companyId: 1, leadId: 1, createdAt: -1, _id: -1 });

taskSchema.index({ companyId: 1, assignedTo: 1, status: 1, dueAt: 1 });
taskSchema.index({ companyId: 1, status: 1, dueAt: 1, _id: 1 });

export type Task = InferSchemaType<typeof taskSchema>;
export type TaskDocument = HydratedDocument<Task>;
export const TaskModel = model('Task', taskSchema);
