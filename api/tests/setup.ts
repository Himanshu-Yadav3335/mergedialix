import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { beforeAll, afterAll, afterEach } from '@jest/globals';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

if (!process.env.MONGOMS_DOWNLOAD_DIR) {
  const candidateDirs = [
    path.resolve(process.cwd(), '..', 'node_modules', '.cache', 'mongodb-memory-server'),
    path.resolve(process.cwd(), 'node_modules', '.cache', 'mongodb-memory-server'),
  ];
  const existingDir = candidateDirs.find((dir) => fs.existsSync(dir));
  if (existingDir) {
    process.env.MONGOMS_DOWNLOAD_DIR = existingDir;
  }
}

let replSet: MongoMemoryReplSet | undefined;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  mongoose.set('strictQuery', true);
  await mongoose.connect(replSet.getUri(), {
    // Tests only. Workaround for MongoDB Node driver >= 7.6 under Jest (NODE-7832): without an
    // explicit OS adapter the client metadata fails to build and the server rejects the handshake
    // with "Missing required sub-document 'driver'". Remove once the driver fixes it.
    runtimeAdapters: { os },
  });
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.syncIndexes()),
  );
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const collection of Object.values(collections)) {
    await collection.deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  if (replSet) {
    await replSet.stop();
  }
});