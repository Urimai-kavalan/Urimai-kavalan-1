import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import 'dotenv/config';
import * as readline from 'readline/promises';
import { stdin, stdout } from 'process';

const prisma = new PrismaClient();

async function main() {
  const rl = readline.createInterface({ input: stdin, output: stdout });

  try {
    const phoneNumber = (await rl.question('Reviewer phone number: ')).trim();
    const password = await rl.question('Reviewer password: ');

    if (!/^\d{10,15}$/.test(phoneNumber)) {
      throw new Error('Enter a valid phone number (10–15 digits).');
    }

    if (password.length < 12) {
      throw new Error('Use a password of at least 12 characters.');
    }

    const existing = await prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (existing) {
      throw new Error('This phone number already exists. No account was changed.');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const reviewer = await prisma.user.create({
      data: {
        phoneNumber,
        passwordHash,
        role: Role.LEGAL_REVIEWER,
        isActive: true,
      },
      select: {
        id: true,
        phoneNumber: true,
        role: true,
        isActive: true,
      },
    });

    console.log('Reviewer account created:', reviewer);
  } finally {
    rl.close();
  }
}

main()
  .catch((error) => {
    console.error('Reviewer setup failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });