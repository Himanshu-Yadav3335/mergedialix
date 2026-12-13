import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const apiDir = path.dirname(fileURLToPath(import.meta.url));
const serverFile = path.join(apiDir, 'dist', 'server.js');

if (!process.env.MONGOMS_DOWNLOAD_DIR) {
  const candidateDirs = [
    path.resolve(apiDir, '..', 'node_modules', '.cache', 'mongodb-memory-server'),
    path.resolve(apiDir, 'node_modules', '.cache', 'mongodb-memory-server'),
  ];
  const existingDir = candidateDirs.find((dir) => fs.existsSync(dir));
  if (existingDir) {
    process.env.MONGOMS_DOWNLOAD_DIR = existingDir;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForHealth(url, child, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`server exited early with code ${child.exitCode}`);
    }
    try {
      const res = await fetch(url);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // not listening yet
    }
    await sleep(300);
  }
  throw new Error('server did not answer /health in time');
}

async function waitForOutput(output, needle, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (output.join('').includes(needle)) {
      return;
    }
    await sleep(100);
  }
  throw new Error('expected log line did not appear in server output');
}

async function main() {
  if (!fs.existsSync(serverFile)) {
    console.error('SMOKE FAILED: dist/server.js not found. Run "npm run build -w api" first.');
    return 1;
  }

  let replSet;
  let child;
  const output = [];

  try {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    const port = await getFreePort();
    const jwtSecret = crypto.randomBytes(32).toString('hex');
    const otpSecret = crypto.randomBytes(32).toString('hex');

    child = spawn(process.execPath, ['--enable-source-maps', serverFile], {
      cwd: os.tmpdir(), // so dotenv never finds a real api/.env
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
        MONGODB_URI: replSet.getUri(),
        JWT_ACCESS_SECRET: jwtSecret,
        OTP_SECRET: otpSecret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk) => output.push(String(chunk)));
    child.stderr.on('data', (chunk) => output.push(String(chunk)));

    const base = `http://127.0.0.1:${port}`;

    const health = await waitForHealth(`${base}/health`, child, 30000);
    if (health.status !== 'ok') {
      throw new Error('/health did not return status "ok"');
    }

    const guarded = await fetch(`${base}/api/v1/users`);
    if (guarded.status !== 401) {
      throw new Error(`expected 401 from /api/v1/users without a token, got ${guarded.status}`);
    }
    const generatedId = guarded.headers.get('x-request-id');
    if (!generatedId || generatedId.length < 8) {
      throw new Error('response has no X-Request-Id header');
    }

    const tracedId = 'smoke-trace-0001';
    const traced = await fetch(`${base}/api/v1/users?phone=%2B919876543210`, {
      headers: { 'X-Request-Id': tracedId },
    });
    if (traced.headers.get('x-request-id') !== tracedId) {
      throw new Error('a safe incoming X-Request-Id was not echoed back');
    }
    await waitForOutput(output, `"requestId":"${tracedId}"`, 5000);

    const logs = output.join('');
    if (!logs.includes('"event":"http_request"')) {
      throw new Error('no access log line found in server output');
    }
    for (const sensitive of [jwtSecret, otpSecret, '919876543210']) {
      if (logs.includes(sensitive)) {
        throw new Error('a sensitive value was found in the server logs');
      }
    }

    console.log(
      'SMOKE OK: built server booted, /health is ok, /api/v1/users is guarded (401), request IDs are echoed and logged, logs are clean.',
    );
    return 0;
  } catch (error) {
    console.error(`SMOKE FAILED: ${error instanceof Error ? error.message : 'unknown error'}`);
    if (output.length > 0) {
      console.error('--- server output ---');
      console.error(output.join(''));
    }
    return 1;
  } finally {
    if (child && child.exitCode === null) {
      child.kill();
    }
    if (replSet) {
      await replSet.stop();
    }
  }
}

process.exit(await main());