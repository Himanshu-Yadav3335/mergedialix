import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const host = '127.0.0.1';
const web = 'http://127.0.0.1:3100';
const passwordFile = '.env.manager-demo';
const secret = () => randomBytes(24).toString('base64url');
const next = require.resolve('next/dist/bin/next');

async function demo() {
  // Next.js embeds the API origin during the build. Never reuse a production build.
  const build = spawn(process.execPath, [next, 'build'], {
    cwd: resolve('web'), stdio: 'inherit', env: { ...process.env, NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4110' },
  });
  await new Promise<void>((ok, fail) => {
    build.once('error', fail);
    build.once('exit', code => code === 0 ? ok() : fail(new Error('Web build failed')));
  });
  if (!existsSync(passwordFile)) {
    writeFileSync(passwordFile, 'DEMO_MANAGER_PASSWORD=' + secret() + '\n', { mode: 0o600, flag: 'wx' });
  }
  const password = require('dotenv').config({ path: passwordFile, processEnv: {}, quiet: true })
    .parsed?.DEMO_MANAGER_PASSWORD;
  if (!password) throw new Error('Missing local demo password');
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const server = createServer();
  try {
    Object.assign(process.env, {
      NODE_ENV: 'development', JWT_ACCESS_SECRET: secret(), OTP_SECRET: secret(), LOG_LEVEL: 'silent',
      CORS_ORIGIN: web, MONGODB_URI: db.getUri(), TRUST_PROXY_HOPS: '0',
    });
    const { createApp } = await import('../api/src/app.js');
    const { seedManagerDemo, managerEmail } = await import('../api/src/services/manager-demo.service.js');
    await mongoose.connect(db.getUri());
    await Promise.all(Object.values(mongoose.models).map(model => model.init()));
    await seedManagerDemo(password);
    server.on('request', createApp());
    await new Promise<void>((ok, fail) => {
      server.once('error', fail);
      server.listen(4110, host, ok);
    });
    const browser = spawn(process.execPath, [next, 'start', '--hostname', host, '--port', '3100'], {
      cwd: resolve('web'), stdio: 'inherit',
      env: { ...process.env, NODE_ENV: 'production', NEXT_PUBLIC_API_URL: 'http://127.0.0.1:4110' },
    });
    console.log(`Open ${web}/login with ${managerEmail}. The password is in ${passwordFile}. Stop with Ctrl+C.`);
    const stop = () => { browser.kill(); };
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    await new Promise<void>((ok, fail) => {
      browser.once('error', fail);
      browser.once('exit', code => code ? fail(new Error('Web server failed')) : ok());
    });
  } finally {
    server.close();
    await mongoose.disconnect();
    await db.stop();
  }
}

demo().catch(error => {
  console.error('Demo failed. Check ports 3100/4110, dependencies and MongoDB test binary.', error.name, error.code);
  process.exitCode = 1;
});
