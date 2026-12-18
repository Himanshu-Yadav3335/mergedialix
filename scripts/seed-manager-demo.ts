import mongoose from 'mongoose';

// Run from the repository root as a one-off staging command, never during application startup.
async function seed() {
  const uri = process.env.DEMO_MONGODB_URI;
  const password = process.env.DEMO_MANAGER_PASSWORD;
  if (!uri || !password || process.env.DEMO_CONFIRM !== 'mergedialix_manager_demo') {
    throw new Error('Missing demo configuration');
  }
  const { seedManagerDemo, managerEmail } = await import('../api/src/services/manager-demo.service.js');
  try {
    await mongoose.connect(uri, {
      dbName: 'mergedialix_manager_demo', autoCreate: false, autoIndex: false,
    });
    const db = mongoose.connection.db;
    if (!db || db.databaseName !== 'mergedialix_manager_demo' || await db.listCollections().hasNext()) {
      throw new Error('Requires an empty demo database');
    }
    for (const model of Object.values(mongoose.models)) {
      await model.createCollection();
      await model.createIndexes();
    }
    await seedManagerDemo(password);
    console.log('Demo created for ' + managerEmail);
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(() => {
  console.error('Seed stopped. Check demo-only configuration, password length and empty database requirement.');
  process.exitCode = 1;
});
