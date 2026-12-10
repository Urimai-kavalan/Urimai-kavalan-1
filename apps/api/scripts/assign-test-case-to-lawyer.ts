import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const lawyer = await prisma.user.findUnique({
    where: { phoneNumber: '7777777777' },
  });

  if (!lawyer || lawyer.role !== Role.LAWYER) {
    throw new Error('Lawyer account not found or role is incorrect.');
  }

  const testCase = await prisma.case.findFirst({
    where: { firNumber: 'Test-FIR-001/2026' },
  });

  if (!testCase) {
    throw new Error('Test case Test-FIR-001/2026 not found.');
  }

  await prisma.case.update({
    where: { id: testCase.id },
    data: { assignedLawyerId: lawyer.id },
  });

  console.log('Test case successfully assigned to Lawyer.');
  console.log('FIR:', testCase.firNumber);
  console.log('Lawyer:', lawyer.phoneNumber);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });