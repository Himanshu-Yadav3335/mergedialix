import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../errors/app-error';

const messages = {
  invite: {
    subject: 'Join your Mergedialix workspace', heading: 'Join your workspace', action: 'Set password',
    instructions: 'Use this email address to set your password. This private link works once and expires in 24 hours.',
    footer: 'If you were not expecting this invitation, you can ignore this email.',
  },
  'reset-password': {
    subject: 'Reset your Mergedialix password', heading: 'Reset your password', action: 'Reset password',
    instructions: 'Use this private link within 30 minutes. Changing your password signs you out on all devices.',
    footer: 'If you did not ask for a reset, ignore this email. Your password will stay the same.',
  },
  'onboarding/verify': {
    subject: 'Verify your email for Mergedialix', heading: 'Create your company workspace', action: 'Review and verify',
    instructions: 'Review your details and set your admin password within 30 minutes. This link works once.',
    footer: 'If you did not request a new workspace, ignore this email. Do not share this link.',
  },
};

function accountMessage(link: string, purpose: keyof typeof messages) {
  const { subject, heading, action, instructions, footer } = messages[purpose];
  return {
    subject,
    text: [subject, instructions, action, link, footer].join('\n\n'),
    html: `<div style="background:#f1f5f9;padding:24px 12px;font:16px/1.6 Arial,sans-serif;color:#0f172a">
      <div style="max-width:480px;margin:auto;background:white;padding:28px;border-radius:16px">
        <strong style="color:#1d4ed8;font-size:19px">Mergedialix</strong>
        <h1 style="font-size:24px;margin:24px 0 8px">${heading}</h1>
        <p>${instructions}</p>
        <a href="${link}" style="display:inline-block;padding:12px 22px;border-radius:8px;background:#1d4ed8;color:white;text-decoration:none;font-weight:bold">${action}</a>
        <p style="margin-top:28px;color:#475569;font-size:14px">${footer}</p>
      </div>
    </div>`,
  };
}

export function invitationSender() {
  return accountSender('invite');
}

export function accountSender(purpose: keyof typeof messages) {
  const { apiKey, from, origin } = env.invitationEmail;
  const url = URL.canParse(origin) ? new URL(origin) : undefined;
  if (!apiKey || !z.email().safeParse(from).success || !url ||
      url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new AppError(503, 'EMAIL_UNAVAILABLE', purpose === 'invite' ? 'Invitation email is not configured. Create a link to share privately.' : 'Email verification is temporarily unavailable.');
  }

  return async (email: string, token: string): Promise<boolean> => {
    const link = url.origin + '/' + purpose + '#' + encodeURIComponent(token);
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'Mergedialix <' + from + '>',
          to: [email],
          ...accountMessage(link, purpose),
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
