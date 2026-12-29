import { z } from 'zod';

const employeeId = z.string().regex(/^[\da-f]{24}$/i).toLowerCase();
const month = z.string().regex(/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/);
const date = z.iso.date().refine(day => month.safeParse(day.slice(0, 7)).success);
export const attendanceActionSchema = z.strictObject({
  action: z.enum(['check-in', 'start-break', 'end-break', 'check-out']),
  date,
  version: z.number().int().nonnegative(),
});
export const attendanceMonthSchema = z.strictObject({ month: month.optional(), employeeId: employeeId.optional() });
export const attendanceTeamSchema = z.strictObject({ date, employeeId: employeeId.optional(), cursor: employeeId.optional() });
export const attendanceExportSchema = z.strictObject({ month, employeeId: employeeId.optional() });

export type AttendanceAction = z.infer<typeof attendanceActionSchema>;
export type AttendanceMonthQuery = z.infer<typeof attendanceMonthSchema>;
export type AttendanceTeamQuery = z.infer<typeof attendanceTeamSchema>;
export type AttendanceExportQuery = z.infer<typeof attendanceExportSchema>;
export type AttendanceState = 'Working' | 'On break' | 'Checked out' | 'Incomplete' | 'Absent' | 'Not checked in' | 'Off' | 'Upcoming' | 'Untracked';
export interface AttendanceDay {
  date: string;
  state: AttendanceState;
  late: boolean;
  checkIn: string | null;
  checkOut: string | null;
  breakSeconds: number | null;
  workSeconds: number | null;
  version: number;
}
export interface AttendanceEmployee { id: string; name: string }
export interface AttendanceMonth {
  asOf: string;
  today: AttendanceDay;
  employee: AttendanceEmployee;
  days: AttendanceDay[];
}
export interface AttendanceTeam {
  items: (AttendanceEmployee & { day: AttendanceDay })[];
  nextCursor: string | null;
  totals: { employees: number; present: number; late: number; absent: number; onBreak: number };
}
