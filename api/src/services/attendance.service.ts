import { Types } from 'mongoose';
import type {
  AttendanceAction, AttendanceDay, AttendanceExportQuery, AttendanceMonth,
  AttendanceMonthQuery, AttendanceTeam, AttendanceTeamQuery,
} from '@mergedialix/shared';
import { AppError, NotFoundError } from '../errors/app-error';
import { AttendanceModel, type AttendanceRecord } from '../models/attendance.model';
import { UserModel } from '../models/user.model';
import type { ScopeAuth } from './role-scope.service';
import { csvName } from './reports.service';

const dayMs = 86400000;
const istDate = (now: Date) => new Date(now.getTime() + 330 * 60000).toISOString().slice(0, 10);

function monthDates(month: string) {
  const dates: string[] = [];
  let cursor = Date.parse(month + '-01T00:00:00Z');
  while (new Date(cursor).toISOString().startsWith(month + '-')) {
    dates.push(new Date(cursor).toISOString().slice(0, 10));
    cursor += dayMs;
  }
  return dates;
}

interface Employee {
  _id: Types.ObjectId;
  name: string;
  createdAt: Date;
  isActive: boolean;
  invitationHash?: string;
}

async function roster(auth: ScopeAuth, employeeId?: string) {
  const self = new Types.ObjectId(auth.userId);
  const scope = auth.role === 'admin' ? {} : auth.role === 'manager'
    ? { $or: [{ _id: self }, { managerId: self }] } : { _id: self };
  const people = await UserModel.find({ $and: [scope, employeeId ? { _id: employeeId } : {}] })
    .select('_id name createdAt isActive +invitationHash').sort({ _id: 1 }).lean().exec();
  if (employeeId && !people.length) throw new NotFoundError();
  return people;
}

// Never infer absences before the workspace starts using attendance.
async function firstTrackedDay() {
  return (await AttendanceModel.findOne().sort({ date: 1 }).select('date').lean())?.date;
}

export function attendanceDay(date: string, employee: Employee, now: Date, first?: string,
  record?: AttendanceRecord): AttendanceDay {
  const today = istDate(now);
  const start = Date.parse(date + 'T09:00:00+05:30');
  const weekday = new Date(date).getUTCDay();
  const workingDay = weekday !== 0 && weekday !== 6;
  const eligible = employee.createdAt.getTime() <= start;
  const empty = { date, checkIn: null, checkOut: null, breakSeconds: null, workSeconds: null, version: 0, late: false };
  if (!record) {
    if (!workingDay) return { ...empty, state: 'Off' };
    if (date > today) return { ...empty, state: 'Upcoming' };
    if (!employee.isActive || employee.invitationHash || (date < today && (!eligible || !first || date < first))) {
      return { ...empty, state: 'Untracked' };
    }
    const ended = now.getTime() >= start + 9 * 3600000;
    return { ...empty, state: eligible && ended && first && date >= first ? 'Absent' : 'Not checked in' };
  }
  const { checkIn, checkOut, breakStart, breakMs, version } = record;
  const base = { ...empty, version, checkIn: checkIn.toISOString(),
    late: workingDay && eligible && checkIn.getTime() >= start + 60000 };
  if (!checkOut && date < today) return { ...base, state: 'Incomplete' };
  const end = (checkOut ?? now).getTime();
  const paused = breakMs + (breakStart ? Math.max(0, end - breakStart.getTime()) : 0);
  return {
    ...base, state: checkOut ? 'Checked out' : breakStart ? 'On break' : 'Working',
    checkOut: checkOut?.toISOString() ?? null,
    breakSeconds: Math.floor(paused / 1000),
    workSeconds: Math.floor(Math.max(0, end - checkIn.getTime() - paused) / 1000),
  };
}

const conflict = () => new AppError(409, 'ATTENDANCE_CHANGED', 'Attendance changed. Refresh before trying again.');

export async function changeAttendance(auth: ScopeAuth, input: AttendanceAction, now = new Date()) {
  const { action, version, date } = input;
  if (date !== istDate(now)) throw conflict();
  const key = { date, employeeId: new Types.ObjectId(auth.userId) };
  if (action === 'check-in') {
    if (version !== 0) throw conflict();
    try {
      await AttendanceModel.create({ ...key, checkIn: now });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 11000) throw conflict();
      throw error;
    }
    return;
  }
  const row = await AttendanceModel.findOne({ ...key, version, checkOut: null }).lean();
  if (!row || row.checkIn > now || (row.breakStart && row.breakStart > now)) throw conflict();
  if (action === 'start-break' && row.breakStart) throw conflict();
  if (action === 'end-break' && !row.breakStart) throw conflict();
  // Closing a shift also ends any running break. Match the version again to handle concurrent tabs.
  const patch = action === 'start-break' ? { breakStart: now } : {
    breakStart: null,
    breakMs: row.breakMs + (row.breakStart ? now.getTime() - row.breakStart.getTime() : 0),
    ...(action === 'check-out' ? { checkOut: now } : {}),
  };
  const result = await AttendanceModel.updateOne({ ...key, version, checkOut: null },
    { $set: patch, $inc: { version: 1 } });
  if (!result.modifiedCount) throw conflict();
}

async function records(people: Employee[], dates: string[]) {
  const rows = await AttendanceModel.find({
    employeeId: { $in: people.map(p => p._id) }, date: { $in: dates },
  }).lean();
  return new Map(rows.map(row => [String(row.employeeId) + ':' + row.date, row]));
}

export async function attendanceMonth(auth: ScopeAuth, query: AttendanceMonthQuery, now = new Date()): Promise<AttendanceMonth> {
  const today = istDate(now);
  const dates = monthDates(query.month ?? today.slice(0, 7));
  const [employee] = await roster(auth, query.employeeId ?? auth.userId);
  if (!employee) throw new NotFoundError();
  const [self] = String(employee._id) === auth.userId ? [employee] : await roster(auth, auth.userId);
  if (!self) throw new NotFoundError();
  const [first, entries, current] = await Promise.all([
    firstTrackedDay(), records([employee], dates),
    AttendanceModel.findOne({ employeeId: auth.userId, date: today }).lean(),
  ]);
  return {
    asOf: now.toISOString(), today: attendanceDay(today, self, now, first, current ?? undefined),
    employee: { id: String(employee._id), name: employee.name },
    days: dates.map(date => attendanceDay(date, employee, now, first, entries.get(String(employee._id) + ':' + date))),
  };
}

async function reportRows(auth: ScopeAuth, employeeId: string | undefined, dates: string[], now: Date) {
  const [people, first] = await Promise.all([roster(auth, employeeId), firstTrackedDay()]);
  const entries = await records(people, dates);
  return people.flatMap(person => {
    const id = String(person._id);
    return dates.flatMap(date => {
      const record = entries.get(id + ':' + date);
      if (!record && (!person.isActive || person.invitationHash)) return [];
      return [{ id, name: person.name, day: attendanceDay(date, person, now, first, record) }];
    });
  });
}

export async function teamAttendance(auth: ScopeAuth, query: AttendanceTeamQuery, now = new Date()): Promise<AttendanceTeam> {
  const rows = await reportRows(auth, query.employeeId, [query.date], now);
  const page = query.cursor ? rows.filter(row => row.id > query.cursor!) : rows;
  const items = page.slice(0, 20);
  return {
    items, nextCursor: page.length > 20 ? items[19]!.id : null,
    totals: {
      employees: rows.length, present: rows.filter(row => row.day.checkIn).length,
      absent: rows.filter(row => row.day.state === 'Absent').length,
      late: rows.filter(row => row.day.late).length,
      onBreak: rows.filter(row => row.day.state === 'On break').length,
    },
  };
}

export async function attendanceCsv(auth: ScopeAuth, query: AttendanceExportQuery, now = new Date()) {
  const dates = monthDates(query.month).filter(date => date <= istDate(now));
  const rows = await reportRows(auth, query.employeeId, dates, now);
  const time = (iso: string | null) => iso ? new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(11, 19) : '';
  return '\uFEFF' + [
    'Employee,Date IST,Status,Late,Check-in IST,Check-out IST,Break seconds,Work seconds',
    ...rows.map(({ name, day }) => [csvName(name), day.date, day.state, day.late ? 'Yes' : 'No',
      time(day.checkIn), time(day.checkOut), day.breakSeconds ?? '', day.workSeconds ?? ''].join(',')),
  ].join('\r\n') + '\r\n';
}
