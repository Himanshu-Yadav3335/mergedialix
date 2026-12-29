import { Schema, model, type InferSchemaType } from 'mongoose';
import { tenantPlugin } from '../plugins/tenant.plugin';

const attendance = new Schema({
  companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
  employeeId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  date: { type: String, required: true },
  checkIn: { type: Date, required: true },
  checkOut: Date,
  breakStart: Date,
  breakMs: { type: Number, default: 0, required: true, min: 0 },
  version: { type: Number, default: 1, required: true },
}, { timestamps: true });

attendance.plugin(tenantPlugin);
attendance.index({ companyId: 1, date: 1, employeeId: 1 }, { unique: true });
attendance.index({ companyId: 1, employeeId: 1, date: 1 });
export type AttendanceRecord = InferSchemaType<typeof attendance>;
export const AttendanceModel = model('Attendance', attendance);
