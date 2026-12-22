import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../errors/app-error';

function invitationMessage(link: string) {
  const subject = 'Join your Mergedialix workspace';
  const instructions = 'Use this email address to set your password. This private link works once and expires in 24 hours.';
  const footer = 'If you were not expecting this invitation, you can ignore this email.';
  return {
    subject,
    text: [subject, instructions, 'Set password', link, footer].join('\n\n'),
    html: `<div style="background:#f1f5f9;padding:24px 12px;font:16px/1.6 Arial,sans-serif;color:#0f172a">
      <div style="max-width:480px;margin:auto;background:white;padding:28px;border-radius:16px">
        <strong style="color:#1d4ed8;font-size:19px">Mergedialix</strong>
        <h1 style="font-size:24px;margin:24px 0 8px">Join your workspace</h1>
        <p>${instructions}</p>
        <a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#1d4ed8;color:white;text-decoration:none;font-weight:bold">Set password</a>
        <p style="margin-top:28px;color:#475569;font-size:14px">${footer}</p>
      </div>
    </div>`,
  };
}

export function invitationSender() {
  const { apiKey, from, origin } = env.invitationEmail;
  const url = URL.canParse(origin) ? new URL(origin) : undefined;
  if (!apiKey || !z.email().safeParse(from).success || !url ||
      url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new AppError(503, 'EMAIL_UNAVAILABLE', 'Invitation email is not configured. Create a link to share privately.');
  }

  return async (email: string, token: string): Promise<boolean> => {
    const link = url.origin + '/invite#' + encodeURIComponent(token);
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Mergedialix <' + from + '>',
          to: [email],
          ...invitationMessage(link),
        }),
      });
      const data: unknown = await response.json();
      return response.ok && z.object({ id: z.string().min(1) }).safeParse(data).success;
    } catch {
      // A timeout can occur after acceptance. Never log provider payloads or retry blindly.
      return false;
    }
  };
}
