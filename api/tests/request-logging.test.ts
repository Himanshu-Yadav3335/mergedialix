import { describe, it, expect } from '@jest/globals';
import request from 'supertest';
import { createApp } from '../src/app';
import { createLogger } from '../src/utils/logger';
import { runWithRequestId } from '../src/utils/request-context';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function captureLogger() {
  const lines: string[] = [];
  const log = createLogger({
    level: 'info',
    destination: {
      write(line: string) {
        lines.push(line);
      },
    },
  });
  const entries = (): Array<Record<string, unknown>> =>
    lines.map((line) => JSON.parse(line) as Record<string, unknown>);
  return { log, lines, entries };
}

async function waitFor(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error('timed out waiting for log output');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

describe('request ID middleware', () => {
  it('generates a UUID request ID and echoes it on 200, 401 and 404 responses', async () => {
    const app = createApp();

    const ok = await request(app).get('/health');
    const unauthorized = await request(app).get('/api/v1/users');
    const missing = await request(app).get('/definitely-not-a-route');

    expect(ok.status).toBe(200);
    expect(unauthorized.status).toBe(401);
    expect(missing.status).toBe(404);

    const ids = [ok, unauthorized, missing].map((res) => String(res.headers['x-request-id']));
    for (const id of ids) {
      expect(id).toMatch(UUID_REGEX);
    }
    expect(new Set(ids).size).toBe(3);
  });

  it('accepts a safe incoming X-Request-Id and echoes it', async () => {
    const res = await request(createApp()).get('/health').set('X-Request-Id', 'Client-Trace_123.4');

    expect(res.headers['x-request-id']).toBe('Client-Trace_123.4');
  });

  it('replaces unsafe or malformed incoming IDs with a generated UUID', async () => {
    const app = createApp();
    const unsafeValues = ['short', 'has spaces inside it', 'x'.repeat(65), 'bad!chars-here'];

    for (const value of unsafeValues) {
      const res = await request(app).get('/health').set('X-Request-Id', value);
      const echoed = String(res.headers['x-request-id']);
      expect(echoed).not.toBe(value);
      expect(echoed).toMatch(UUID_REGEX);
    }
  });

  it('exposes X-Request-Id to browsers through CORS', async () => {
    const res = await request(createApp()).get('/health').set('Origin', 'http://localhost:3000');

    expect(String(res.headers['access-control-expose-headers']).toLowerCase()).toContain(
      'x-request-id',
    );
  });
});

describe('access log', () => {
  it('logs method, path, status, duration and request ID, but never the query string', async () => {
    const { log, lines, entries } = captureLogger();
    const app = createApp({ logger: log });

    const res = await request(app)
      .get('/api/v1/users?phone=%2B919876543210')
      .set('X-Request-Id', 'trace-test-0001');
    expect(res.status).toBe(401);

    await waitFor(() => entries().some((entry) => entry.event === 'http_request'));
    const entry = entries().find((candidate) => candidate.event === 'http_request');

    expect(entry?.method).toBe('GET');
    expect(entry?.path).toBe('/api/v1/users');
    expect(entry?.status).toBe(401);
    expect(entry?.level).toBe('warn');
    expect(entry?.requestId).toBe('trace-test-0001');
    expect(typeof entry?.durationMs).toBe('number');

    const output = lines.join('');
    expect(output).not.toContain('919876543210');
    expect(output).not.toContain('phone=');
  });

  it('does not log /health or CORS preflight requests', async () => {
    const { log, entries } = captureLogger();
    const app = createApp({ logger: log });

    await request(app).get('/health');
    await request(app)
      .options('/api/v1/users')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET');
    await request(app).get('/sentinel-route');

    await waitFor(() => entries().some((entry) => entry.path === '/sentinel-route'));
    expect(entries().map((entry) => entry.path)).toEqual(['/sentinel-route']);
  });

  it('logs user and company IDs for authenticated requests and never the Authorization header', async () => {
    const { log, lines, entries } = captureLogger();
    const app = createApp({
      logger: log,
      mountUnguardedRoutes: (apiV1) => {
        apiV1.get('/test-auth', (req, res) => {
          req.auth = { userId: 'user-1', companyId: 'company-1', role: 'rep' };
          res.json({ ok: true });
        });
      },
    });

    const res = await request(app)
      .get('/api/v1/test-auth')
      .set('Authorization', 'Bearer super-secret-token-value');
    expect(res.status).toBe(200);

    await waitFor(() => entries().some((entry) => entry.event === 'http_request'));
    const entry = entries().find((candidate) => candidate.event === 'http_request');

    expect(entry?.level).toBe('info');
    expect(entry?.userId).toBe('user-1');
    expect(entry?.companyId).toBe('company-1');
    expect(lines.join('')).not.toContain('super-secret-token-value');
  });

  it('logs 5xx responses at error level without leaking the error message', async () => {
    const { log, lines, entries } = captureLogger();
    const app = createApp({
      logger: log,
      mountUnguardedRoutes: (apiV1) => {
        apiV1.get('/boom', () => {
          throw new Error('boom with secret detail');
        });
      },
    });

    const res = await request(app).get('/api/v1/boom');
    expect(res.status).toBe(500);
    expect(res.body.code).toBe('INTERNAL_SERVER_ERROR');

    await waitFor(() => entries().some((entry) => entry.event === 'http_request'));
    const entry = entries().find((candidate) => candidate.event === 'http_request');

    expect(entry?.level).toBe('error');
    expect(entry?.status).toBe(500);
    expect(lines.join('')).not.toContain('secret detail');
  });
});

describe('logger', () => {
  it('adds the request ID to every line logged inside a request context, and only there', async () => {
    const { log, entries } = captureLogger();

    runWithRequestId('ctx-request-0001', () => {
      log.info({ event: 'inside' });
    });
    await runWithRequestId('ctx-request-0002', async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 5));
      log.info({ event: 'after-await' });
    });
    log.info({ event: 'outside' });

    const byEvent = (name: string) => entries().find((entry) => entry.event === name);
    expect(byEvent('inside')?.requestId).toBe('ctx-request-0001');
    expect(byEvent('after-await')?.requestId).toBe('ctx-request-0002');
    expect(byEvent('outside')).toBeDefined();
    expect(byEvent('outside')).not.toHaveProperty('requestId');
  });

  it('redacts sensitive keys, including one level of nesting, and keeps safe fields', () => {
    const { log, lines, entries } = captureLogger();

    log.info({
      event: 'redaction-check',
      password: 'hunter2-password',
      token: 'tok-abc-123',
      otp: '654321',
      authorization: 'Bearer abc.def.ghi',
      phone: '+919876543210',
      email: 'someone@example.test',
      nested: { refreshToken: 'rt-secret-456' },
      phoneMasked: '***3210',
      userId: 'user-1',
    });

    const output = lines.join('');
    for (const secret of [
      'hunter2-password',
      'tok-abc-123',
      '654321',
      'abc.def.ghi',
      '+919876543210',
      'someone@example.test',
      'rt-secret-456',
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain('[REDACTED]');

    const entry = entries()[0];
    expect(entry?.phoneMasked).toBe('***3210');
    expect(entry?.userId).toBe('user-1');
  });

  it('writes a string level, an ISO timestamp and the service name', () => {
    const { log, entries } = captureLogger();

    log.info({ event: 'format-check' });

    const entry = entries()[0];
    expect(entry?.level).toBe('info');
    expect(entry?.service).toBe('mergedialix-api');
    expect(entry?.event).toBe('format-check');
    expect(new Date(String(entry?.time)).toISOString()).toBe(entry?.time);
  });
});