import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/db/prisma';

const authState = vi.hoisted(() => ({
  user: {
    userId: 'citizen-1',
    role: 'CITIZEN',
    districtId: null as string | null,
  },
}));

vi.mock('../src/middleware/rbac', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    req.user = { ...authState.user };
    next();
  },
  requireRole: (allowedRoles: string[]) => (
    req: any,
    res: any,
    next: any
  ) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    next();
  },
}));

import app from '../src/app';

const p = prisma as any;

const setUser = (
  userId: string,
  role: string,
  districtId: string | null = null
) => {
  authState.user = { userId, role, districtId };
};

const assignmentBody = {
  districtId: 'district-1',
  verificationNote: 'Matched the station against the official FIR record.',
  sourceReference: 'FIR 123/2026',
};

describe('jurisdiction verification workflow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUser('citizen-1', 'CITIZEN');
    p.case.findMany.mockResolvedValue([]);
    p.case.findFirst.mockResolvedValue(null);
    p.case.findUnique.mockResolvedValue(null);
    p.case.create.mockResolvedValue({ id: 'case-new' });
    p.case.updateMany.mockResolvedValue({ count: 0 });
    p.user.findFirst.mockResolvedValue(null);
    p.user.findMany.mockResolvedValue([]);
    p.caseEvent.create.mockResolvedValue({ id: 'event-1' });
  });

  it.each([
    ['CITIZEN', 'citizen-1'],
    ['FAMILY', 'family-1'],
  ])('creates a district-unassigned case for %s', async (role, userId) => {
    setUser(userId, role);
    p.case.create.mockImplementation(async ({ data }: any) => ({
      id: 'case-new',
      districtId: data.districtId,
      status: data.status,
      familyId: data.familyId,
    }));

    const response = await request(app)
      .post('/api/cases')
      .send({ policeStation: 'Central Police Station' });

    expect(response.status).toBe(201);
    expect(response.body.case).toMatchObject({
      id: 'case-new',
      districtId: null,
      status: 'NEW',
      familyId: userId,
    });
    expect(p.case.create.mock.calls[0][0].data.districtId).toBeNull();
    expect(p.case.create.mock.calls[0][0].data.events.create.eventType).toBe('CASE_CREATED');
  });

  it('rejects a client-supplied district during intake', async () => {
    const response = await request(app)
      .post('/api/cases')
      .send({
        policeStation: 'Central Police Station',
        districtId: 'district-2',
      });

    expect(response.status).toBe(400);
    expect(p.case.create).not.toHaveBeenCalled();
  });

  it('allows the owner to retrieve an unassigned case', async () => {
    setUser('family-1', 'FAMILY');
    p.case.findMany.mockResolvedValue([
      { id: 'case-unassigned', districtId: null, status: 'NEW' },
    ]);

    const response = await request(app).get('/api/cases/me');

    expect(response.status).toBe(200);
    expect(response.body.cases[0]).toMatchObject({
      id: 'case-unassigned',
      districtId: null,
    });
    expect(p.case.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { familyId: 'family-1' } })
    );
  });

  it('allows only SYS_ADMIN to view the unassigned queue', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.case.findMany.mockResolvedValue([{ id: 'case-unassigned', districtId: null }]);
    p.user.findMany.mockResolvedValue([{ districtId: 'district-1' }]);

    const response = await request(app).get('/api/cases/unassigned');

    expect(response.status).toBe(200);
    expect(response.body.cases).toHaveLength(1);
    expect(response.body.districts).toEqual(['district-1']);
    expect(p.case.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          districtId: null,
          status: 'NEW',
        },
      })
    );

    setUser('plv-1', 'PLV', 'district-1');
    const denied = await request(app).get('/api/cases/unassigned');
    expect(denied.status).toBe(403);
  });

  it('denies district assignment to non-admin users', async () => {
    setUser('plv-1', 'PLV', 'district-1');

    const response = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send(assignmentBody);

    expect(response.status).toBe(403);
    expect(p.user.findFirst).not.toHaveBeenCalled();
    expect(p.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a destination without an active PLV', async () => {
    setUser('admin-1', 'SYS_ADMIN');

    const response = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send(assignmentBody);

    expect(response.status).toBe(400);
    expect(p.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          role: 'PLV',
          isActive: true,
          districtId: 'district-1',
        },
      })
    );
    expect(p.$transaction).not.toHaveBeenCalled();
  });

  it('requires a meaningful verification note and source reference', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });

    const response = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send({
        districtId: 'district-1',
        verificationNote: 'verified',
        sourceReference: ' ',
      });

    expect(response.status).toBe(400);
    expect(p.$transaction).not.toHaveBeenCalled();
  });

  it('atomically assigns a district, advances status, and records the event', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });
    p.case.updateMany.mockResolvedValue({ count: 1 });

    const response = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send(assignmentBody);

    expect(response.status).toBe(200);
    expect(response.body.case).toEqual({
      id: 'case-unassigned',
      districtId: 'district-1',
      status: 'PENDING_VERIFICATION',
    });
    expect(p.$transaction).toHaveBeenCalledTimes(1);
    expect(p.case.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'case-unassigned',
        districtId: null,
        status: 'NEW',
      },
      data: {
        districtId: 'district-1',
        status: 'PENDING_VERIFICATION',
      },
    });
    expect(p.caseEvent.create).toHaveBeenCalledWith({
      data: {
        caseId: 'case-unassigned',
        eventType: 'DISTRICT_ASSIGNED',
        actorId: 'admin-1',
        details: {
          districtId: 'district-1',
          verificationNote: assignmentBody.verificationNote,
          sourceReference: assignmentBody.sourceReference,
        },
      },
    });
  });

  it('omits a case from the queue after successful assignment and refresh', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    let assigned = false;
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });
    p.user.findMany.mockResolvedValue([{ districtId: 'district-1' }]);
    p.case.findMany.mockImplementation(async () =>
      assigned ? [] : [{ id: 'case-unassigned', districtId: null, status: 'NEW' }]
    );
    p.case.updateMany.mockImplementation(async () => {
      assigned = true;
      return { count: 1 };
    });

    const assignment = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send(assignmentBody);
    expect(assignment.status).toBe(200);

    const refreshedQueue = await request(app).get('/api/cases/unassigned');

    expect(refreshedQueue.status).toBe(200);
    expect(refreshedQueue.body.cases).toEqual([]);
    expect(p.case.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          districtId: null,
          status: 'NEW',
        },
      })
    );
  });

  it('rejects reassignment of a case that already has a district', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });
    p.case.findUnique.mockResolvedValue({ id: 'case-assigned' });

    const response = await request(app)
      .post('/api/cases/case-assigned/jurisdiction')
      .send(assignmentBody);

    expect(response.status).toBe(409);
    expect(p.case.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'case-assigned',
        districtId: null,
        status: 'NEW',
      },
      data: {
        districtId: 'district-1',
        status: 'PENDING_VERIFICATION',
      },
    });
    expect(p.caseEvent.create).not.toHaveBeenCalled();
  });

  it('does not queue cases whose status is not eligible for assignment', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.case.findMany.mockResolvedValue([]);
    p.user.findMany.mockResolvedValue([]);

    const response = await request(app).get('/api/cases/unassigned');

    expect(response.status).toBe(200);
    expect(p.case.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          districtId: null,
          status: 'NEW',
        },
      })
    );
  });

  it('rejects assignment for an unassigned case outside NEW status', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });
    p.case.findUnique.mockResolvedValue({ id: 'case-pending-verification' });

    const response = await request(app)
      .post('/api/cases/case-pending-verification/jurisdiction')
      .send(assignmentBody);

    expect(response.status).toBe(409);
    expect(p.case.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'case-pending-verification',
        districtId: null,
        status: 'NEW',
      },
      data: {
        districtId: 'district-1',
        status: 'PENDING_VERIFICATION',
      },
    });
    expect(p.caseEvent.create).not.toHaveBeenCalled();
  });

  it('does not expose unassigned cases to district-scoped PLV or Lawyer lists', async () => {
    setUser('plv-1', 'PLV', 'district-1');

    const plvResponse = await request(app).get('/api/cases');
    expect(plvResponse.status).toBe(200);
    expect(p.case.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { districtId: 'district-1' } })
    );

    setUser('lawyer-1', 'LAWYER', 'district-1');
    const lawyerResponse = await request(app).get('/api/cases/assigned');
    expect(lawyerResponse.status).toBe(200);
    expect(p.case.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          districtId: 'district-1',
          assignedLawyerId: 'lawyer-1',
        },
      })
    );
  });

  it('does not allow a PLV to assess an unassigned case', async () => {
    setUser('plv-1', 'PLV', 'district-1');
    p.case.findFirst.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/cases/case-unassigned/eligibility');

    expect(response.status).toBe(404);
    expect(p.case.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'case-unassigned',
          districtId: 'district-1',
        },
      })
    );
  });

  it('does not allow a Lawyer to review an unassigned case', async () => {
    setUser('lawyer-1', 'LAWYER', 'district-1');
    p.eligibilityAssessment.findFirst.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/cases/case-unassigned/eligibility/assessment-1/review')
      .send({
        decision: 'CONFIRMED',
        note: 'Reviewed the assigned case record carefully.',
      });

    expect(response.status).toBe(404);
    expect(p.eligibilityAssessment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          caseRecord: {
            districtId: 'district-1',
            assignedLawyerId: 'lawyer-1',
          },
        }),
      })
    );
  });

  it('keeps assigned cases available to the matching PLV', async () => {
    setUser('admin-1', 'SYS_ADMIN');
    p.user.findFirst.mockResolvedValue({ id: 'plv-1' });
    p.case.updateMany.mockResolvedValue({ count: 1 });

    const assignment = await request(app)
      .post('/api/cases/case-unassigned/jurisdiction')
      .send(assignmentBody);
    expect(assignment.status).toBe(200);

    setUser('plv-1', 'PLV', 'district-1');
    p.case.findMany.mockResolvedValue([
      { id: 'case-unassigned', districtId: 'district-1' },
    ]);

    const response = await request(app).get('/api/cases');

    expect(response.status).toBe(200);
    expect(response.body.cases).toEqual([
      { id: 'case-unassigned', districtId: 'district-1' },
    ]);
    expect(p.case.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { districtId: 'district-1' } })
    );
  });

  it('preserves assigned Lawyer access to existing district cases', async () => {
    setUser('lawyer-1', 'LAWYER', 'district-1');
    p.case.findMany.mockResolvedValue([
      { id: 'case-existing', districtId: 'district-1', assignedLawyerId: 'lawyer-1' },
    ]);

    const response = await request(app).get('/api/cases/assigned');

    expect(response.status).toBe(200);
    expect(response.body.cases[0].id).toBe('case-existing');
    expect(p.case.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          districtId: 'district-1',
          assignedLawyerId: 'lawyer-1',
        },
      })
    );
  });
});
