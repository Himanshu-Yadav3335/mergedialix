import { describe, it, expect, afterEach, jest } from '@jest/globals';

describe('LOG_LEVEL (env.ts)', () => {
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

  it('defaults to silent under test and to info otherwise', () => {
    delete process.env.LOG_LEVEL;

    process.env.NODE_ENV = 'test';
    expect(loadEnvModule().env.LOG_LEVEL).toBe('silent');

    delete process.env.JEST_WORKER_ID;
    process.env.NODE_ENV = 'development';
    expect(loadEnvModule().env.LOG_LEVEL).toBe('info');
  });

  it('accepts valid levels case-insensitively and trims whitespace', () => {
    process.env.NODE_ENV = 'test';

    process.env.LOG_LEVEL = 'DEBUG';
    expect(loadEnvModule().env.LOG_LEVEL).toBe('debug');

    process.env.LOG_LEVEL = ' warn ';
    expect(loadEnvModule().env.LOG_LEVEL).toBe('warn');

    process.env.LOG_LEVEL = 'silent';
    expect(loadEnvModule().env.LOG_LEVEL).toBe('silent');
  });

  it('rejects an unknown level with an error that names LOG_LEVEL', () => {
    process.env.NODE_ENV = 'test';

    for (const bad of ['verbose', 'loud', '5']) {
      process.env.LOG_LEVEL = bad;
      expect(() => loadEnvModule()).toThrow(/LOG_LEVEL/);
    }
  });
});