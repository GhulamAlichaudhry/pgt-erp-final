// prisma/seed.js — Clean seed for fresh start
// Run: node prisma/seed.js
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database with fresh clean state...');

  // Only create users if none exist
  const userCount = await prisma.user.count();
  if (userCount === 0) {
    const hash = await bcrypt.hash('admin123', 10);
    await prisma.user.createMany({
      data: [
        { id: 'usr-001', name: 'Awais (Owner)', email: 'ceo@pgtinternational.com', passwordHash: hash, role: 'Super Admin', branch: 'SWL', phone: '0300-1210706', initials: 'AW', isActive: true },
        { id: 'usr-002', name: 'Mazhar Javeed',  email: 'mazhar@pgtinternational.com', passwordHash: hash, role: 'Manager Finance', branch: 'SWL', phone: '0300-2000001', initials: 'MJ', isActive: true },
        { id: 'usr-003', name: 'Karachi Ops', email: 'ops@pgtinternational.com', passwordHash: hash, role: 'Operations', branch: 'KHI', phone: '0300-3000001', initials: 'KO', isActive: true },
      ]
    });
    console.log('✅ 3 default users created (password: admin123)');
  } else {
    console.log(`ℹ️  ${userCount} users already exist — skipping`);
  }

  console.log('✅ Seed complete — clean state ready for real data');
}

main().catch(e => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
