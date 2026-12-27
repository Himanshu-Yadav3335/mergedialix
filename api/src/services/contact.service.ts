import { createHash } from 'node:crypto';
import type { ContactInput, ContactResponse } from '@mergedialix/shared';
import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../errors/app-error';

interface Mail {
  to: string[];
  reply_to?: string;
  text: string;
  subject: string;
}

export async function queue(mail: Mail, key: string) {
  const { apiKey, from } = env.invitationEmail;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json', 'Idempotency-Key': key,
      },
      body: JSON.stringify({ from: 'Mergedialix <' + from + '>', ...mail }),
    });
    return response.ok && z.object({ id: z.string().min(1) }).safeParse(await response.json()).success;
  } catch {
    // A provider timeout may follow acceptance. Keep contact data and provider details out of logs.
    return false;
  }
}

export async function sendEnquiry(input: ContactInput): Promise<ContactResponse> {
  if (input.website) return { accepted: true, acknowledgementQueued: true };
  const { apiKey, from } = env.invitationEmail;
  const inbox = env.contactTo;
  if (!apiKey || !z.email().safeParse(from).success || !z.email().safeParse(inbox).success) {
    throw new AppError(503, 'CONTACT_UNAVAILABLE', 'The contact form is temporarily unavailable. Please try again later.');
  }

  const enquiry: Mail = {
    to: [inbox], reply_to: input.email,
    subject: 'Mergedialix enquiry · ' + input.topic,
    text: [
      'Website enquiry from an unverified visitor', '',
      'Name: ' + input.name, 'Email: ' + input.email,
      'Phone: ' + (input.phone ?? 'Not provided'), 'Company: ' + (input.company ?? 'Not provided'),
      'Topic: ' + input.topic, '', input.message,
    ].join('\n'),
  };
  // The same form contents produce the same provider keys when a visitor retries.
  const key = createHash('sha256').update(JSON.stringify([from, enquiry])).digest('hex');
  if (!await queue(enquiry, 'contact-team-' + key)) {
    throw new AppError(502, 'CONTACT_UNCONFIRMED', 'We could not confirm your submission. Please try again.');
  }

  // Never forward visitor-controlled text or links to an unverified address.
  const acknowledgementQueued = await queue({
    to: [input.email],
    subject: 'Thank you for contacting Mergedialix',
    text: [
      'Thank you for contacting Mergedialix. Your enquiry has been submitted to our team.',
      'If you did not submit this enquiry, no action is needed.',
      'The Mergedialix team',
    ].join('\n\n'),
  }, 'contact-receipt-' + key);
  return { accepted: true, acknowledgementQueued };
}
