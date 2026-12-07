import { describe, it, expect, afterEach, jest } from '@jest/globals';

describe('Environment configuration (env.ts)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    jest.resetModules();
  });

  function loadEnvModule(): typeof import('../src/config/env') {
    let mod!: typeof import('../src/config/env');
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('../src/config/env') as typeof import('../src/config/env');
    });
    return mod;
  }

  it('throws when NODE_ENV is unset and secrets are missing', () => {
    delete process.env.NODE_ENV;
    delete process.env.JEST_WORKER_ID;
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.OTP_SECRET;

    expect(() => loadEnvModule()).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws in production and staging when secrets are missing', () => {
    delete process.env.JEST_WORKER_ID;
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.OTP_SECRET;

    process.env.NODE_ENV = 'production';
    expect(() => loadEnvModule()).toThrow(/JWT_ACCESS_SECRET/);

    process.env.NODE_ENV = 'staging';
    expect(() => loadEnvModule()).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('throws naming OTP_SECRET when JWT_ACCESS_SECRET is set but OTP_SECRET is missing', () => {
    delete process.env.JEST_WORKER_ID;
    process.env.JWT_ACCESS_SECRET = 'a-sufficiently-long-secret-value-1234';
    delete process.env.OTP_SECRET;

    process.env.NODE_ENV = 'production';
    expect(() => loadEnvModule()).toThrow(/OTP_SECRET/);

    delete process.env.NODE_ENV;
    expect(() => loadEnvModule()).toThrow(/OTP_SECRET/);
  });

  it('allows fallback secrets in development and test', () => {
    delete process.env.JEST_WORKER_ID;
    delete process.env.JWT_ACCESS_SECRET;
    delete process.env.OTP_SECRET;

    process.env.NODE_ENV = 'development';
    const devEnv = loadEnvModule();
    expect(devEnv.env.JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(16);
    expect(devEnv.env.OTP_SECRET.length).toBeGreaterThanOrEqual(16);

    process.env.NODE_ENV = 'test';
    const testEnv = loadEnvModule();
    expect(testEnv.env.JWT_ACCESS_SECRET.length).toBeGreaterThanOrEqual(16);
    expect(testEnv.env.OTP_SECRET.length).toBeGreaterThanOrEqual(16);
    expect(testEnv.env.TRUST_PROXY_HOPS).toBe(0);
  });

  it('validates TRUST_PROXY_HOPS as a non-negative integer', () => {
    process.env.NODE_ENV = 'test';
    process.env.TRUST_PROXY_HOPS = '2';
    expect(loadEnvModule().env.TRUST_PROXY_HOPS).toBe(2);

    process.env.TRUST_PROXY_HOPS = '-1';
    expect(() => loadEnvModule()).toThrow(/TRUST_PROXY_HOPS/);

    process.env.TRUST_PROXY_HOPS = 'abc';
    expect(() => loadEnvModule()).toThrow(/TRUST_PROXY_HOPS/);
  });
});
