import { Types } from 'mongoose';
import {
  normalizePhoneE164,
  syncCallItemSchema,
  type CallResponse,
  type ListCallsQuery,
  type SyncCallResult,
  type SyncCallsInput,
  type UpdateCallInput,
} from '@mergedialix/shared';
import { NotFoundError, ValidationError } from '../errors/app-error';
import { CallModel, type CallDocument } from '../models/call.model';
import { LeadModel } from '../models/lead.model';
import { UserModel } from '../models/user.model';
import { buildOwnerScopeFilter, type ScopeAuth } from './role-scope.service';

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

function callNotFound(): NotFoundError {
  return new NotFoundError('CALL_NOT_FOUND', 'Call not found');
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000;
}

function encodeCursor(startedAt: Date, id: Types.ObjectId): string {
  return Buffer.from(`${startedAt.toISOString()}|${id.toString()}`).toString('base64url');
}

function decodeCursor(cursor: string): { startedAt: Date; id: Types.ObjectId } {
  const [iso = '', id = ''] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const startedAt = new Date(iso);
  if (Number.isNaN(startedAt.getTime()) || !OBJECT_ID_REGEX.test(id)) {
    throw new ValidationError('Invalid cursor');
  }
  return { startedAt, id: new Types.ObjectId(id) };
}

export function toCallResponse(call: CallDocument): CallResponse {
  return {
    id: call._id.toString(),
    companyId: call.companyId.toString(),
    repId: call.repId.toString(),
    ...(call.leadId ? { leadId: call.leadId.toString() } : {}),
    phone: call.phone,
    direction: call.direction,
    startedAt: call.startedAt.toISOString(),
    durationSeconds: call.durationSeconds,
    ...(typeof call.simSlot === 'number' ? { simSlot: call.simSlot } : {}),
    ...(call.disposition ? { disposition: call.disposition } : {}),
    ...(call.note ? { note: call.note } : {}),
    deviceCallId: call.deviceCallId,
  };
}

export class CallsService {
  /** Saves the caller's device log. Retries never duplicate or overwrite a stored call. */
  async sync(auth: ScopeAuth, input: SyncCallsInput): Promise<{ results: SyncCallResult[] }> {
    const repId = new Types.ObjectId(auth.userId);
    const excluded = new Set(await this.getExcludedNumbers(auth));

    const items = input.calls.map((raw, index) => {
      const parsed = syncCallItemSchema.safeParse(raw);
      const data = parsed.success ? parsed.data : null;
      const phone = data ? normalizePhoneE164(data.phone) : null;
      return { index, data, phone };
    });

    const phones = items.flatMap((item) =>
      item.phone && !excluded.has(item.phone) ? [item.phone] : [],
    );
    const leads = await LeadModel.find({
      $or: [{ phone: { $in: phones } }, { altPhone: { $in: phones } }],
    })
      .sort({ _id: 1 })
      .select('phone altPhone')
      .lean()
      .exec();

    // A primary phone match wins over an altPhone match.
    const leadByPhone = new Map<string, Types.ObjectId>();
    for (const lead of leads) {
      leadByPhone.set(lead.phone, lead._id);
    }
    for (const lead of leads) {
      if (lead.altPhone && !leadByPhone.has(lead.altPhone)) {
        leadByPhone.set(lead.altPhone, lead._id);
      }
    }

    const results: SyncCallResult[] = [];
    for (const { index, data, phone } of items) {
      if (!data || !phone) {
        results.push({ index, deviceCallId: data?.deviceCallId ?? null, status: 'invalid' });
        continue;
      }
      const { deviceCallId } = data;
      if (excluded.has(phone)) {
        results.push({ index, deviceCallId, status: 'excluded' });
        continue;
      }

      const leadId = leadByPhone.get(phone);
      try {
        const write = await CallModel.updateOne(
          { repId, deviceCallId },
          {
            $setOnInsert: {
              phone,
              direction: data.direction,
              startedAt: new Date(data.startedAt),
              durationSeconds: data.durationSeconds,
              ...(data.simSlot !== undefined ? { simSlot: data.simSlot } : {}),
              ...(leadId ? { leadId } : {}),
            },
          },
          { upsert: true },
        ).exec();
        results.push({
          index,
          deviceCallId,
          status: write.upsertedCount === 1 ? 'created' : 'duplicate',
        });
      } catch (error) {
        if (!isDuplicateKey(error)) {
          throw error;
        }
        results.push({ index, deviceCallId, status: 'duplicate' });
      }
    }
    return { results };
  }

  async list(auth: ScopeAuth, query: ListCallsQuery) {
    const conditions: Array<Record<string, unknown>> = [
      await buildOwnerScopeFilter(auth, 'repId'),
    ];
    if (query.repId) conditions.push({ repId: new Types.ObjectId(query.repId) });
    if (query.leadId) conditions.push({ leadId: new Types.ObjectId(query.leadId) });
    if (query.direction) conditions.push({ direction: query.direction });
    if (query.cursor) {
      const { startedAt, id } = decodeCursor(query.cursor);
      conditions.push({
        $or: [{ startedAt: { $lt: startedAt } }, { startedAt, _id: { $lt: id } }],
      });
    }

    const rows = await CallModel.find({ $and: conditions })
      .sort({ startedAt: -1, _id: -1 })
      .limit(query.limit + 1)
      .exec();
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toCallResponse),
      nextCursor:
        rows.length > query.limit && last ? encodeCursor(last.startedAt, last._id) : null,
    };
  }

  async update(auth: ScopeAuth, id: string, input: UpdateCallInput): Promise<CallResponse> {
    if (!OBJECT_ID_REGEX.test(id)) {
      throw callNotFound();
    }
    const scope = await buildOwnerScopeFilter(auth, 'repId');
    const call = await CallModel.findOne({ $and: [{ _id: new Types.ObjectId(id) }, scope] }).exec();
    if (!call) {
      throw callNotFound();
    }
    if (input.disposition !== undefined) {
      call.set('disposition', input.disposition ?? undefined);
    }
    if (input.note !== undefined) {
      call.set('note', input.note ?? undefined);
    }
    await call.save();
    return toCallResponse(call);
  }

  async getExcludedNumbers(auth: ScopeAuth): Promise<string[]> {
    const user = await UserModel.findOne({ _id: new Types.ObjectId(auth.userId) })
      .select('excludedNumbers')
      .lean()
      .exec();
    return user?.excludedNumbers ?? [];
  }

  /** Uses save() so the model normalises, dedupes and enforces the cap. */
  async setExcludedNumbers(auth: ScopeAuth, numbers: string[]): Promise<string[]> {
    const user = await UserModel.findOne({ _id: new Types.ObjectId(auth.userId) }).exec();
    if (!user) {
      throw new NotFoundError('USER_NOT_FOUND', 'User not found');
    }
    user.set('excludedNumbers', numbers);
    await user.save();
    return [...user.excludedNumbers];
  }
}

export const defaultCallsService = new CallsService();
