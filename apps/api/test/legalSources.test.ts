import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { generateToken } from '../src/utils/auth';
import { prisma } from '../src/db/prisma';
import { Role, LegalSourceReviewStatus } from '@prisma/client';

describe('Legal Sources API', () => {
  const reviewerToken = generateToken({
    userId: 'reviewer-1',
    role: Role.LEGAL_REVIEWER
  } as any);

  const citizenToken = generateToken({
    userId: 'citizen-1',
    role: Role.CITIZEN
  } as any);

  const sourceId = 'legal-source-1';

  const activeReviewer = {
    role: Role.LEGAL_REVIEWER,
    isActive: true
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated source listing', async () => {
    const response = await request(app)
      .get('/api/legal-sources');

    expect(response.status).toBe(401);
  });

  it('allows authenticated users to list legal sources', async () => {
    vi.mocked(prisma.legalSource.findMany).mockResolvedValue([] as any);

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
    expect(prisma.legalSource.update).not.toHaveBeenCalled();
  });

  it('rejects users who are not legal reviewers', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      role: Role.CITIZEN,
      isActive: true
    } as any);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${citizenToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(403);
    expect(prisma.legalSource.update).not.toHaveBeenCalled();
  });

  it('rejects inactive legal reviewers', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      role: Role.LEGAL_REVIEWER,
      isActive: false
    } as any);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(403);
    expect(prisma.legalSource.update).not.toHaveBeenCalled();
  });

  it('rejects invalid review decisions', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(
      activeReviewer as any
    );

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'PENDING' });

    expect(response.status).toBe(400);
    expect(prisma.legalSource.update).not.toHaveBeenCalled();
  });

  it('returns 404 when the legal source does not exist', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(
      activeReviewer as any
    );

    vi.mocked(prisma.legalSource.findUnique).mockResolvedValue(null);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({ decision: 'APPROVED' });

    expect(response.status).toBe(404);
    expect(prisma.legalSource.update).not.toHaveBeenCalled();
  });

  it('allows an active legal reviewer to approve a source', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(
      activeReviewer as any
    );

   vi.mocked(prisma.legalSource.findUnique).mockResolvedValue({
  id: sourceId,
  officialUrl: 'https://example.gov.in/legal-source',
  chunks: [{ id: 'chunk-1' }]
} as any);

    vi.mocked(prisma.legalSource.update).mockResolvedValue({
      id: sourceId,
      title: 'Verified Legal Source',
      version: '1.0',
      verified: true,
      reviewStatus: LegalSourceReviewStatus.APPROVED,
      verifiedBy: 'reviewer-1',
      verifiedAt: new Date(),
      verificationNote: 'Source checked and approved'
    } as any);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'APPROVED',
        note: 'Source checked and approved'
      });

    expect(response.status).toBe(200);
    expect(response.body.source.verified).toBe(true);
    expect(response.body.source.reviewStatus).toBe('APPROVED');

    expect(prisma.legalSource.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: sourceId },
        data: expect.objectContaining({
          verified: true,
          reviewStatus: LegalSourceReviewStatus.APPROVED,
          verifiedBy: 'reviewer-1',
          verificationNote: 'Source checked and approved'
        })
      })
    );
  });

  it('allows an active legal reviewer to reject a source', async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(
      activeReviewer as any
    );

    vi.mocked(prisma.legalSource.findUnique).mockResolvedValue({
      id: sourceId
    } as any);

    vi.mocked(prisma.legalSource.update).mockResolvedValue({
      id: sourceId,
      title: 'Rejected Legal Source',
      version: '1.0',
      verified: false,
      reviewStatus: LegalSourceReviewStatus.REJECTED,
      verifiedBy: 'reviewer-1',
      verifiedAt: new Date(),
      verificationNote: 'Source requires correction'
    } as any);

    const response = await request(app)
      .post(`/api/legal-sources/${sourceId}/review`)
      .set('Authorization', `Bearer ${reviewerToken}`)
      .send({
        decision: 'REJECTED',
        note: 'Source requires correction'
      });

    expect(response.status).toBe(200);
    expect(response.body.source.verified).toBe(false);
    expect(response.body.source.reviewStatus).toBe('REJECTED');

    expect(prisma.legalSource.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: sourceId },
        data: expect.objectContaining({
          verified: false,
          reviewStatus: LegalSourceReviewStatus.REJECTED,
          verifiedBy: 'reviewer-1',
          verificationNote: 'Source requires correction'
        })
      })
    );
  });
});
