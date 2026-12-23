// Restore a backup into a NEW, EMPTY database:
//   DATABASE_URL=... RESTORE_PASSWORD=... node scripts/restore.js PGT_ERP_Backup_2026-12-23.json.gz
// Every user signs in with RESTORE_PASSWORD afterwards and should then get a new password.
import 'dotenv/config';
import { readFileSync } from 'fs';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { restoreBackup, unpackBackup } from '../lib/backup.js';

const [file] = process.argv.slice(2);
const password = process.env.RESTORE_PASSWORD || '';
if (!file || password.length < 10) {
  console.error('Usage: RESTORE_PASSWORD=<10+ characters> node scripts/restore.js <backup file>');
  process.exit(1);
}
const prisma = new PrismaClient();
try {
  const counts = await restoreBackup(prisma, unpackBackup(readFileSync(file)), { passwordHash: await bcrypt.hash(password, 10) });
  console.log('Restored:', counts);
} catch (err) {
  console.error('Restore stopped:', err.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
