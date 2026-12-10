import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { generateToken } from '../src/utils/auth';
import { prisma } from '../src/db/prisma';
import { Role, LegalSourceReviewStatus } from '@prisma/client';

const p = prisma as any;

describe('Legal Sources API', () => {
  const reviewerToken = generateToken({
    userId: 'reviewer-1',
    role: Role.LEGAL_REVIEWER,
    districtId: null,
  });

  const citizenToken = generateToken({
    userId: 'citizen-1',
    role: Role.CITIZEN,
    districtId: null,
  });

  const sourceId = 'legal-source-1';

  const activeReviewer = {
    id: 'reviewer-1',
    role: Role.LEGAL_REVIEWER,
    districtId: null,
    isActive: true,
  };

  const pendingSource = {
    id: sourceId,
    officialUrl: 'https://example.gov.in/legal-source',
    reviewStatus: LegalSourceReviewStatus.PENDING,
    chunks: [{ id: 'chunk-1' }],
  };

  beforeEach(() => {
    vi.clearAllMocks();

    p.user.findUnique.mockResolvedValue(activeReviewer);
  });

  it('rejects unauthenticated source listing', async () => {
    const response = await request(app)
      .get('/api/legal-sources');

    expect(response.status).toBe(401);
  });

  it('allows authenticated users to list legal sources', async () => {
    p.legalSource.findMany.mockResolvedValue([]);

    const response = await request(app)
      .get('/api/legal-sources')
      .set('Authorization', `Bearer ${citizenToken}`);

    expect(response.status).toBe(200);
    expect(response.body.sources).toEqual([]);
  });

  it('rejects unauthenticated review requests', async () => {
    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(401);
    expect(p.legalSource.updateMany).not.toHaveBeenCalled();
  });

  it('rejects users who are not legal reviewers', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'citizen-1',
      role: Role.CITIZEN,
      districtId: null,
      isActive: true,
    });

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(403);
    expect(p.legalSource.updateMany).not.toHaveBeenCalled();
  });

  it('rejects inactive legal reviewers', async () => {
    p.user.findUnique.mockResolvedValue({
      id: 'reviewer-1',
      role: Role.LEGAL_REVIEWER,
      districtId: null,
      isActive: false,
    });

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(401);
    expect(p.legalSource.updateMany).not.toHaveBeenCalled();
  });

  it('rejects invalid review decisions', async () => {
    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'PENDING' });

    expect(response.status).toBe(400);
    expect(p.legalSource.updateMany).not.toHaveBeenCalled();
  });

  it('returns 404 when the legal source does not exist', async () => {
    p.legalSource.findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(404);
    expect(p.legalSource.updateMany).not.toHaveBeenCalled();
  });

  it('allows an active legal reviewer to approve a source', async () => {
    p.legalSource.findUnique
      .mockResolvedValueOnce(pendingSource)
      .mockResolvedValueOnce({
        id: sourceId,
        title: 'Verified Legal Source',
        version: '1.0',
        verified: true,
        reviewStatus: LegalSourceReviewStatus.APPROVED,
        verifiedBy: 'reviewer-1',
        verifiedAt: new Date(),
        verificationNote: 'Source checked and approved',
      });

    p.legalSource.updateMany.mockResolvedValue({
      count: 1,
    });

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'APPROVED',
        note: 'Source checked and approved',
      });

    expect(response.status).toBe(200);
    expect(response.body.source.verified).toBe(true);
    expect(response.body.source.reviewStatus).toBe('APPROVED');

    expect(p.legalSource.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: sourceId,
          reviewStatus: LegalSourceReviewStatus.PENDING,
        },
        data: expect.objectContaining({
          verified: true,
          reviewStatus: LegalSourceReviewStatus.APPROVED,
          verifiedBy: 'reviewer-1',
          verificationNote: 'Source checked and approved',
        }),
      })
    );
  });

  it('allows an active legal reviewer to reject a source', async () => {
    p.legalSource.findUnique
      .mockResolvedValueOnce(pendingSource)
      .mockResolvedValueOnce({
        id: sourceId,
        title: 'Rejected Legal Source',
        version: '1.0',
        verified: false,
        reviewStatus: LegalSourceReviewStatus.REJECTED,
        verifiedBy: 'reviewer-1',
        verifiedAt: new Date(),
        verificationNote: 'Source requires correction',
      });

    p.legalSource.updateMany.mockResolvedValue({
      count: 1,
    });

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'REJECTED',
        note: 'Source requires correction',
      });

    expect(response.status).toBe(200);
    expect(response.body.source.verified).toBe(false);
    expect(response.body.source.reviewStatus).toBe('REJECTED');

    expect(p.legalSource.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: sourceId,
          reviewStatus: LegalSourceReviewStatus.PENDING,
        },
        data: expect.objectContaining({
          verified: false,
          reviewStatus: LegalSourceReviewStatus.REJECTED,
          verifiedBy: 'reviewer-1',
          verificationNote: 'Source requires correction',
        }),
      })
    );
  });
});