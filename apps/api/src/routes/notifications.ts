import { Router, Response } from 'express';
import { prisma } from '../db/prisma';
import {
  requireAuth,
  AuthenticatedRequest,
} from '../middleware/rbac';

const router = Router();

// Get notifications for the authenticated user
router.get(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;

      const notifications = await prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      const unreadCount = await prisma.notification.count({
        where: {
          userId,
          status: 'UNREAD',
        },
      });

      return res.json({
        notifications,
        unreadCount,
      });
    } catch (error) {
      console.error('Fetch notifications error:', error);
      return res.status(500).json({
        error: 'Unable to fetch notifications',
      });
    }
  }
);

// Mark one notification as read
router.patch(
  '/:id/read',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;
      const  id  = String(req.params.id);

      const result = await prisma.notification.updateMany({
        where: {
          id,
          userId,
        },
        data: {
          status: 'READ',
        },
      });

      if (result.count === 0) {
        return res.status(404).json({
          error: 'Notification not found',
        });
      }

      return res.json({
        message: 'Notification marked as read',
      });
    } catch (error) {
      console.error('Mark notification read error:', error);
      return res.status(500).json({
        error: 'Unable to update notification',
      });
    }
  }
);

// Mark all notifications as read
router.patch(
  '/read-all',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const userId = req.user!.userId;

      const result = await prisma.notification.updateMany({
        where: {
          userId,
          status: 'UNREAD',
        },
        data: {
          status: 'READ',
        },
      });

      return res.json({
        message: 'All notifications marked as read',
        updatedCount: result.count,
      });
    } catch (error) {
      console.error('Mark all notifications read error:', error);
      return res.status(500).json({
        error: 'Unable to update notifications',
      });
    }
  }
);

export default router;