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

  it('defaults PORT to 4000 when it is unset or blank', () => {
    process.env.NODE_ENV = 'test';

    delete process.env.PORT;
    expect(loadEnvModule().env.PORT).toBe(4000);

    process.env.PORT = '';
    expect(loadEnvModule().env.PORT).toBe(4000);

    process.env.PORT = '   ';
    expect(loadEnvModule().env.PORT).toBe(4000);
  });

  it('accepts a valid PORT from 1 to 65535 and trims whitespace', () => {
    process.env.NODE_ENV = 'test';

    process.env.PORT = '8080';
    expect(loadEnvModule().env.PORT).toBe(8080);

    process.env.PORT = ' 3001 ';
    expect(loadEnvModule().env.PORT).toBe(3001);

    process.env.PORT = '1';
    expect(loadEnvModule().env.PORT).toBe(1);

    process.env.PORT = '65535';
    expect(loadEnvModule().env.PORT).toBe(65535);
  });

  it('rejects an invalid PORT with an error that names PORT but not its value', () => {
    process.env.NODE_ENV = 'test';

    for (const bad of ['0', '65536', '99999', '-1', 'abc', '3000abc', '80.5', '1e3']) {
      process.env.PORT = bad;
      expect(() => loadEnvModule()).toThrow(/PORT/);
    }

    process.env.PORT = 'secret-looking-value';
    expect(() => loadEnvModule()).not.toThrow(/secret-looking-value/);
  });
});