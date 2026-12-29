import { Router } from 'express';
import { z } from 'zod';
import { attendanceActionSchema, attendanceExportSchema, attendanceMonthSchema, attendanceTeamSchema } from '@mergedialix/shared';
import { validateBody, validateQuery } from '../middleware/validate.middleware';
import { requireRole } from '../middleware/require-role.middleware';
import { asyncHandler } from '../utils/async-handler';
import { attendanceCsv, attendanceMonth, changeAttendance, teamAttendance } from '../services/attendance.service';

export function createAttendanceRouter() {
  const router = Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  router.get('/', validateQuery(attendanceMonthSchema), asyncHandler(async (req, res) => {
    res.json(await attendanceMonth(req.auth!, res.locals.query));
  }));
  router.post('/', validateQuery(z.strictObject({})), validateBody(attendanceActionSchema),
    asyncHandler(async (req, res) => {
      await changeAttendance(req.auth!, req.body);
      res.sendStatus(204);
    }));
  router.get('/team', requireRole('manager', 'admin'), validateQuery(attendanceTeamSchema),
    asyncHandler(async (req, res) => {
      res.json(await teamAttendance(req.auth!, res.locals.query));
    }));
  router.get('/export', requireRole('manager', 'admin'), validateQuery(attendanceExportSchema),
    asyncHandler(async (req, res) => {
      const csv = await attendanceCsv(req.auth!, res.locals.query);
      res.attachment('attendance-' + res.locals.query.month + '.csv').type('text/csv').send(csv);
    }));
  return router;
}
