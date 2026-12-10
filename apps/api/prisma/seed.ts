import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run demo seed in production (NODE_ENV=production).');
  process.exit(1);
}

if (process.env.ALLOW_DEMO_SEED !== 'true') {
  console.error('Refusing to run demo seed: set ALLOW_DEMO_SEED=true to seed development demo accounts.');
  process.exit(1);
}

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database with synthetic/demo data...');

  const hashedPassword = await bcrypt.hash('password123', 12);

  // Upsert Admin
  const admin = await prisma.user.upsert({
    where: { phoneNumber: '9999999999' },
    update: {},
    create: {
      phoneNumber: '9999999999',
      passwordHash: hashedPassword,
      role: Role.SYS_ADMIN,
    },
  });

  // Upsert Citizen
  const citizen = await prisma.user.upsert({
    where: { phoneNumber: '9876543210' },
    update: {},
    create: {
      phoneNumber: '9876543210',
      passwordHash: hashedPassword,
      role: Role.CITIZEN,
    },
  });

  // Upsert PLV
  const plv = await prisma.user.upsert({
    where: { phoneNumber: '8888888888' },
    update: {},
    create: {
      phoneNumber: '8888888888',
      passwordHash: hashedPassword,
      role: Role.PLV,
      districtId: 'chennai-01',
    },
  });

  // Upsert Lawyer
  const lawyer = await prisma.user.upsert({
    where: { phoneNumber: '7777777777' },
    update: {},
    create: {
      phoneNumber: '7777777777',
      passwordHash: hashedPassword,
      role: Role.LAWYER,
      districtId: 'chennai-01',
    },
  });

  console.log('Synthetic users created successfully.');
  console.log('Admin:', admin.phoneNumber);
  console.log('Citizen:', citizen.phoneNumber);
  console.log('PLV:', plv.phoneNumber);
  console.log('Lawyer:', lawyer.phoneNumber);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
