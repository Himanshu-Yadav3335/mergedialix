import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { runWithTenant } from '../db/tenant-context';
import { CompanyModel } from '../models/company.model';
import { UserModel } from '../models/user.model';
import { CallModel } from '../models/call.model';
import { LeadModel } from '../models/lead.model';
import { LeadNoteModel } from '../models/lead-note.model';
import { LeadStatusModel } from '../models/lead-status.model';
import { TaskModel } from '../models/task.model';

export const managerEmail = 'manager@example.test';
const reps = ['Asha Verma', 'Kabir Shah', 'Meera Das', 'Rohan Sen'];
const names = ['Aria', 'Jai', 'Neha', 'Kiran', 'Riya', 'Nikhil', 'Tara', 'Dev'];
const sources = ['Referral', 'Website', 'Trade fair', 'Partner'];
const statuses = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won'];
const hour = 3_600_000;
const day = 24 * hour;
const ist = 5.5 * hour;

// US 555-0100 through 555-0199 are fictional. No SMS, email or dialler actions are triggered.
export async function seedManagerDemo(password: string, now = new Date()) {
  if (password.length < 16 || Buffer.byteLength(password) > 72) throw new Error('Invalid demo password length');
  const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);
  const time = now.getTime();
  const midnight = Math.floor((time + ist) / day) * day - ist;
  return mongoose.connection.transaction(async (session) => {
    if (await CompanyModel.exists({}).session(session)) throw new Error('Demo requires an empty database');
    const company = await new CompanyModel({ name: 'Northstar Sales Demo', plan: 'growth' }).save({ session });
    const companyId = String(company._id);
    return runWithTenant(companyId, async () => {
      const manager = await new UserModel({
        name: 'Anika Rao', role: 'manager', email: managerEmail, phone: '+16505550100', passwordHash,
      }).save({ session });
      const team = [];
      for (const [index, name] of reps.entries()) {
        team.push(await new UserModel({
          role: 'rep', name, phone: '+1650555010' + (index + 1), managerId: manager._id,
        }).save({ session }));
      }
      const stages = [];
      for (const [position, name] of statuses.entries()) {
        stages.push(await new LeadStatusModel({ position, name }).save({ session }));
      }
      const leads = [];
      for (let i = 0; i < 32; i++) {
        const rep = team[i % team.length]!;
        const stage = stages[i % 10 < 5 ? i % 5 : i % 3]!;
        const name = names[i % 8] + ' ' + ['Bose', 'Kapoor', 'Patel', 'Kumar'][Math.floor(i / 8)];
        const lead = await new LeadModel({
          name, phone: '+165055501' + (10 + i), ownerId: rep._id, createdBy: manager._id,
          statusId: stage._id, source: sources[(i + Math.floor(i / 4)) % 4], tags: ['demo'],
        }).save({ session });
        leads.push(lead);
        if (i % 3 === 0 || i === 31) {
          await new LeadNoteModel({
            leadId: lead._id, authorId: rep._id, body: 'Requested a product walkthrough and a pricing comparison.',
          }).save({ session });
        }
        if (i < 12) {
          const due = i < 3 ? time - (i + 1) * hour :
            i < 8 ? time + Math.floor((midnight + day - time) * (i - 2) / 6) :
            midnight + (i - 7) * day + 11 * hour;
          await new TaskModel({
            leadId: lead._id, assignedTo: rep._id, status: 'pending', dueAt: new Date(due),
            title: ['Confirm walkthrough', 'Review proposal', 'Discuss pricing'][i % 3] + ' · ' + name,
          }).save({ session });
        }
      }
      for (let age = 0; age < 7; age++) {
        const count = [24, 17, 32, 21, 27, 14, 19][age]!;
        const start = midnight - age * day;
        const end = age === 0 ? time : start + 18 * hour;
        const from = Math.min(start + 9 * hour, start + (end - start) / 2);
        for (let i = 0; i < count; i++) {
          const lead = leads[(i + 5 * age) % leads.length]!;
          const direction = i % 11 === 0 ? 'missed' : i % 7 === 0 ? 'incoming' : 'outgoing';
          await new CallModel({
            leadId: lead._id, repId: lead.ownerId, phone: lead.phone, deviceCallId: 'demo-' + age + '-' + i,
            direction, startedAt: new Date(from + (end - from) * i / count),
            durationSeconds: direction === 'missed' || i % 5 === 0 ? 0 : 50 + (i * 31) % 275,
          }).save({ session });
        }
      }
      return companyId;
    });
  });
}
