import { Router, Request, Response } from 'express';
import { requireAuth } from '../middleware/rbac';
import { AiService } from '../services/aiService';

const router = Router();

const SUPPORTED_LANGUAGES = ['en', 'ta'];

router.post(
  '/chat',
  requireAuth,
  async (req: Request, res: Response) => {
    try {
      const { message, language } = req.body ?? {};

      if (
        typeof message !== 'string' ||
        !message.trim()
      ) {
        return res.status(400).json({
          error: 'A valid message is required'
        });
      }

      if (message.trim().length > 2000) {
        return res.status(400).json({
          error: 'Message cannot exceed 2000 characters'
        });
      }

      if (
        language !== undefined &&
        (
          typeof language !== 'string' ||
          !SUPPORTED_LANGUAGES.includes(language)
        )
      ) {
        return res.status(400).json({
          error: 'Language must be en or ta'
        });
      }

      const response = await AiService.getLegalExplanation(
        message.trim(),
        language || 'en'
      );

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