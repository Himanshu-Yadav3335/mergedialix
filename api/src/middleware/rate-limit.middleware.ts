import { createHash } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

const emailLimiter = () => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  keyGenerator: req => createHash('sha256').update(req.body.email).digest('hex'),
  standardHeaders: false,
  legacyHeaders: false,
  // Match the normal response, even for unknown accounts.
  handler: (_req, res) => { res.set('Cache-Control', 'no-store').status(202).json({ accepted: true }); },
});

export const recoveryEmailLimiter = emailLimiter();
export const registrationEmailLimiter = emailLimiter();

export const invitationEmailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: req => !req.body.sendEmail,
  keyGenerator: req => String(req.auth?.userId),
  handler: (_req, res) => {
    res.status(429).json({
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many invitation emails. Try later or create a link.',
      details: null,
    });
  },
});

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.IS_TEST,
  handler: (_req, res) => {
    res.status(429).json({
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please try again later.',
      details: null,
    });
  },
});

// TODO: Add per-phone OTP request rate limiting (e.g. keyed by normalized E.164 phone)
export const otpRequestRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.IS_TEST,
  handler: (_req, res) => {
    res.status(429).json({
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many OTP requests. Please wait before requesting another code.',
      details: null,
    });
  },
});
