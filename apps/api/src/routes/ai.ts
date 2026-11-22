import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/rbac';
import { AiService } from '../services/aiService';

const router = Router();

router.post(
  '/chat',
  requireAuth,
  async (req: Request, res: Response) => {
    console.log('[AI ROUTE] POST /chat reached');

    try {
      const { message, language } = req.body;

      console.log('[AI ROUTE] Message received:', message);

      if (!message || typeof message !== 'string') {
        return res.status(400).json({
          error: 'Message is required'
        });
      }

      console.log('[AI ROUTE] Calling AiService');

      const response = await AiService.getLegalExplanation(
        message,
        language || 'en'
      );

      console.log('[AI ROUTE] AiService completed');

      return res.json({ response });
    } catch (error) {
      console.error('[AI ROUTE ERROR]', error);

      return res.status(500).json({
        error: 'Failed to process AI request'
      });
    }
  }
);

export default router;