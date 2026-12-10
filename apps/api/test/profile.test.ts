import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma';
import { generateToken } from '../src/utils/auth';
import app from '../src/app';

const p = prisma as any;

const token = generateToken({
  userId: 'user-1',
  role: 'CITIZEN',
  districtId: null,
});

describe('Profile API security', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    p.user.findUnique.mockResolvedValue({
      id: 'user-1',
      role: 'CITIZEN',
      districtId: null,
      isActive: true,
    });
  });

  it('rejects district changes', async () => {
    const response = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ districtId: 'another-district' });

    expect(response.status).toBe(403);
    expect(p.user.update).not.toHaveBeenCalled();
  });

  it('rejects attempts to clear the district', async () => {
    const response = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ districtId: null });

    expect(response.status).toBe(403);
    expect(p.user.update).not.toHaveBeenCalled();
  });

  it('allows language preference updates', async () => {
    p.user.update.mockResolvedValue({
      id: 'user-1',
      role: 'CITIZEN',
      districtId: null,
      languagePref: 'en',
      isActive: true,
    });

    const response = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ languagePref: 'en' });

    expect(response.status).toBe(200);
    expect(response.body.user.languagePref).toBe('en');

    expect(p.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-1' },
        data: { languagePref: 'en' },
      })
    );
  });

  it('rejects invalid language preferences', async () => {
    const response = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ languagePref: 'fr' });

    expect(response.status).toBe(400);
    expect(p.user.update).not.toHaveBeenCalled();
  });

  it('rejects empty profile updates', async () => {
    const response = await request(app)
      .put('/api/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(400);
    expect(p.user.update).not.toHaveBeenCalled();
  });
});