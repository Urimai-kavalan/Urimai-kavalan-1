import { vi } from 'vitest';

process.env.JWT_SECRET = 'test-secret';

vi.mock('../src/db/prisma', () => {
  const prisma: any = {
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },

    case: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },

    document: {
      create: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },

    legalSource: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },

    accused: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },

    eligibilityAssessment: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },

    caseEvent: {
      create: vi.fn(),
    },

    $disconnect: vi.fn(),
  };

  // Run transaction callbacks against the same mock client.
  prisma.$transaction = vi.fn(async (callback: any) => {
    return callback(prisma);
  });

  return { prisma };
});