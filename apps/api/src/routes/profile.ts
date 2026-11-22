import { Router, Response } from 'express';
import { prisma } from '../db/prisma';
import {
  requireAuth,
  AuthenticatedRequest
} from '../middleware/rbac';

const router = Router();

// Get authenticated user's profile
router.get(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.userId },
        select: {
          id: true,
          phoneNumber: true,
          role: true,
          districtId: true,
          languagePref: true,
          isActive: true,
          createdAt: true,
          updatedAt: true
        }
      });

      if (!user || !user.isActive) {
        return res.status(404).json({
          error: 'User profile not found'
        });
      }

      return res.json({ user });
    } catch (error) {
      console.error('Get profile error:', error);
      return res.status(500).json({
        error: 'Unable to retrieve profile'
      });
    }
  }
);

// Update editable profile preferences
router.put(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { districtId, languagePref } = req.body;

      if (
        districtId === undefined &&
        languagePref === undefined
      ) {
        return res.status(400).json({
          error: 'No profile fields provided'
        });
      }

      if (
        districtId !== undefined &&
        districtId !== null &&
        (typeof districtId !== 'string' || !districtId.trim())
      ) {
        return res.status(400).json({
          error: 'Invalid district ID'
        });
      }

      if (
        languagePref !== undefined &&
        !['ta', 'en'].includes(languagePref)
      ) {
        return res.status(400).json({
          error: 'Language must be ta or en'
        });
      }

      const data: {
        districtId?: string | null;
        languagePref?: string;
      } = {};

      if (districtId !== undefined) {
        data.districtId = districtId?.trim() || null;
      }

      if (languagePref !== undefined) {
        data.languagePref = languagePref;
      }

      const user = await prisma.user.update({
        where: { id: req.user!.userId },
        data,
        select: {
          id: true,
          phoneNumber: true,
          role: true,
          districtId: true,
          languagePref: true,
          isActive: true,
          createdAt: true,
          updatedAt: true
        }
      });

      return res.json({
        message: 'Profile updated successfully',
        user
      });
    } catch (error) {
      console.error('Update profile error:', error);
      return res.status(500).json({
        error: 'Unable to update profile'
      });
    }
  }
);

export default router;