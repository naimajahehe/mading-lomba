// One-off seeding script for the state-management test session.
// Runs against the isolated mongodb-memory-server instance only.
// Creates: 1 regular test user (mahasiswa), 1 admin test user, both pre-verified.
import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';

const MONGODB_URI = process.env.MONGODB_URI;

const userSchema = new mongoose.Schema({
  firstName: String,
  lastName: String,
  email: String,
  username: String,
  password: String,
  gender: String,
  role: { type: String, enum: ['mahasiswa', 'dosen', 'ukm', 'eksternal', 'admin'], default: 'mahasiswa' },
  isVerified: { type: Boolean, default: false },
  verificationCode: { type: Number, default: null },
  googleId: { type: String },
}, { timestamps: true });

const UserModel = mongoose.model('User', userSchema);

async function main() {
  await mongoose.connect(MONGODB_URI);
  await UserModel.deleteMany({ username: { $in: ['testuser1', 'testadmin1'] } });

  const passwordHash = await bcrypt.hash('TestPass123', 10);

  const regularUser = await UserModel.create({
    firstName: 'Test',
    lastName: 'User',
    email: 'test.user@campushub.test',
    username: 'testuser1',
    password: passwordHash,
    gender: 'male',
    role: 'mahasiswa',
    isVerified: true,
  });

  const adminUser = await UserModel.create({
    firstName: 'Test',
    lastName: 'Admin',
    email: 'test.admin@campushub.test',
    username: 'testadmin1',
    password: passwordHash,
    gender: 'female',
    role: 'admin',
    isVerified: true,
  });

  console.log('SEED_OK', JSON.stringify({
    regular: { id: regularUser._id.toString(), username: regularUser.username, password: 'TestPass123' },
    admin: { id: adminUser._id.toString(), username: adminUser.username, password: 'TestPass123' },
  }));

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('SEED_FAILED', err);
  process.exit(1);
});
