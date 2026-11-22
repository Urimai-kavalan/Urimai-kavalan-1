import { Response, NextFunction } from 'express';
import { Role } from '@prisma/client';
import { AuthenticatedRequest } from './rbac';
import { prisma } from '../db/prisma';

export const requireActiveLegalReviewer = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    if (!req.user?.userId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: {
        role: true,
        isActive: true
      }
    });

    if (!user || !user.isActive) {
      return res.status(403).json({
        error: 'Account is inactive or unavailable'
      });
    }

    if (user.role !== Role.LEGAL_REVIEWER) {
      return res.status(403).json({
        error: 'Only active legal reviewers can approve sources'
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
};