import { randomUUID } from 'node:crypto';
import type { ApplicationInput, Candidate, OpeningInput } from '@mergedialix/shared';
import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../errors/app-error';
import { ApplicationModel, OpeningModel } from '../models/careers.model';
import { decodeResume, resumes } from './resume.service';
import { queue } from './contact.service';

const missing = () => new AppError(404, 'OPENING_NOT_FOUND', 'This opening is no longer available.');
const noCandidate = () => new AppError(404, 'APPLICATION_NOT_FOUND', 'Application not found.');
const size = 20;
function page<T extends { id: string }>(items: T[]) {
  return { items: items.slice(0, size), next: items.length > size ? items[size - 1]!.id : null };
}

export async function openings(publicOnly: boolean, cursor?: string) {
  const rows = await OpeningModel.find({
    ...(publicOnly ? { open: true } : {}), ...(cursor ? { _id: { $lt: cursor } } : {}),
  }).sort({ _id: -1 }).limit(size + 1).lean();
  return page(rows.map(({ _id, title, location, kind, description, open }) => ({
    id: String(_id), title, location, kind, description, open,
  })));
}

function ready() {
  resumes.ready();
  if (!env.invitationEmail.apiKey || !z.email().safeParse(env.invitationEmail.from).success) {
    throw new AppError(503, 'CAREERS_UNAVAILABLE', 'Recruitment email is not configured.');
  }
}
export async function publish(input: OpeningInput) {
  ready();
  const job = await OpeningModel.create(input);
  return { id: String(job._id) };
}
export async function setOpen(id: string, open: boolean) {
  if (open) ready();
  if (!await OpeningModel.findByIdAndUpdate(id, { $set: { open } })) throw missing();
}

export async function apply(id: string, input: ApplicationInput) {
  const { resume, ...fields } = input;
  const pdf = decodeResume(resume);
  const job = await OpeningModel.findOne({ _id: id, open: true }).lean();
  if (!job) throw missing();
  ready();
  const filter = { jobId: job._id, email: fields.email };
  const duplicate = () => new AppError(409, 'ALREADY_APPLIED', 'An application for this role already exists.');
  if (await ApplicationModel.exists(filter)) throw duplicate();
  const key = 'careers/' + job.companyId + '/' + randomUUID() + '.pdf';
  try {
    await resumes.save(key, pdf);
  } catch {
    throw new AppError(503, 'RESUME_UNAVAILABLE', 'Could not upload your résumé. Please try again.');
  }
  try {
    if (!await OpeningModel.exists({ _id: id, open: true })) throw missing();
    await ApplicationModel.create({ ...fields, jobId: job._id, title: job.title, resumeKey: key });
  } catch (error) {
    await resumes.remove(key).catch(() => undefined);
    if (error instanceof AppError) throw error;
    if (error instanceof Error && 'code' in error && error.code === 11000) throw duplicate();
    throw new AppError(503, 'APPLICATION_FAILED', 'Could not save the application. Please try again.');
  }
  const confirmationQueued = await queue({
    to: [fields.email], subject: 'Application received by Mergedialix',
    text: 'Thank you for applying for ' + job.title + ' at Mergedialix. Our team will review your application and contact you if we need more information.',
  }, 'application-' + randomUUID());
  return { confirmationQueued };
}

export async function candidates(cursor?: string) {
  const rows = await ApplicationModel.find(cursor ? { _id: { $lt: cursor } } : {})
    .sort({ _id: -1 }).limit(size + 1).lean();
  return page(rows.map(({ _id, jobId, title, name, email, stage, note, createdAt }) => ({
    id: String(_id), jobId: String(jobId), title, name, email, stage, note, createdAt,
  })));
}

export async function setStage(id: string, stage: Candidate['stage']) {
  if (!await ApplicationModel.findByIdAndUpdate(id, { $set: { stage } })) throw noCandidate();
}
export async function download(id: string) {
  const row = await ApplicationModel.findById(id).select('+resumeKey').lean();
  if (!row) throw noCandidate();
  return { url: await resumes.link(row.resumeKey) };
}
