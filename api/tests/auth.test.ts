import bcrypt from 'bcryptjs';
import { describe, it, expect, beforeAll, beforeEach, afterEach, jest } from '@jest/globals';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app';
import { env } from '../src/config/env';
import { runWithTenant, runWithoutTenant } from '../src/db/tenant-context';
import { NotFoundError, TenantContextError } from '../src/errors/app-error';
import { authenticate } from '../src/middleware/auth.middleware';
import { tenantMiddleware } from '../src/middleware/tenant.middleware';
import { RegistrationModel } from '../src/models/registration.model';
import { LeadStatusModel } from '../src/models/lead-status.model';
import { DEFAULT_LEAD_STATUSES } from '../src/services/seed.service';
import { CompanyModel } from '../src/models/company.model';
import { OtpCodeModel } from '../src/models/otp-code.model';
import { RefreshTokenModel } from '../src/models/refresh-token.model';
import { UserModel } from '../src/models/user.model';
import { AuthService, DUMMY_PASSWORD_HASH, StubSmsSender, type SmsSender } from '../src/services/auth.service';
import { asyncHandler } from '../src/utils/async-handler';
import { maskPhone } from '../src/utils/logger';

class CapturingSmsSender implements SmsSender {
  public readonly sentMessages: Array<{ phoneE164: string; otp: string }> = [];

  async sendOtp(phoneE164: string, otp: string): Promise<void> {
    this.sentMessages.push({ phoneE164, otp });
  }

  clear(): void {
    this.sentMessages.length = 0;
  }
}

function firstOtp(sender: CapturingSmsSender): string {
  const msg = sender.sentMessages[0];
  if (!msg) {
    throw new Error('No OTP sent');
  }
  return msg.otp;
}

describe('Step 2: Auth (OTP, Login, Refresh, Logout) & Tenant Middleware', () => {
  let smsSender: CapturingSmsSender;
  let authService: AuthService;
  let app: express.Express;

  let companyAId: string;
  let companyBId: string;
  let userAId: string;
  let userBId: string;

  const userAPhone = '+919876543210';
  const userAEmail = 'rep.a@companya.test';
  const userAPassword = 'StrongPassword!123';

  const userBPhone = '+919811112222';
  const userBEmail = 'rep.b@companyb.test';
  const userBPassword = 'OtherPassword!456';

  beforeAll(async () => {
    await Promise.all([
      CompanyModel.syncIndexes(),
      UserModel.syncIndexes(),
      RefreshTokenModel.syncIndexes(),
      OtpCodeModel.syncIndexes(),
    ]);

    smsSender = new CapturingSmsSender();
    authService = new AuthService(smsSender);

    app = createApp({
      authService,
      mountUnguardedRoutes: (apiV1) => {
        // Route intentionally missing tenantMiddleware to prove DB query throws TenantContextError
        apiV1.get(
          '/_test/no-tenant-middleware',
          authenticate,
          asyncHandler(async (_req, res) => {
            const users = await UserModel.find({}).lean();
            res.status(200).json({ users });
          }),
        );
      },
      mountExtraRoutes: (apiV1) => {
        // Test-only protected endpoints exercising auth + tenantMiddleware + Mongoose tenantPlugin
        apiV1.get(
          '/_test/tenant-users',
          authenticate,
          tenantMiddleware,
          asyncHandler(async (req, res) => {
            const users = await UserModel.find({}).select('_id companyId name role phone email').lean();
            res.status(200).json({
              reqAuth: {
                userId: req.userId,
                companyId: req.companyId,
                role: req.role,
              },
              users,
            });
          }),
        );

        apiV1.get(
          '/_test/tenant-users/:id',
          authenticate,
          tenantMiddleware,
          asyncHandler(async (req, res) => {
            const user = await UserModel.findOne({ _id: req.params.id })
              .select('_id companyId name role')
              .lean();
            if (!user) {
              throw new NotFoundError('USER_NOT_FOUND', 'User not found');
            }
            res.status(200).json({ user });
          }),
        );

        apiV1.post(
          '/_test/tenant-users-lookup',
          authenticate,
          tenantMiddleware,
          asyncHandler(async (req, res) => {
            // Even if a query tries to pass a foreign companyId, tenantPlugin overrides it
            const requestedCompanyId = req.body?.companyId ?? req.query?.companyId;
            const filter = requestedCompanyId ? { companyId: requestedCompanyId } : {};
            const users = await UserModel.find(filter).select('_id companyId name').lean();
            res.status(200).json({ users });
          }),
        );
      },
    });
  });

  beforeEach(async () => {
    smsSender.clear();

    const companyA = await CompanyModel.create({ name: 'Alpha Sales Corp', plan: 'growth' });
    const companyB = await CompanyModel.create({ name: 'Beta Realty Ltd', plan: 'starter' });
    companyAId = companyA._id.toString();
    companyBId = companyB._id.toString();

    const hashA = await bcrypt.hash(userAPassword, env.BCRYPT_ROUNDS);
    const hashB = await bcrypt.hash(userBPassword, env.BCRYPT_ROUNDS);

    const userA = await runWithTenant(companyAId, () =>
      UserModel.create({
        companyId: companyA._id,
        name: 'Alice Rep',
        phone: userAPhone,
        email: userAEmail,
        passwordHash: hashA,
        role: 'rep',
        isActive: true,
      }),
    );

    const userB = await runWithTenant(companyBId, () =>
      UserModel.create({
        companyId: companyB._id,
        name: 'Bob Manager',
        phone: userBPhone,
        email: userBEmail,
        passwordHash: hashB,
        role: 'manager',
        isActive: true,
      }),
    );

    userAId = userA._id.toString();
    userBId = userB._id.toString();
  });

  describe('Company registration', () => {
    const base = '/api/v1/auth/register';
    const password = 'workspace-owner-password';
    const details = { companyName: 'Example Sales', name: 'Example Owner', phone: '+14155552671' };
    const complete = (token: string, extra = {}) =>
      request(app).post(base + '/complete').send({ token, password, ...extra });
    const review = (token: string, extra = {}) =>
      request(app).post(base + '/review').send({ token, ...extra });

    beforeEach(async () => {
      await RegistrationModel.syncIndexes();
      jest.replaceProperty(env, 'invitationEmail', {
        apiKey: 'mock', from: 'team@example.org', origin: 'https://dashboard.example.org',
      });
      jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'mock' }));
      jest.spyOn(authService, 'register');
    });
    afterEach(() => { jest.restoreAllMocks(); });

    async function register(email: string) {
      await request(app).post(base).send({ ...details, email }).expect(202, { accepted: true });
      await jest.mocked(authService.register).mock.results.at(-1)?.value;
    }

    async function link(email: string) {
      await register(email);
      const init = jest.mocked(globalThis.fetch).mock.calls.at(-1)?.[1];
      const message = JSON.parse(String(init?.body));
      expect(message.to).toEqual([email.toLowerCase()]);
      expect(message.text).toContain('https://dashboard.example.org/onboarding/verify#');
      const token = String(message.text).split('#')[1]!.split(/\s/)[0]!;
      expect(message.html).toContain('#' + token);
      return token;
    }

    it('creates only after verification, signs in one free admin and seeds only their pipeline', async () => {
      const email = 'owner@example.org';
      const token = await link(email.toUpperCase());
      expect(await CompanyModel.countDocuments()).toBe(2);
      await review(token).expect(200, { ...details, email });
      await review(token).expect(200);
      await complete(token, { password: 'short' }).expect(400);
      const results = await Promise.all([complete(token), complete(token)]);
      expect(results.map(r => r.status).sort()).toEqual([201, 403]);
      const { user, accessToken, refreshToken } = results.find(r => r.status === 201)!.body;
      expect(user).toMatchObject({ role: 'admin', name: details.name, email });
      expect([companyAId, companyBId]).not.toContain(user.companyId);
      expect(await CompanyModel.countDocuments()).toBe(3);
      expect(await CompanyModel.findById(user.companyId).lean()).toMatchObject({ name: details.companyName, plan: 'free' });
      await runWithTenant(user.companyId, async () => {
        expect(await UserModel.countDocuments()).toBe(1);
        const stages = await LeadStatusModel.find().sort({ position: 1 }).lean();
        expect(stages.map(s => s.name)).toEqual([...DEFAULT_LEAD_STATUSES]);
      });
      await request(app).get('/api/v1/_test/tenant-users/' + userAId).set('Authorization', 'Bearer ' + accessToken).expect(404);
      await request(app).post('/api/v1/auth/refresh').send({ refreshToken }).expect(200);
      await request(app).post('/api/v1/auth/login').send({ email, password }).expect(200);
      await review(token).expect(403);
    });

    it('rejects client-selected tenants, plans, roles and tokens for other purposes', async () => {
      const email = 'blocked@example.org';
      for (const extra of [{ companyId: companyAId }, { role: 'admin' }, { plan: 'growth' }]) {
        await request(app).post(base).send({ ...details, email, ...extra }).expect(400);
      }
      const token = await link(email);
      await review(token, { companyId: companyBId }).expect(400);
      await complete(token, { companyId: companyAId }).expect(400);
      await complete(token, { email: userBEmail }).expect(400);
      const foreign = jwt.sign({ type: 'registration', companyId: companyBId }, env.JWT_ACCESS_SECRET);
      await review(foreign).expect(403);
      await complete(foreign).expect(403);
      await request(app).get('/api/v1/users').set('Authorization', 'Bearer ' + token).expect(401);
      await request(app).post('/api/v1/auth/reset-password').send({ token, password }).expect(403);
      expect(await CompanyModel.countDocuments()).toBe(2);
    });

    it('returns the same public response for existing users without changing their membership', async () => {
      await register(userAEmail);
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(await CompanyModel.countDocuments()).toBe(2);
      await request(app).post('/api/v1/auth/login').send({ email: userAEmail, password: userAPassword }).expect(200);
    });

    it('rolls back the second company if two links are issued for one email', async () => {
      const email = 'twice@example.org';
      const first = await link(email);
      const second = await link(email);
      await complete(first).expect(201);
      await complete(second).expect(409);
      expect(await CompanyModel.countDocuments()).toBe(3);
    });

    it('rejects expired pending requests even before the TTL cleanup', async () => {
      const token = await link('expired@example.org');
      const { companyId } = jwt.verify(token, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
      await runWithTenant(companyId, () => RegistrationModel.updateOne({}, { $set: { expiresAt: new Date(0) } }).exec());
      await review(token).expect(403);
      await complete(token).expect(403);
      expect(await CompanyModel.countDocuments()).toBe(2);
    });
  });

  describe('Password recovery', () => {
    const password = 'New-test-password-123';
    const reset = (token: string, extra = {}) =>
      request(app).post('/api/v1/auth/reset-password').send({ token, password, ...extra });
    const forgot = (email: string, extra = {}) =>
      request(app).post('/api/v1/auth/forgot-password').send({ email, ...extra });
    const login = (email: string, password: string) =>
      request(app).post('/api/v1/auth/login').send({ email, password });
    const access = (token: string) => request(app).get('/api/v1/_test/tenant-users')
      .set('Authorization', 'Bearer ' + token);
    const refresh = (refreshToken: string) =>
      request(app).post('/api/v1/auth/refresh').send({ refreshToken });

    beforeEach(() => {
      jest.replaceProperty(env, 'invitationEmail', {
        apiKey: 'mock', from: 'team@example.org', origin: 'https://dashboard.example.org',
      });
      jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ id: 'mock' }));
    });
    afterEach(() => { jest.restoreAllMocks(); });

    function lastToken() {
      const init = jest.mocked(globalThis.fetch).mock.calls.at(-1)?.[1];
      const message = JSON.parse(String(init?.body));
      expect(message.to).toEqual([userAEmail]);
      expect(message.html).toContain('Reset password');
      expect(message.text).toContain('https://dashboard.example.org/reset-password#');
      const token = String(message.text).split('#')[1]!.split(/\s/)[0]!;
      expect(message.html).toContain('#' + token);
      return token;
    }

    it('uses a generic response and never allows a caller to select a tenant', async () => {
      const calls = jest.spyOn(authService, 'requestPasswordReset');
      await forgot(userAEmail, { companyId: companyBId }).expect(400);
      await forgot('missing@example.org').expect(202, { accepted: true });
      await forgot(userAEmail.toUpperCase()).expect(202, { accepted: true });
      await Promise.all(calls.mock.results.map(result => result.value));
      expect(globalThis.fetch).toHaveBeenCalledTimes(1);
      expect(lastToken()).toBeTruthy();
    });

    it('silently limits repeated email requests', async () => {
      const calls = jest.spyOn(authService, 'requestPasswordReset');
      for (let i = 0; i < 4; i++) await forgot(userBEmail).expect(202, { accepted: true });
      await Promise.all(calls.mock.results.map(result => result.value));
      expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    });

    it('revokes existing sessions and allows one reset without affecting another company', async () => {
      const first = (await login(userAEmail, userAPassword).expect(200)).body;
      const second = (await login(userAEmail, userAPassword).expect(200)).body;
      const other = (await login(userBEmail, userBPassword).expect(200)).body;
      await authService.requestPasswordReset(userAEmail);
      const token = lastToken();
      await access(token).expect(401);
      await reset(token, { companyId: companyBId }).expect(400);
      await reset(token, { password: 'short' }).expect(400);
      await reset(first.accessToken).expect(403);
      const forged = jwt.sign({ type: 'password-reset', companyId: companyBId, sub: userAId }, env.JWT_ACCESS_SECRET);
      await reset(forged).expect(403);
      const results = await Promise.all([reset(token), reset(token)]);
      expect(results.map(r => r.status).sort()).toEqual([204, 403]);
      await reset(token).expect(403);
      await login(userAEmail, userAPassword).expect(401);
      const fresh = (await login(userAEmail, password).expect(200)).body;
      for (const old of [first, second]) {
        await access(old.accessToken).expect(401);
        await refresh(old.refreshToken).expect(401);
      }
      await access(fresh.accessToken).expect(200);
      await refresh(fresh.refreshToken).expect(200);
      await access(other.accessToken).expect(200);
      await refresh(other.refreshToken).expect(200);
    });

    it('rejects superseded and expired links', async () => {
      await authService.requestPasswordReset(userAEmail);
      const first = lastToken();
      await authService.requestPasswordReset(userAEmail);
      const second = lastToken();
      await reset(first).expect(403);
      await runWithTenant(companyAId, () => UserModel.updateOne({ _id: userAId },
        { $set: { resetExpiresAt: new Date(0) } }).exec());
      await reset(second).expect(403);
      await login(userAEmail, userAPassword).expect(200);
    });

    it('does not issue links to inactive accounts or accounts awaiting setup', async () => {
      await runWithTenant(companyAId, () => UserModel.updateOne({ _id: userAId },
        { $unset: { passwordHash: 1 } }).exec());
      await runWithTenant(companyBId, () => UserModel.updateOne({ _id: userBId },
        { $set: { isActive: false } }).exec());
      await authService.requestPasswordReset(userAEmail);
      await authService.requestPasswordReset(userBEmail);
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });
  });

  describe('Indexes and Privacy Helpers', () => {
    it('creates TTL index on refreshTokens.expiresAt and otpCodes.expiresAt', async () => {
      const refreshIndexes = await RefreshTokenModel.collection.indexes();
      const refreshTtl = refreshIndexes.find(
        (idx) => idx.key && (idx.key as Record<string, unknown>).expiresAt === 1,
      );
      expect(refreshTtl).toBeDefined();
      expect(refreshTtl?.expireAfterSeconds).toBe(0);

      const otpIndexes = await OtpCodeModel.collection.indexes();
      const otpTtl = otpIndexes.find(
        (idx) => idx.key && (idx.key as Record<string, unknown>).expiresAt === 1,
      );
      expect(otpTtl).toBeDefined();
      expect(otpTtl?.expireAfterSeconds).toBe(0);
    });

    it('uses env.BCRYPT_ROUNDS for DUMMY_PASSWORD_HASH', () => {
      expect(bcrypt.getRounds(DUMMY_PASSWORD_HASH)).toBe(env.BCRYPT_ROUNDS);
    });

    it('masks phone numbers and stub SMS sender never logs OTP or full phone', async () => {
      expect(maskPhone('+919876543210')).toBe('***3210');

      const infoSpy = jest.spyOn(console, 'info').mockImplementation(() => undefined);
      const stub = new StubSmsSender();
      await stub.sendOtp('+919876543210', '654321');
      for (const call of infoSpy.mock.calls) {
        const serialized = call.map(String).join(' ');
        expect(serialized).not.toContain('654321');
        expect(serialized).not.toContain('+919876543210');
      }
      infoSpy.mockRestore();
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('authenticates active user with email and password, issuing 15m JWT and 30d refresh token', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: '  REP.A@CompanyA.test ',
        password: userAPassword,
        deviceId: 'android-pixel-8',
      });

      expect(res.status).toBe(200);
      expect(res.body.expiresInSeconds).toBe(900);
      expect(typeof res.body.accessToken).toBe('string');
      expect(typeof res.body.refreshToken).toBe('string');
      expect(res.body.user).toEqual({
        id: userAId,
        companyId: companyAId,
        name: 'Alice Rep',
        phone: userAPhone,
        email: userAEmail,
        role: 'rep',
      });
      expect(res.body.user.passwordHash).toBeUndefined();

      const decoded = jwt.verify(res.body.accessToken, env.JWT_ACCESS_SECRET) as jwt.JwtPayload;
      expect(decoded.sub).toBe(userAId);
      expect(decoded.companyId).toBe(companyAId);
      expect(decoded.role).toBe('rep');
      expect((decoded.exp ?? 0) - (decoded.iat ?? 0)).toBe(900);

      const storedTokens = await runWithTenant(companyAId, () =>
        RefreshTokenModel.find({ userId: userAId }).lean().exec(),
      );
      expect(storedTokens).toHaveLength(1);
      const stored=storedTokens[0]!;
      expect(stored.tokenHash).not.toBe(res.body.refreshToken);
      expect(stored.deviceId).toBe('android-pixel-8');
      const diffDays =
        (new Date(stored.expiresAt).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
      expect(diffDays).toBeGreaterThan(29);
      expect(diffDays).toBeLessThanOrEqual(30.1);
    });

    it('rejects wrong password with structured { code, message, details } and no stack trace', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: 'WrongPassword!999',
      });

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
        details: null,
      });
      expect(res.body.stack).toBeUndefined();
    });

    it('rejects unknown fields (such as companyId) via strict Zod validation', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
        companyId: companyBId,
      });

      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
      expect(Array.isArray(res.body.details)).toBe(true);
      expect(res.body.stack).toBeUndefined();
    });

    it('rejects inactive user login (AUTH-4)', async () => {
      await runWithTenant(companyAId, () =>
        UserModel.updateOne({ _id: userAId }, { $set: { isActive: false } }).exec(),
      );

      const res = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });

      expect(res.status).toBe(403);
      expect(res.body.code).toBe('ACCOUNT_DEACTIVATED');
    });
  });

  describe('POST /api/v1/auth/otp/request & /otp/verify', () => {
    it('normalizes phone to E.164, dispatches hashed OTP, and logs user in on verify', async () => {
      const reqRes = await request(app).post('/api/v1/auth/otp/request').send({
        phone: '98765 43210',
      });

      expect(reqRes.status).toBe(200);
      expect(smsSender.sentMessages).toHaveLength(1);
      expect(smsSender.sentMessages[0]?.phoneE164).toBe(userAPhone);
      const otp = firstOtp(smsSender);
      expect(otp).toMatch(/^\d{6}$/);

      const storedOtp = await runWithTenant(companyAId, () =>
        OtpCodeModel.findOne({ phone: userAPhone }).lean().exec(),
      );
      expect(storedOtp).toBeDefined();
      expect(storedOtp?.otpHash).not.toBe(otp);

      const verifyRes = await request(app).post('/api/v1/auth/otp/verify').send({
        phone: '+91 9876543210',
        otp,
        deviceId: 'android-sim-1',
      });

      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.user.id).toBe(userAId);
      expect(verifyRes.body.user.companyId).toBe(companyAId);
      expect(typeof verifyRes.body.accessToken).toBe('string');
      expect(typeof verifyRes.body.refreshToken).toBe('string');

      // Reusing the same OTP must fail
      const replayRes = await request(app).post('/api/v1/auth/otp/verify').send({
        phone: userAPhone,
        otp,
      });
      expect(replayRes.status).toBe(401);
      expect(replayRes.body.code).toBe('INVALID_OTP');
    });

    it('rejects unknown fields on OTP request and verify', async () => {
      const res1 = await request(app).post('/api/v1/auth/otp/request').send({
        phone: userAPhone,
        companyId: companyAId,
      });
      expect(res1.status).toBe(400);
      expect(res1.body.code).toBe('VALIDATION_ERROR');

      const res2 = await request(app).post('/api/v1/auth/otp/verify').send({
        phone: userAPhone,
        otp: '123456',
        role: 'admin',
      });
      expect(res2.status).toBe(400);
      expect(res2.body.code).toBe('VALIDATION_ERROR');
    });

    it('locks out OTP after max wrong attempts', async () => {
      await request(app).post('/api/v1/auth/otp/request').send({ phone: userAPhone });
      const actualOtp = firstOtp(smsSender);
      const wrongOtp = actualOtp === '000000' ? '111111' : '000000';

      for (let i = 0; i < env.OTP_MAX_ATTEMPTS; i += 1) {
        const wrongRes = await request(app).post('/api/v1/auth/otp/verify').send({
          phone: userAPhone,
          otp: wrongOtp,
        });
        expect(wrongRes.status).toBe(401);
      }

      // Now even the real OTP is invalidated because attempts reached max
      const afterMaxRes = await request(app).post('/api/v1/auth/otp/verify').send({
        phone: userAPhone,
        otp: actualOtp,
      });
      expect(afterMaxRes.status).toBe(401);
    });

    it('prevents deactivated user from requesting or verifying OTP (AUTH-4)', async () => {
      // Request OTP while active
      await request(app).post('/api/v1/auth/otp/request').send({ phone: userAPhone });
      expect(smsSender.sentMessages).toHaveLength(1);
      const otp = firstOtp(smsSender);

      // Deactivate user before verification
      await runWithTenant(companyAId, () =>
        UserModel.updateOne({ _id: userAId }, { $set: { isActive: false } }).exec(),
      );

      const verifyRes = await request(app).post('/api/v1/auth/otp/verify').send({
        phone: userAPhone,
        otp,
      });
      expect(verifyRes.status).toBe(403);
      expect(verifyRes.body.code).toBe('ACCOUNT_DEACTIVATED');

      // New OTP request while deactivated does not dispatch SMS
      smsSender.clear();
      const reqRes = await request(app).post('/api/v1/auth/otp/request').send({
        phone: userAPhone,
      });
      expect(reqRes.status).toBe(200);
      expect(smsSender.sentMessages).toHaveLength(0);
    });
  });

  describe('POST /api/v1/auth/refresh & /logout', () => {
    it('rotates refresh tokens and revokes token family on reuse', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });
      const initialRefreshToken = loginRes.body.refreshToken as string;

      const refreshRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: initialRefreshToken,
      });
      expect(refreshRes.status).toBe(200);
      const rotatedRefreshToken = refreshRes.body.refreshToken as string;
      expect(rotatedRefreshToken).not.toBe(initialRefreshToken);

      // Reusing old refresh token triggers reuse detection and revokes family
      const reuseRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: initialRefreshToken,
      });
      expect(reuseRes.status).toBe(401);
      expect(reuseRes.body.code).toBe('REFRESH_TOKEN_REUSED');

      // Even the newly rotated token is now revoked
      const followUpRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: rotatedRefreshToken,
      });
      expect(followUpRes.status).toBe(401);
      expect(followUpRes.body.code).toBe('REFRESH_TOKEN_REUSED');
    });

    it('rejects expired refresh token', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });

      await runWithTenant(companyAId, () =>
        RefreshTokenModel.updateMany(
          { userId: userAId },
          { $set: { expiresAt: new Date(Date.now() - 1000) } },
        ).exec(),
      );

      const refreshRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: loginRes.body.refreshToken,
      });
      expect(refreshRes.status).toBe(401);
      expect(refreshRes.body.code).toBe('REFRESH_TOKEN_EXPIRED');
    });

    it('rejects refresh for deactivated user and revokes active tokens (AUTH-4)', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });

      await runWithTenant(companyAId, () =>
        UserModel.updateOne({ _id: userAId }, { $set: { isActive: false } }).exec(),
      );

      const refreshRes = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken: loginRes.body.refreshToken,
      });
      expect(refreshRes.status).toBe(403);
      expect(refreshRes.body.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('revokes refresh token on logout', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });
      const refreshToken = loginRes.body.refreshToken as string;

      const logoutRes = await request(app).post('/api/v1/auth/logout').send({
        refreshToken,
      });
      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body).toEqual({ loggedOut: true });

      const afterLogoutRefresh = await request(app).post('/api/v1/auth/refresh').send({
        refreshToken,
      });
      expect(afterLogoutRefresh.status).toBe(401);
    });
  });

  describe('Proxy trust (TRUST_PROXY_HOPS)', () => {
    it('respects X-Forwarded-For with 1 hop and ignores it with 0 hops', async () => {
      const appNoProxy = createApp({
        trustProxyHops: 0,
        mountUnguardedRoutes: (apiV1) => {
          apiV1.get('/_test/ip', (req, res) => {
            res.status(200).json({ ip: req.ip });
          });
        },
      });
      const res0 = await request(appNoProxy)
        .get('/api/v1/_test/ip')
        .set('X-Forwarded-For', '203.0.113.10');
      expect(res0.status).toBe(200);
      expect(res0.body.ip).not.toBe('203.0.113.10');

      const appOneHop = createApp({
        trustProxyHops: 1,
        mountUnguardedRoutes: (apiV1) => {
          apiV1.get('/_test/ip', (req, res) => {
            res.status(200).json({ ip: req.ip });
          });
        },
      });
      const res1 = await request(appOneHop)
        .get('/api/v1/_test/ip')
        .set('X-Forwarded-For', '203.0.113.10');
      expect(res1.status).toBe(200);
      expect(res1.body.ip).toBe('203.0.113.10');
    });
  });

  describe('Request body limit (100kb)', () => {
    it('returns 413 in standard { code, message, details } shape for JSON bodies over 100kb', async () => {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({
          email: userAEmail,
          password: 'a'.repeat(110 * 1024),
        });

      expect(res.status).toBe(413);
      expect(res.body).toEqual({
        code: 'PAYLOAD_TOO_LARGE',
        message: expect.any(String),
        details: null,
      });
      expect(res.body.stack).toBeUndefined();
    });
  });

  describe('Auth Middleware (AUTH-4), Missing Tenant Context, and Cross-Tenant Isolation', () => {
    it('throws TenantContextError when querying or creating without runWithTenant', async () => {
      await expect(UserModel.find({})).rejects.toThrow(TenantContextError);
      await expect(RefreshTokenModel.findOne({})).rejects.toThrow(TenantContextError);
      await expect(OtpCodeModel.countDocuments({})).rejects.toThrow(TenantContextError);
      await expect(
        UserModel.create({
          companyId: new mongoose.Types.ObjectId(companyAId),
          name: 'No Context',
          phone: '+919999999999',
          role: 'rep',
        }),
      ).rejects.toThrow(TenantContextError);

      await expect(
        runWithTenant(companyAId, () =>
          UserModel.aggregate([{ $match: { isActive: true } }]).exec(),
        ),
      ).resolves.toHaveLength(1);

      await expect(
        UserModel.aggregate([{ $match: { isActive: true } }]),
      ).rejects.toThrow(TenantContextError);
    });

    it('returns TENANT_CONTEXT_REQUIRED error when protected route misses tenantMiddleware', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });

      const res = await request(app)
        .get('/api/v1/_test/no-tenant-middleware')
        .set('Authorization', `Bearer ${loginRes.body.accessToken}`);

      expect(res.status).toBe(500);
      expect(res.body.code).toBe('TENANT_CONTEXT_REQUIRED');
      expect(res.body.stack).toBeUndefined();
    });

    it('rejects tokens signed with HS512 or alg none with INVALID_TOKEN', async () => {
      const hs512Token = jwt.sign(
        {
          sub: userAId,
          companyId: companyAId,
          role: 'rep',
          type: 'access',
        },
        env.JWT_ACCESS_SECRET,
        { algorithm: 'HS512', expiresIn: 900 },
      );

      const hs512Res = await request(app)
        .get('/api/v1/_test/tenant-users')
        .set('Authorization', `Bearer ${hs512Token}`);
      expect(hs512Res.status).toBe(401);
      expect(hs512Res.body.code).toBe('INVALID_TOKEN');

      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(
        JSON.stringify({
          sub: userAId,
          companyId: companyAId,
          role: 'rep',
          type: 'access',
          exp: Math.floor(Date.now() / 1000) + 900,
        }),
      ).toString('base64url');
      const noneToken = `${header}.${payload}.`;

      const noneRes = await request(app)
        .get('/api/v1/_test/tenant-users')
        .set('Authorization', `Bearer ${noneToken}`);
      expect(noneRes.status).toBe(401);
      expect(noneRes.body.code).toBe('INVALID_TOKEN');
    });

    it('immediately rejects an already-issued unexpired JWT once user is deactivated (AUTH-4)', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });
      const accessToken = loginRes.body.accessToken as string;

      // Works while active
      const activeRes = await request(app)
        .get('/api/v1/_test/tenant-users')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(activeRes.status).toBe(200);
      expect(activeRes.body.reqAuth).toEqual({
        userId: userAId,
        companyId: companyAId,
        role: 'rep',
      });

      // Deactivate user while JWT is still unexpired
      await runWithTenant(companyAId, () =>
        UserModel.updateOne({ _id: userAId }, { $set: { isActive: false } }).exec(),
      );

      const deactivatedRes = await request(app)
        .get('/api/v1/_test/tenant-users')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(deactivatedRes.status).toBe(403);
      expect(deactivatedRes.body.code).toBe('ACCOUNT_DEACTIVATED');
    });

    it('enforces cross-tenant isolation and ignores client-supplied companyId in query/body', async () => {
      const loginARes = await request(app).post('/api/v1/auth/login').send({
        email: userAEmail,
        password: userAPassword,
      });
      const tokenA = loginARes.body.accessToken as string;

      // Company A user querying Company B user ID gets 404
      const crossReadRes = await request(app)
        .get(`/api/v1/_test/tenant-users/${userBId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(crossReadRes.status).toBe(404);
      expect(crossReadRes.body.code).toBe('USER_NOT_FOUND');

      // Passing Company B companyId in query or body never leaks Company B data
      const spoofRes = await request(app)
        .post(`/api/v1/_test/tenant-users-lookup?companyId=${companyBId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ companyId: companyBId });

      expect(spoofRes.status).toBe(200);
      expect(spoofRes.body.users).toHaveLength(1);
      expect(spoofRes.body.users[0].companyId).toBe(companyAId);
      expect(spoofRes.body.users[0]._id).toBe(userAId);

      // Direct plugin test: company A context cannot update or delete company B docs
      const updateResult = await runWithTenant(companyAId, () =>
        UserModel.updateOne({ _id: userBId, companyId: companyBId }, { $set: { name: 'Hacked' } }).exec(),
      );
      expect(updateResult.matchedCount).toBe(0);

      const userBStillIntact = await runWithoutTenant('test-verify', () =>
        UserModel.findById(userBId).lean().exec(),
      );
      expect(userBStillIntact?.name).toBe('Bob Manager');
    });
  });
});
