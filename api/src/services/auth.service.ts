import { createWorkspace, startRegistration } from './registration.service';
import { sendPasswordReset } from './password-reset.service';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type {
  AuthTokensResponse,
  RegistrationInput,
  CompleteRegistrationInput,
  LoginInput,
  LogoutInput,
  OtpRequestInput,
  OtpVerifyInput,
  RefreshTokenInput,
} from '@mergedialix/shared';
import { env } from '../config/env';
import { runWithTenant, runWithoutTenant } from '../db/tenant-context';
import {
  ConflictError,
  ForbiddenError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../errors/app-error';
import { OtpCodeModel } from '../models/otp-code.model';
import { RefreshTokenModel } from '../models/refresh-token.model';
import { UserModel, type UserDocument } from '../models/user.model';
import { logInfo, maskPhone } from '../utils/logger';

export interface SmsSender {
  sendOtp(phoneE164: string, otp: string): Promise<void>;
}

/**
 * Stub SMS adapter for v1 Step 2. Never logs the OTP or full phone number.
 */
export class StubSmsSender implements SmsSender {
  async sendOtp(phoneE164: string, _otp: string): Promise<void> {
    logInfo('otp_dispatched_stub', { phoneMasked: maskPhone(phoneE164) });
  }
}

// Pre-computed bcrypt hash used for constant-time rejection when email is not found
export const DUMMY_PASSWORD_HASH = bcrypt.hashSync(
  crypto.randomBytes(32).toString('hex'),
  env.BCRYPT_ROUNDS,
);

export class AuthService {
  constructor(private readonly smsSender: SmsSender = new StubSmsSender()) {}

  private hashRefreshToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  }

  private hashOtp(phoneE164: string, otp: string): string {
    return crypto
      .createHmac('sha256', env.OTP_SECRET)
      .update(`${phoneE164}:${otp}`)
      .digest('hex');
  }

  private constantTimeEquals(a: string, b: string): boolean {
    const bufA = Buffer.from(a, 'utf8');
    const bufB = Buffer.from(b, 'utf8');
    if (bufA.length !== bufB.length) {
      return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
  }

  private signAccessToken(user: UserDocument): string {
    return jwt.sign(
      {
        sub: user._id.toString(),
        companyId: user.companyId.toString(),
        role: user.role,
        type: 'access',
        sessionVersion: user.sessionVersion,
      },
      env.JWT_ACCESS_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: env.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
      },
    );
  }

  private createRefreshExpiryDate(): Date {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + env.REFRESH_TOKEN_EXPIRES_IN_DAYS);
    return expiresAt;
  }

  private async issueTokens(user: UserDocument, deviceId?: string): Promise<AuthTokensResponse> {
    const rawRefreshToken = crypto.randomBytes(48).toString('hex');
    const tokenHash = this.hashRefreshToken(rawRefreshToken);

    await RefreshTokenModel.create({
      companyId: user.companyId,
      userId: user._id,
      tokenHash,
      sessionVersion: user.sessionVersion,
      ...(deviceId ? { deviceId } : {}),
      expiresAt: this.createRefreshExpiryDate(),
    });

    const accessToken = this.signAccessToken(user);

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: env.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
      user: user.toAuthSummary(),
    };
  }

  async requestOtp(input: OtpRequestInput): Promise<{ sent: boolean; message: string }> {
    const matches = await runWithoutTenant('auth:otp-request-lookup', () =>
      UserModel.find({ phone: input.phone }).select('_id companyId phone isActive').limit(2).exec(),
    );

    if (matches.length > 1) {
      throw new ConflictError(
        'AMBIGUOUS_PHONE_ACCOUNT',
        'Multiple accounts match this phone number; please sign in with email and password',
      );
    }

    const user = matches[0];
    if (!user || !user.isActive) {
      // Do not enumerate phone numbers or dispatch OTPs for deactivated users (AUTH-4)
      return {
        sent: true,
        message: 'If an active account exists for this phone number, an OTP has been sent.',
      };
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const otpHash = this.hashOtp(user.phone, otp);
    const expiresAt = new Date(Date.now() + env.OTP_EXPIRES_IN_SECONDS * 1000);

    await runWithTenant(user.companyId.toString(), async () => {
      await OtpCodeModel.updateMany(
        { phone: user.phone, consumedAt: null },
        { $set: { consumedAt: new Date() } },
      );

      await OtpCodeModel.create({
        companyId: user.companyId,
        userId: user._id,
        phone: user.phone,
        otpHash,
        attempts: 0,
        expiresAt,
      });
    });

    await this.smsSender.sendOtp(user.phone, otp);

    return {
      sent: true,
      message: 'If an active account exists for this phone number, an OTP has been sent.',
    };
  }

  async verifyOtp(input: OtpVerifyInput): Promise<AuthTokensResponse> {
    const matches = await runWithoutTenant('auth:otp-verify-lookup', () =>
      UserModel.find({ phone: input.phone }).limit(2).exec(),
    );

    if (matches.length > 1) {
      throw new ConflictError(
        'AMBIGUOUS_PHONE_ACCOUNT',
        'Multiple accounts match this phone number; please sign in with email and password',
      );
    }

    const user = matches[0];
    if (!user) {
      throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired OTP');
    }

    return runWithTenant(user.companyId.toString(), async () => {
      const otpRecord = await OtpCodeModel.findOne({
        phone: user.phone,
        consumedAt: null,
        expiresAt: { $gt: new Date() },
      }).sort({ createdAt: -1 });

      if (!otpRecord) {
        throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired OTP');
      }

      if (otpRecord.attempts >= env.OTP_MAX_ATTEMPTS) {
        await OtpCodeModel.updateOne(
          { _id: otpRecord._id, consumedAt: null },
          { $set: { consumedAt: new Date() } },
        );
        throw new TooManyRequestsError('OTP_MAX_ATTEMPTS', 'Maximum OTP attempts exceeded');
      }

      const expectedHash = this.hashOtp(user.phone, input.otp);
      const isMatch = this.constantTimeEquals(expectedHash, otpRecord.otpHash);

      if (!isMatch) {
        const nextAttempts = otpRecord.attempts + 1;
        await OtpCodeModel.updateOne(
          { _id: otpRecord._id },
          {
            $set: {
              attempts: nextAttempts,
              ...(nextAttempts >= env.OTP_MAX_ATTEMPTS ? { consumedAt: new Date() } : {}),
            },
          },
        );
        throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired OTP');
      }

      const consumed = await OtpCodeModel.findOneAndUpdate(
        { _id: otpRecord._id, consumedAt: null },
        { $set: { consumedAt: new Date() } },
        { returnDocument: 'after' },
      );

      if (!consumed) {
        throw new UnauthorizedError('INVALID_OTP', 'Invalid or expired OTP');
      }

      // AUTH-4: Deactivated users cannot complete OTP sign-in even with a valid code
      if (!user.isActive) {
        throw new ForbiddenError('ACCOUNT_DEACTIVATED', 'User account has been deactivated');
      }

      logInfo('auth_otp_login', {
        userId: user._id.toString(),
        companyId: user.companyId.toString(),
        phoneMasked: maskPhone(user.phone),
      });

      return this.issueTokens(user, input.deviceId);
    });
  }

  private findPasswordAccount(email: string) {
    return runWithoutTenant('auth:email-login-lookup', () =>
      UserModel.findOne({ email }).select('+passwordHash').exec(),
    );
  }

  async register(input: RegistrationInput, send: (email: string, token: string) => Promise<boolean>) {
    if (await this.findPasswordAccount(input.email)) return;
    await startRegistration(input, send);
  }

  async completeRegistration(input: CompleteRegistrationInput): Promise<AuthTokensResponse> {
    const admin = await createWorkspace(input);
    return runWithTenant(admin.companyId.toString(), () => this.issueTokens(admin));
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.findPasswordAccount(email);
    // First-time password setup still requires an admin invitation.
    if (!user?.isActive || !user.passwordHash) return;
    await runWithTenant(user.companyId.toString(), () => sendPasswordReset(user, email));
  }

  async login(input: LoginInput): Promise<AuthTokensResponse> {
    const user = await this.findPasswordAccount(input.email);

    if (!user || !user.passwordHash) {
      await bcrypt.compare(input.password, DUMMY_PASSWORD_HASH);
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid email or password');
    }

    const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedError('INVALID_CREDENTIALS', 'Invalid email or password');
    }

    // AUTH-4: Immediately reject deactivated accounts
    if (!user.isActive) {
      throw new ForbiddenError('ACCOUNT_DEACTIVATED', 'User account has been deactivated');
    }

    logInfo('auth_password_login', {
      userId: user._id.toString(),
      companyId: user.companyId.toString(),
    });

    return runWithTenant(user.companyId.toString(), () =>
      this.issueTokens(user, input.deviceId),
    );
  }

  async refresh(input: RefreshTokenInput): Promise<AuthTokensResponse> {
    const tokenHash = this.hashRefreshToken(input.refreshToken);

    const existing = await runWithoutTenant('auth:refresh-lookup', () =>
      RefreshTokenModel.findOne({ tokenHash }).exec(),
    );

    if (!existing) {
      throw new UnauthorizedError('INVALID_REFRESH_TOKEN', 'Invalid refresh token');
    }

    const companyId = existing.companyId.toString();

    return runWithTenant(companyId, async () => {
      const user = await UserModel.findOne({ _id: existing.userId });
      if (!user || existing.sessionVersion !== user.sessionVersion) {
        throw new UnauthorizedError('INVALID_REFRESH_TOKEN', 'Sign in again to continue');
      }

      if (existing.revokedAt) {
        // Refresh token reuse detected: revoke entire token family for this user
        await RefreshTokenModel.updateMany(
          { userId: existing.userId, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
        throw new UnauthorizedError(
          'REFRESH_TOKEN_REUSED',
          'Refresh token has already been used; all sessions revoked',
        );
      }

      if (existing.expiresAt <= new Date()) {
        throw new UnauthorizedError('REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
      }

      // AUTH-4: Deactivated users cannot refresh tokens; revoke active sessions
      if (!user.isActive) {
        await RefreshTokenModel.updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
        throw new ForbiddenError('ACCOUNT_DEACTIVATED', 'User account has been deactivated');
      }

      const nextRawRefreshToken = crypto.randomBytes(48).toString('hex');
      const nextTokenHash = this.hashRefreshToken(nextRawRefreshToken);

      const rotatedOld = await RefreshTokenModel.findOneAndUpdate(
        { _id: existing._id, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            replacedByTokenHash: nextTokenHash,
          },
        },
        { returnDocument: 'after' },
      );

      if (!rotatedOld) {
        await RefreshTokenModel.updateMany(
          { userId: user._id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        );
        throw new UnauthorizedError(
          'REFRESH_TOKEN_REUSED',
          'Refresh token has already been used; all sessions revoked',
        );
      }

      const effectiveDeviceId = input.deviceId ?? existing.deviceId;
      await RefreshTokenModel.create({
        companyId: user.companyId,
        userId: user._id,
        tokenHash: nextTokenHash,
        sessionVersion: user.sessionVersion,
        ...(effectiveDeviceId ? { deviceId: effectiveDeviceId } : {}),
        expiresAt: this.createRefreshExpiryDate(),
      });

      const accessToken = this.signAccessToken(user);

      return {
        accessToken,
        refreshToken: nextRawRefreshToken,
        expiresInSeconds: env.ACCESS_TOKEN_EXPIRES_IN_SECONDS,
        user: user.toAuthSummary(),
      };
    });
  }

  async logout(input: LogoutInput): Promise<{ loggedOut: boolean }> {
    const tokenHash = this.hashRefreshToken(input.refreshToken);

    const existing = await runWithoutTenant('auth:logout-lookup', () =>
      RefreshTokenModel.findOne({ tokenHash }).select('_id companyId revokedAt').exec(),
    );

    if (existing && !existing.revokedAt) {
      await runWithTenant(existing.companyId.toString(), () =>
        RefreshTokenModel.updateOne(
          { _id: existing._id, revokedAt: null },
          { $set: { revokedAt: new Date() } },
        ).exec(),
      );
    }

    return { loggedOut: true };
  }
}

export const defaultAuthService = new AuthService();
