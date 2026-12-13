import { Router, Response, NextFunction } from 'express';
import {
  requireAuth,
  requireRole,
  AuthenticatedRequest
} from '../middleware/rbac';
import { validateRequest } from '../middleware/validate';
import {
  caseIntakeSchema,
  eligibilityReviewSchema,
  jurisdictionAssignmentSchema
} from '@urimai/validation';
import {
  assessEligibility,
  CaseInput
} from '../services/eligibility';
import { prisma } from '../db/prisma';
import { Role, Prisma } from '@prisma/client';
import { JwtPayload } from '../utils/auth';

const router = Router();

const CASE_CREATORS = [
  Role.CITIZEN,
  Role.FAMILY
]

const ASSESSMENT_GENERATORS = [
  Role.PLV,
  Role.SYS_ADMIN
];

const REVIEWERS = [
  Role.PLV,
  Role.LAWYER,
  Role.SYS_ADMIN
];

// Only PLV and System Admin can view district-wide cases.
const DISTRICT_CASE_VIEWERS = [
  Role.PLV,
  Role.SYS_ADMIN
];

// Only PLV and System Admin can verify accused data.
const DATA_VERIFIERS = [
  Role.PLV,
  Role.SYS_ADMIN
];

const toJson = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

const param = (
  value: string | string[] | undefined
): string => Array.isArray(value) ? value[0] : value ?? '';

const caseScope = (
  user: JwtPayload
): Prisma.CaseWhereInput | null => {
  if (user.role === Role.SYS_ADMIN) {
    return {};
  }

  return user.districtId
    ? { districtId: user.districtId }
    : null;
};

// Lawyers must also own the case assignment.
// PLV retains district-level access; System Admin retains global access.
const reviewerCaseScope = (
  user: JwtPayload
): Prisma.CaseWhereInput | null => {
  const scope = caseScope(user);

  if (!scope) {
    return null;
  }

  if (user.role === Role.LAWYER) {
    return {
      ...scope,
      assignedLawyerId: user.userId
    };
  }

  return scope;
};

const NO_DISTRICT = {
  error: 'No district assigned to this account'
};

// Get cases belonging to the authenticated citizen/family.
router.get(
  '/me',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;

      const cases = await prisma.case.findMany({
        where: { familyId: userId },
        include: {
          assignedLawyer: {
            select: {
              id: true,
              phoneNumber: true
            }
          },
          documents: true,
          accused: {
            include: {
              offences: true
            }
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      });

      return res.json({ cases });
    } catch (error) {
      console.error('Error fetching my cases:', error);

      return res.status(500).json({
        error: 'Internal server error'
      });
    }
  }
);

// Create a new citizen/family case.
router.post(
  '/',
  requireAuth,
  requireRole(CASE_CREATORS),
  validateRequest(caseIntakeSchema),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;

      const {
        policeStation,
        firNumber,
        cnrNumber,
        chargesheetFiledOn,
        accused
      } = req.body;

      const newCase = await prisma.case.create({
        data: {
          policeStation,
          districtId: null,
          firNumber,
          cnrNumber,
          chargesheetFiledOn,
          familyId: userId,
          status: 'NEW',

          accused: accused
            ? {
                create: {
                  ...accused,
                  offences: {
                    create: accused.offences
                  }
                }
              }
            : undefined,

          events: {
            create: {
              eventType: 'CASE_CREATED',
              actorId: userId,
              details: {
                method: 'app_intake',
                jurisdictionStatus: 'PENDING'
              }
            }
          }
        },
        include: {
          accused: {
            include: {
              offences: true
            }
          }
        }
      });

      return res.status(201).json({
        case: newCase
      });
    } catch (error) {
      console.error('Error creating case:', error);

      return res.status(500).json({
        error: 'Internal server error'
      });
    }
  }
);

router.get(
  '/unassigned',
  requireAuth,
  requireRole([Role.SYS_ADMIN]),
  async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const [cases, plvAccounts] = await Promise.all([
        prisma.case.findMany({
          where: {
            districtId: null,
            status: 'NEW'
          },
          include: {
            family: {
              select: {
                id: true,
                phoneNumber: true
              }
            },
            documents: {
              select: {
                id: true,
                documentType: true,
                isVerified: true,
                uploadedAt: true
              },
              orderBy: {
                uploadedAt: 'desc'
              }
            },
            accused: {
              include: {
                offences: true
              }
            }
          },
          orderBy: {
            createdAt: 'asc'
          }
        }),
        prisma.user.findMany({
          where: {
            role: Role.PLV,
            isActive: true,
            districtId: { not: null }
          },
          select: {
            districtId: true
          },
          distinct: ['districtId'],
          orderBy: {
            districtId: 'asc'
          }
        })
      ]);

      const districts = plvAccounts
        .map((account) => account.districtId)
        .filter((districtId): districtId is string => districtId !== null);

      return res.json({ cases, districts });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  '/:id/jurisdiction',
  requireAuth,
  requireRole([Role.SYS_ADMIN]),
  validateRequest(jurisdictionAssignmentSchema),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const { districtId, verificationNote, sourceReference } = req.body;
      const configuredDistrict = await prisma.user.findFirst({
        where: {
          role: Role.PLV,
          isActive: true,
          districtId
        },
        select: {
          id: true
        }
      });

      if (!configuredDistrict) {
        return res.status(400).json({
          error: 'Unknown district'
        });
      }

      const assignment = await prisma.$transaction(async (tx) => {
        const updated = await tx.case.updateMany({
          where: {
            id: param(req.params.id),
            districtId: null,
            status: 'NEW'
          },
          data: {
            districtId,
            status: 'PENDING_VERIFICATION'
          }
        });

        if (updated.count === 0) {
          const existing = await tx.case.findUnique({
            where: { id: param(req.params.id) },
            select: { id: true }
          });

          return {
            kind: existing ? 'conflict' as const : 'not_found' as const
          };
        }

        await tx.caseEvent.create({
          data: {
            caseId: param(req.params.id),
            eventType: 'DISTRICT_ASSIGNED',
            actorId: req.user!.userId,
            details: toJson({
              districtId,
              verificationNote,
              sourceReference
            })
          }
        });

        return {
          kind: 'assigned' as const
        };
      });

      if (assignment.kind === 'not_found') {
        return res.status(404).json({
          error: 'Case not found'
        });
      }

      if (assignment.kind === 'conflict') {
        return res.status(409).json({
          error: 'Case already has a district assignment or is not awaiting jurisdiction verification'
        });
      }

      return res.json({
        message: 'Case district assigned successfully',
        case: {
          id: param(req.params.id),
          districtId,
          status: 'PENDING_VERIFICATION'
        }
      });
    } catch (error) {
      return next(error);
    }
  }
);

// District-wide case list: PLV and System Admin only.
router.get(
  '/',
  requireAuth,
  requireRole(DISTRICT_CASE_VIEWERS),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const scope = caseScope(req.user!);

      if (!scope) {
        return res.status(403).json(NO_DISTRICT);
      }

      const cases = await prisma.case.findMany({
        where: scope,
        include: {
          family: {
            select: {
              id: true,
              phoneNumber: true
            }
          },
          assignedLawyer: {
            select: {
              id: true,
              phoneNumber: true
            }
          },
          documents: {
            select: {
              id: true,
              documentType: true,
              isVerified: true,
              uploadedAt: true
            },
            orderBy: {
              uploadedAt: 'desc'
            }
          },
          accused: {
            include: {
              offences: true
            }
          },
          assessments: {
            orderBy: {
              createdAt: 'desc'
            },
            take: 1
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      });

      return res.json({ cases });
    } catch (error) {
      console.error('Error fetching district cases:', error);

      return res.status(500).json({
        error: 'Internal server error'
      });
    }
  }
);

// Run eligibility assessment.
// Lawyers can assess only their assigned cases.
router.post(
  '/:id/eligibility',
  requireAuth,
  requireRole(ASSESSMENT_GENERATORS),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const scope = reviewerCaseScope(req.user!);

      if (!scope) {
        return res.status(403).json(NO_DISTRICT);
      }

      const found = await prisma.case.findFirst({
        where: {
          id: param(req.params.id),
          ...scope
        },
        include: {
          accused: {
            include: {
              offences: true
            }
          }
        }
      });

      if (!found) {
        return res.status(404).json({
          error: 'Case not found or not assigned to this Lawyer'
        });
      }

      if (!found.accused) {
        return res.status(422).json({
          error: 'No accused details recorded for this case'
        });
      }

      const input: CaseInput = {
        chargesheetFiledOn: found.chargesheetFiledOn,
        accused: {
          custodyStartDate: found.accused.custodyStartDate,
          isFirstTimeOffender: found.accused.isFirstTimeOffender,
          otherPendingCases: found.accused.otherPendingCases,
          dataVerified: found.accused.dataVerified,
          offences: found.accused.offences.map((offence) => ({
            act: offence.act,
            section: offence.section,
            isBailable: offence.isBailable,
            maxSentenceYears: offence.maxSentenceYears,
            punishableWithDeathOrLife:
              offence.punishableWithDeathOrLife
          }))
        }
      };

      const assessment = assessEligibility(input);
      const userId = req.user!.userId;

      const saved = await prisma.$transaction(async (tx) => {
        const record = await tx.eligibilityAssessment.create({
          data: {
            caseId: found.id,
            rulesetVersion: assessment.rulesetVersion,
            overall: assessment.overall,
            result: toJson(assessment),
            inputSnapshot: toJson(input)
          }
        });

        await tx.caseEvent.create({
          data: {
            caseId: found.id,
            eventType: 'ELIGIBILITY_ASSESSED',
            actorId: userId,
            details: {
              assessmentId: record.id,
              overall: assessment.overall
            }
          }
        });

        return record;
      });

      return res.status(201).json({
        assessment: saved
      });
    } catch (error) {
      next(error);
    }
  }
);

// Confirm or override an assessment.
// Lawyers can review only assessments belonging to their assigned cases.
router.post(
  '/:id/eligibility/:assessmentId/review',
  requireAuth,
  requireRole(REVIEWERS),
  validateRequest(eligibilityReviewSchema),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const {
        decision,
        note,
        overrideOverall
      } = req.body;

      const userId = req.user!.userId;
      const scope = reviewerCaseScope(req.user!);

      if (!scope) {
        return res.status(403).json(NO_DISTRICT);
      }

      const assessment =
        await prisma.eligibilityAssessment.findFirst({
          where: {
            id: param(req.params.assessmentId),
            caseId: param(req.params.id),
            caseRecord: scope
          }
        });

      if (!assessment) {
        return res.status(404).json({
          error: 'Assessment not found or not assigned to this Lawyer'
        });
      }

      const overridden = decision === 'OVERRIDDEN';

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.eligibilityAssessment.updateMany({
          where: {
            id: assessment.id,
            reviewDecision: null
          },
          data: {
            reviewerId: userId,
            reviewDecision: decision,
            reviewedAt: new Date(),
            reviewNote: note,
            overrideOverall: overridden
              ? overrideOverall
              : null
          }
        });

        if (result.count === 0) {
          return null;
        }

        const record = await tx.eligibilityAssessment.findUnique({
          where: {
            id: assessment.id
          }
        });

        if (!record) {
          throw new Error('Updated assessment could not be retrieved');
        }

        await tx.caseEvent.create({
          data: {
            caseId: assessment.caseId,
            eventType: overridden
              ? 'AI_OVERRIDE'
              : 'ELIGIBILITY_CONFIRMED',
            actorId: userId,
            details: {
              assessmentId: assessment.id,
              aiOverall: assessment.overall,
              reviewerOverall: overridden
                ? overrideOverall
                : assessment.overall,
              note
            }
          }
        });

        return record;
      });

      if (!updated) {
        return res.status(409).json({
          error: 'Assessment already reviewed'
        });
      }

      return res.json({
        assessment: updated
      });
    } catch (error) {
      next(error);
    }
  }
);

// Accused verification is restricted to PLV and System Admin.
router.post(
  '/:id/accused/verify',
  requireAuth,
  requireRole(DATA_VERIFIERS),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const scope = caseScope(req.user!);

      if (!scope) {
        return res.status(403).json(NO_DISTRICT);
      }

      const accused = await prisma.accused.findFirst({
        where: {
          caseId: param(req.params.id),
          caseRecord: scope
        }
      });

      if (!accused) {
        return res.status(404).json({
          error: 'Accused details not found'
        });
      }

      if (accused.dataVerified) {
        return res.json({ accused });
      }

      const updated = await prisma.$transaction(async (tx) => {
        const record = await tx.accused.update({
          where: {
            id: accused.id
          },
          data: {
            dataVerified: true
          }
        });

        await tx.caseEvent.create({
          data: {
            caseId: accused.caseId,
            eventType: 'DATA_VERIFIED',
            actorId: req.user!.userId,
            details: {
              accusedId: accused.id
            }
          }
        });

        return record;
      });

      return res.json({
        accused: updated
      });
    } catch (error) {
      next(error);
    }
  }
);

// Get only cases assigned to the authenticated Lawyer.
router.get(
  '/assigned',
  requireAuth,
  requireRole([Role.LAWYER]),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const scope = reviewerCaseScope(req.user!);

      if (!scope) {
        return res.status(403).json(NO_DISTRICT);
      }

      const cases = await prisma.case.findMany({
        where: scope,
        include: {
          accused: {
            include: {
              offences: true
            }
          },
          documents: true,
          assessments: {
            orderBy: {
              createdAt: 'desc'
            },
            take: 1
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      });

      return res.json({ cases });
    } catch (error) {
      next(error);
    }
  }
);

export default router;