import { Request, Response, NextFunction } from 'express';
import { verifyToken, JwtPayload } from '../utils/auth';
import { Role } from '@prisma/client';
import { prisma } from '../db/prisma';

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
}

export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Unauthorized - Missing or invalid token',
    });
  }

  const token = authHeader.slice(7).trim();

  if (!token) {
    return res.status(401).json({
      error: 'Unauthorized - Missing or invalid token',
    });
  }

  let payload: JwtPayload;

  try {
    payload = verifyToken(token);
  } catch {
    return res.status(401).json({
      error: 'Unauthorized - Invalid or expired token',
    });
  }

  if (!payload.userId) {
    return res.status(401).json({
      error: 'Unauthorized - Invalid token payload',
    });
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: {
        id: true,
        role: true,
        districtId: true,
        isActive: true,
      },
    });

    if (!user || !user.isActive) {
      return res.status(401).json({
        error: 'Unauthorized - Account unavailable',
      });
    }

    // Always trust current database values, not stale JWT claims.
    req.user = {
      userId: user.id,
      role: user.role,
      districtId: user.districtId,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireRole = (allowedRoles: Role[]) => {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    if (!req.user) {
      return res.status(401).json({
        error: 'Unauthorized',
      });
    }

    if (!allowedRoles.includes(req.user.role as Role)) {
      return res.status(403).json({
        error: 'Forbidden - Insufficient permissions',
      });
    }

    return next();
  };
};