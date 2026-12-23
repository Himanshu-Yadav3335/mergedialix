import { Router } from 'express';
import {
  acceptInvitationSchema,
  registrationSchema,
  registrationLinkSchema,
  completeRegistrationSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  loginSchema,
  logoutSchema,
  otpRequestSchema,
  otpVerifySchema,
  refreshTokenSchema,
} from '@mergedialix/shared';
import { createAuthController } from '../controllers/auth.controller';
import { registrationEmailLimiter, recoveryEmailLimiter, authRateLimiter, otpRequestRateLimiter } from '../middleware/rate-limit.middleware';
import { validateBody } from '../middleware/validate.middleware';
import { AuthService, defaultAuthService } from '../services/auth.service';

export function createAuthRouter(authService: AuthService = defaultAuthService): Router {
  const router = Router();
  const controller = createAuthController(authService);

  router.post('/register', authRateLimiter, validateBody(registrationSchema),
    registrationEmailLimiter, controller.register);
  router.post('/register/review', authRateLimiter, validateBody(registrationLinkSchema), controller.review);
  router.post('/register/complete', authRateLimiter, validateBody(completeRegistrationSchema), controller.complete);

  router.post('/forgot-password', authRateLimiter, validateBody(forgotPasswordSchema),
    recoveryEmailLimiter, controller.forgotPassword);
  router.post('/reset-password', authRateLimiter, validateBody(resetPasswordSchema), controller.resetPassword);

  router.post('/accept-invitation', authRateLimiter, validateBody(acceptInvitationSchema), controller.acceptInvitation);

  router.post(
    '/otp/request',
    otpRequestRateLimiter,
    validateBody(otpRequestSchema),
    controller.requestOtp,
  );

  router.post(
    '/otp/verify',
    authRateLimiter,
    validateBody(otpVerifySchema),
    controller.verifyOtp,
  );

  router.post(
    '/login',
    authRateLimiter,
    validateBody(loginSchema),
    controller.login,
  );

  router.post(
    '/refresh',
    authRateLimiter,
    validateBody(refreshTokenSchema),
    controller.refresh,
  );

  router.post(
    '/logout',
    validateBody(logoutSchema),
    controller.logout,
  );

  return router;
}
