import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma';

// Mutable authenticated user so tests can exercise different roles.
const authState = vi.hoisted(() => ({
  user: {
    userId: 'plv-1',
    role: 'PLV',
    districtId: 'chennai-01',
  },
}));

vi.mock('../src/middleware/rbac', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    req.user = { ...authState.user };
    next();
  },

  // Enforce the roles passed by each route instead of bypassing RBAC.
  requireRole: (allowedRoles: string[]) => (
    req: any,
    res: any,
    next: any
  ) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: 'Forbidden',
      });
    }

    next();
  },
}));

import app from '../src/app';

const p = prisma as any;

const caseWithAccused = {
  id: 'case-1',
  chargesheetFiledOn: null,
  accused: {
    id: 'acc-1',
    custodyStartDate: new Date('2024-01-01T00:00:00Z'),
    isFirstTimeOffender: true,
    otherPendingCases: false,
    dataVerified: true,
    offences: [
      {
        act: 'BNS',
        section: '303(2)',
        isBailable: false,
        maxSentenceYears: 7,
        punishableWithDeathOrLife: false,
      },
    ],
  },
};

const unreviewedAssessment = {
  id: 'asm-1',
  caseId: 'case-1',
  overall: 'ELIGIBLE_NOW',
  reviewDecision: null,
};

const setUser = (
  userId: string,
  role: string,
  districtId: string | null = 'chennai-01'
) => {
  authState.user = {
    userId,
    role,
    districtId: districtId as string,
  };
};

describe('GET /api/cases/assigned', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUser('lawyer-1', 'LAWYER');
  });

  it('limits results to the authenticated Lawyer and their district', async () => {
    p.case.findMany.mockResolvedValue([{ id: 'case-1' }]);

    const res = await request(app).get('/api/cases/assigned');

    expect(res.status).toBe(200);
    expect(res.body.cases).toEqual([{ id: 'case-1' }]);
    expect(p.case.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          districtId: 'chennai-01',
          assignedLawyerId: 'lawyer-1',
        },
      })
    );
  });

  it('refuses a Lawyer without a district', async () => {
    setUser('lawyer-1', 'LAWYER', null);

    const res = await request(app).get('/api/cases/assigned');

    expect(res.status).toBe(403);
    expect(p.case.findMany).not.toHaveBeenCalled();
  });

  it('denies non-Lawyer access', async () => {
    setUser('plv-1', 'PLV');

    const res = await request(app).get('/api/cases/assigned');

    expect(res.status).toBe(403);
    expect(p.case.findMany).not.toHaveBeenCalled();
  });
});

describe('POST /api/cases/:id/eligibility', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUser('plv-1', 'PLV');
  });

  it('returns 404 when the case does not exist', async () => {
    p.case.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/cases/nope/eligibility');

    expect(res.status).toBe(404);
  });

  it('returns 422 when no accused details are recorded', async () => {
    p.case.findFirst.mockResolvedValue({
      id: 'case-1',
      accused: null,
    });

    const res = await request(app)
      .post('/api/cases/case-1/eligibility');

    expect(res.status).toBe(422);
  });

  it('stores the assessment and logs an event', async () => {
    p.case.findFirst.mockResolvedValue(caseWithAccused);

    p.eligibilityAssessment.create.mockResolvedValue({
      id: 'asm-1',
      overall: 'ELIGIBLE_SOON',
    });

    const res = await request(app)
      .post('/api/cases/case-1/eligibility');

    expect(res.status).toBe(201);
    expect(p.eligibilityAssessment.create).toHaveBeenCalledTimes(1);

    expect(
      p.caseEvent.create.mock.calls[0][0].data.eventType
    ).toBe('ELIGIBILITY_ASSESSED');
  });

  it('denies Lawyer access to assessment generation', async () => {
    setUser('lawyer-1', 'LAWYER');

    const res = await request(app)
      .post('/api/cases/case-1/eligibility');

    expect(res.status).toBe(403);
    expect(p.case.findFirst).not.toHaveBeenCalled();
    expect(p.eligibilityAssessment.create).not.toHaveBeenCalled();
  });
});

describe('POST /api/cases/:id/eligibility/:assessmentId/review', () => {
  const url = '/api/cases/case-1/eligibility/asm-1/review';

  beforeEach(() => {
    vi.clearAllMocks();
    setUser('plv-1', 'PLV');

    p.eligibilityAssessment.updateMany ??= vi.fn();
    p.eligibilityAssessment.findUnique ??= vi.fn();
  });

  it('rejects an override without a replacement result', async () => {
    const res = await request(app)
      .post(url)
      .send({
        decision: 'OVERRIDDEN',
        note: 'Disagree with the engine result',
      });

    expect(res.status).toBe(400);
  });

  it('rejects a note that is too short', async () => {
    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'ok',
      });

    expect(res.status).toBe(400);
  });

  it('returns 409 when the conditional update finds an already-reviewed assessment', async () => {
    p.eligibilityAssessment.findFirst.mockResolvedValue({
      ...unreviewedAssessment,
      reviewDecision: 'CONFIRMED',
    });

    p.eligibilityAssessment.updateMany.mockResolvedValue({
      count: 0,
    });

    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'Checked against the FIR copy',
      });

    expect(res.status).toBe(409);

    expect(
      p.eligibilityAssessment.updateMany
    ).toHaveBeenCalledWith({
      where: {
        id: 'asm-1',
        reviewDecision: null,
      },
      data: expect.objectContaining({
        reviewerId: 'plv-1',
        reviewDecision: 'CONFIRMED',
      }),
    });

    expect(p.caseEvent.create).not.toHaveBeenCalled();
  });

  it('logs an AI_OVERRIDE event when the reviewer disagrees', async () => {
    p.eligibilityAssessment.findFirst.mockResolvedValue(
      unreviewedAssessment
    );

    p.eligibilityAssessment.updateMany.mockResolvedValue({
      count: 1,
    });

    p.eligibilityAssessment.findUnique.mockResolvedValue({
      id: 'asm-1',
      reviewDecision: 'OVERRIDDEN',
    });

    const res = await request(app)
      .post(url)
      .send({
        decision: 'OVERRIDDEN',
        note: 'Second case pending, 479 does not apply',
        overrideOverall: 'NOT_ELIGIBLE',
      });

    expect(res.status).toBe(200);

    expect(
      p.eligibilityAssessment.updateMany
    ).toHaveBeenCalledTimes(1);

    const event = p.caseEvent.create.mock.calls[0][0].data;

    expect(event.eventType).toBe('AI_OVERRIDE');
    expect(event.details.aiOverall).toBe('ELIGIBLE_NOW');
    expect(event.details.reviewerOverall).toBe('NOT_ELIGIBLE');
  });

  it('logs ELIGIBILITY_CONFIRMED when the reviewer agrees', async () => {
    p.eligibilityAssessment.findFirst.mockResolvedValue(
      unreviewedAssessment
    );

    p.eligibilityAssessment.updateMany.mockResolvedValue({
      count: 1,
    });

    p.eligibilityAssessment.findUnique.mockResolvedValue({
      id: 'asm-1',
      reviewDecision: 'CONFIRMED',
    });

    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'Verified against remand order',
      });

    expect(res.status).toBe(200);

    expect(
      p.caseEvent.create.mock.calls[0][0].data.eventType
    ).toBe('ELIGIBILITY_CONFIRMED');
  });

  it('rejects a second review when another reviewer wins the conditional update', async () => {
    p.eligibilityAssessment.findFirst.mockResolvedValue(
      unreviewedAssessment
    );

    p.eligibilityAssessment.updateMany.mockResolvedValue({
      count: 0,
    });

    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'Verified against the remand order',
      });

    expect(res.status).toBe(409);
    expect(p.caseEvent.create).not.toHaveBeenCalled();
  });

  it('allows a Lawyer to review an assessment for an assigned case', async () => {
    setUser('lawyer-1', 'LAWYER');

    p.eligibilityAssessment.findFirst.mockResolvedValue(
      unreviewedAssessment
    );

    p.eligibilityAssessment.updateMany.mockResolvedValue({
      count: 1,
    });

    p.eligibilityAssessment.findUnique.mockResolvedValue({
      id: 'asm-1',
      reviewDecision: 'CONFIRMED',
    });

    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'Reviewed the assigned case documents',
      });

    expect(res.status).toBe(200);

    expect(p.eligibilityAssessment.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'asm-1',
        caseId: 'case-1',
        caseRecord: {
          districtId: 'chennai-01',
          assignedLawyerId: 'lawyer-1',
        },
      },
    });
    expect(
      p.eligibilityAssessment.updateMany
    ).toHaveBeenCalledTimes(1);
  });

  it('denies a Lawyer access to another Lawyer case assessment', async () => {
    setUser('lawyer-2', 'LAWYER');

    // The route's ownership-scoped lookup must not find this assessment.
    p.eligibilityAssessment.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post(url)
      .send({
        decision: 'CONFIRMED',
        note: 'Reviewed the assigned case documents',
      });

    expect(res.status).toBe(404);
    expect(p.eligibilityAssessment.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'asm-1',
        caseId: 'case-1',
        caseRecord: {
          districtId: 'chennai-01',
          assignedLawyerId: 'lawyer-2',
        },
      },
    });
    expect(p.eligibilityAssessment.updateMany).not.toHaveBeenCalled();
    expect(p.caseEvent.create).not.toHaveBeenCalled();
  });
});

describe('POST /api/cases/:id/accused/verify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUser('plv-1', 'PLV');
  });

  it('returns 404 when there is no accused record', async () => {
    p.accused.findFirst.mockResolvedValue(null);

    const res = await request(app)
      .post('/api/cases/case-1/accused/verify');

    expect(res.status).toBe(404);
  });

  it('marks the data verified and logs an event', async () => {
    p.accused.findFirst.mockResolvedValue({
      id: 'acc-1',
      caseId: 'case-1',
      dataVerified: false,
    });

    p.accused.update.mockResolvedValue({
      id: 'acc-1',
      dataVerified: true,
    });

    const res = await request(app)
      .post('/api/cases/case-1/accused/verify');

    expect(res.status).toBe(200);

    expect(
      p.caseEvent.create.mock.calls[0][0].data.eventType
    ).toBe('DATA_VERIFIED');
  });

  it('denies Lawyer permission to verify accused details', async () => {
    setUser('lawyer-1', 'LAWYER');

    const res = await request(app)
      .post('/api/cases/case-1/accused/verify');

    expect(res.status).toBe(403);
    expect(p.accused.findFirst).not.toHaveBeenCalled();
    expect(p.accused.update).not.toHaveBeenCalled();
  });
});