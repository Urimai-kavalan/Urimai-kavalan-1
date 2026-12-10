import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { Role } from '@prisma/client';
import { prisma } from '../src/db/prisma';
import { generateToken } from '../src/utils/auth';
import { requireAuth, requireRole } from '../src/middleware/rbac';

const p = prisma as any;

const createApp = () => {
  const app = express();

  app.get(
    '/protected',
    requireAuth,
    requireRole([Role.PLV]),
    (req: any, res) => {
      res.json({ user: req.user });
    }
  );

  return app;
};

describe('Live database authentication', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const token = (
  role: string = 'CITIZEN',
  districtId: string | null = null
) =>
    generateToken({
      userId: 'user-1',
      role,
      districtId,
    });

  it('rejects a deleted account', async () => {
    p.user.findUnique.mockResolvedValue(null);

    const response = await request(createApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token()}`);

    expect(response.status).toBe(401);
  });

  it('rejects an inactive account', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'PLV',
      districtId: 'chennai-01',
      isActive: false,
    });

    const response = await request(createApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token()}`);

    expect(response.status).toBe(401);
  });

  it('uses the current database role instead of the JWT role', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'PLV',
      districtId: 'chennai-01',
      isActive: true,
    });

    // JWT says CITIZEN, database says PLV.
    const response = await request(createApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token('CITIZEN')}`);

    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('PLV');
  });

  it('uses the current database district instead of the JWT district', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'PLV',
      districtId: 'chennai-01',
      isActive: true,
    });

    const response = await request(createApp())
      .get('/protected')
      .set(
        'Authorization',
        `Bearer ${token('PLV', 'another-district')}`
      );

    expect(response.status).toBe(200);
    expect(response.body.user.districtId).toBe('chennai-01');
  });

  it('rejects a user whose current database role is not permitted', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'CITIZEN',
      districtId: 'chennai-01',
      isActive: true,
    });

    const response = await request(createApp())
      .get('/protected')
      .set('Authorization', `Bearer ${token('PLV')}`);

    expect(response.status).toBe(403);
  });

  it('rejects requests without a token', async () => {
    const response = await request(createApp()).get('/protected');

    expect(response.status).toBe(401);
    expect(p.user.findUnique).not.toHaveBeenCalled();
  });
});