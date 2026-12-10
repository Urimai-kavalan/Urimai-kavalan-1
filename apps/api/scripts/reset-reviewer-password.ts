import { PrismaClient, Role } from '@prisma/client';
import bcrypt from 'bcrypt';
import * as readline from 'readline/promises';
import { stdin, stdout } from 'process';

const prisma = new PrismaClient();

async function main() {
  const rl = readline.createInterface({
    input: stdin,
    output: stdout,
  });

  try {
    const phoneNumber = (
      await rl.question('Existing Legal Reviewer phone number: ')
    ).trim();

    if (!/^\d{10,15}$/.test(phoneNumber)) {
      throw new Error('Enter a valid phone number (10–15 digits).');
    }

    const reviewer = await prisma.user.findUnique({
      where: { phoneNumber },
    });

    if (!reviewer) {
      throw new Error('No account found with this phone number.');
    }

    if (reviewer.role !== Role.LEGAL_REVIEWER) {
      throw new Error(
        'This account is not a Legal Reviewer. No changes made.'
      );
    }

    const password = await rl.question('Enter new password (minimum 12 characters): ');
    const confirmPassword = await rl.question('Confirm new password: ');

    if (password.length < 12) {
      throw new Error('Password must contain at least 12 characters.');
    }

    if (password !== confirmPassword) {
      throw new Error('Passwords do not match.');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const updated = await prisma.user.update({
      where: { id: reviewer.id },
      data: { passwordHash },
      select: {
        id: true,
        phoneNumber: true,
        role: true,
        isActive: true,
      },
    });

    console.log('\nLegal Reviewer password updated successfully!');
    console.log('Existing account:', updated);
    console.log('Account ID and phone number remain unchanged.');
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('\nPassword reset failed:', error.message);
  process.exitCode = 1;
});