// One-off script for the state-management test session.
// Boots an in-memory MongoDB on port 27018 (NOT 27017 — a real local MongoDB
// Windows service already owns that port with real project data). The backend
// is pointed here via a MONGODB_URI env override at process launch, never by
// editing .env, so it stays fully isolated from the real database.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongod = await MongoMemoryServer.create({
  instance: {
    port: 27018,
    dbName: 'web-dan-database-test',
  },
});

console.log('MONGO_MEMORY_SERVER_READY', mongod.getUri());

process.on('SIGINT', async () => {
  await mongod.stop();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await mongod.stop();
  process.exit(0);
});
