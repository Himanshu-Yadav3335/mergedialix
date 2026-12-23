import { resetPassword } from '../services/password-reset.service';
import { logError } from '../utils/logger';
import { acceptInvitation } from '../services/invitations.service';
import type { Request, Response } from 'express';
import type {
  LoginInput,
  LogoutInput,
  OtpRequestInput,
  OtpVerifyInput,
  RefreshTokenInput,
} from '@mergedialix/shared';
import { AuthService, defaultAuthService } from '../services/auth.service';
import { asyncHandler } from '../utils/async-handler';

export function createAuthController(authService: AuthService = defaultAuthService) {
  return {
    forgotPassword: asyncHandler(async (req: Request, res: Response) => {
      // Respond before account lookup so email delivery timing cannot disclose membership.
      res.set('Cache-Control', 'no-store').status(202).json({ accepted: true });
      try {
        await authService.requestPasswordReset(req.body.email);
      } catch {
        logError('password_reset_request_failed');
      }
    }),

    resetPassword: asyncHandler(async (req: Request, res: Response) => {
      await resetPassword(req.body);
      res.set('Cache-Control', 'no-store').status(204).end();
    }),

    acceptInvitation: asyncHandler(async (req: Request, res: Response) => {
      await acceptInvitation(req.body);
      res.status(204).end();
    }),

    requestOtp: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as OtpRequestInput;
      const result = await authService.requestOtp(input);
      res.status(200).json(result);
    }),

    verifyOtp: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as OtpVerifyInput;
      const result = await authService.verifyOtp(input);
      res.status(200).json(result);
    }),

    login: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as LoginInput;
      const result = await authService.login(input);
      res.status(200).json(result);
    }),

    refresh: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as RefreshTokenInput;
      const result = await authService.refresh(input);
      res.status(200).json(result);
    }),

    logout: asyncHandler(async (req: Request, res: Response) => {
      const input = req.body as LogoutInput;
      const result = await authService.logout(input);
      res.status(200).json(result);
    }),
  };
}
