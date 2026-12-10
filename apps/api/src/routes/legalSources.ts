import { Router, Response } from 'express';
import multer from 'multer';
import path from 'path';
import pdf = require('pdf-parse/lib/pdf-parse');
import { Role, LegalSourceReviewStatus } from '@prisma/client';

import {
  requireAuth,
  AuthenticatedRequest
} from '../middleware/rbac';

import {
  requireActiveLegalReviewer
} from '../middleware/legalReviewer';

import { prisma } from '../db/prisma';
import { RagService } from '../services/ragService';

const router = Router();

const pdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const extension = path.extname(file.originalname).toLowerCase();

    if (
      extension !== '.pdf' ||
      file.mimetype !== 'application/pdf'
    ) {
      return cb(new Error('Only PDF files are allowed'));
    }

    cb(null, true);
  }
});

const parseOptionalDate = (
  value: unknown
): Date | undefined | null => {
  if (value === undefined || value === '') {
    return undefined;
  }

  if (typeof value !== 'string') {
    return null;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
};

// Register a legal PDF and extract its text.
// Only active legal reviewers can upload sources.
router.post(
  '/ingest',
  requireAuth,
  requireActiveLegalReviewer,
  pdfUpload.single('file'),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          error: 'A PDF file is required'
        });
      }

      // Verify the actual PDF signature.
      if (
        file.buffer.length < 5 ||
        file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-'
      ) {
        return res.status(400).json({
          error: 'Uploaded file is not a valid PDF'
        });
      }

      const {
        title,
        authority,
        actName,
        jurisdiction,
        officialUrl,
        language,
        effectiveFrom,
        effectiveTo
      } = req.body;

      if (
        typeof title !== 'string' ||
        !title.trim() ||
        typeof authority !== 'string' ||
        !authority.trim()
      ) {
        return res.status(400).json({
          error: 'Source title and authority are required'
        });
      }

      if (
        title.length > 300 ||
        authority.length > 200 ||
        (actName && (
          typeof actName !== 'string' ||
          actName.length > 300
        )) ||
        (jurisdiction && (
          typeof jurisdiction !== 'string' ||
          jurisdiction.length > 150
        )) ||
        (language && (
          typeof language !== 'string' ||
          language.length > 30
        ))
      ) {
        return res.status(400).json({
          error: 'One or more metadata fields are invalid or too long'
        });
      }

      if (officialUrl) {
        if (typeof officialUrl !== 'string') {
          return res.status(400).json({
            error: 'Official URL must be a valid URL'
          });
        }

        try {
          const parsedUrl = new URL(officialUrl);

          if (
            parsedUrl.protocol !== 'https:' &&
            parsedUrl.protocol !== 'http:'
          ) {
            throw new Error('Unsupported URL protocol');
          }
        } catch {
          return res.status(400).json({
            error: 'Official URL must be a valid HTTP or HTTPS URL'
          });
        }
      }

      const fromDate = parseOptionalDate(effectiveFrom);
      const toDate = parseOptionalDate(effectiveTo);

      if (fromDate === null || toDate === null) {
        return res.status(400).json({
          error: 'Effective dates must be valid dates'
        });
      }

      if (
        fromDate &&
        toDate &&
        fromDate > toDate
      ) {
        return res.status(400).json({
          error: 'Effective end date cannot be before start date'
        });
      }

      // Extract searchable text from the PDF.
      const parsedPdf = await pdf(file.buffer);
      const extractedText = parsedPdf.text?.trim();

      if (!extractedText || extractedText.length < 50) {
        return res.status(400).json({
          error: 'No usable text found. Scanned PDFs require OCR before ingestion.'
        });
      }

      // Store the source and its embedded chunks.
      // New sources remain pending and unverified.
      await RagService.ingestDocument(extractedText, {
        title: title.trim(),
        authority: authority.trim(),
        actName: typeof actName === 'string'
          ? actName.trim() || undefined
          : undefined,
        jurisdiction: typeof jurisdiction === 'string'
          ? jurisdiction.trim() || 'India'
          : 'India',
        officialUrl: typeof officialUrl === 'string'
          ? officialUrl.trim() || undefined
          : undefined,
        language: typeof language === 'string'
          ? language.trim() || 'en'
          : 'en',
        effectiveFrom: fromDate,
        effectiveTo: toDate
      });

      return res.status(201).json({
        message: 'Legal PDF ingested successfully. It is pending reviewer approval.',
        reviewStatus: LegalSourceReviewStatus.PENDING,
        extractedCharacters: extractedText.length
      });
    } catch (error) {
      console.error('[Legal Source Ingestion Error]', error);

      return res.status(500).json({
        error: 'Unable to ingest legal PDF'
      });
    }
  }
);

// List legal sources.
// Extracted chunks are visible only to authenticated, active legal reviewers.
// requireAuth reloads the current user and rejects inactive accounts.
router.get(
  '/',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const isLegalReviewer =
        req.user?.role === Role.LEGAL_REVIEWER;

      const sources = await prisma.legalSource.findMany({
        orderBy: {
          createdAt: 'desc'
        },
        select: {
          id: true,
          title: true,
          authority: true,
          actName: true,
          jurisdiction: true,
          officialUrl: true,
          language: true,
          effectiveFrom: true,
          effectiveTo: true,
          version: true,
          verified: true,
          reviewStatus: true,
          verifiedAt: true,
          verificationNote: true,
          createdAt: true,
          updatedAt: true,

          reviewer: {
            select: {
              id: true
            }
          },

          ...(isLegalReviewer
            ? {
                chunks: {
                  orderBy: {
                    chunkIndex: 'asc' as const
                  },
                  select: {
                    id: true,
                    chunkIndex: true,
                    content: true
                  }
                }
              }
            : {})
        }
      });

      return res.json({ sources });
    } catch (error) {
      console.error('[Legal Sources List Error]', error);

      return res.status(500).json({
        error: 'Unable to retrieve legal sources'
      });
    }
  }
);

// Approve or reject a registered legal source.
// Only active legal reviewers can perform this action.
router.post(
  '/:id/review',
  requireAuth,
  requireActiveLegalReviewer,
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { id } = req.params;
      const { decision, note } = req.body;

      if (!id || typeof id !== 'string') {
        return res.status(400).json({
          error: 'Valid source ID is required'
        });
      }

      if (
        typeof decision !== 'string' ||
        !['APPROVED', 'REJECTED'].includes(decision)
      ) {
        return res.status(400).json({
          error: 'Decision must be APPROVED or REJECTED'
        });
      }

      if (
        note !== undefined &&
        typeof note !== 'string'
      ) {
        return res.status(400).json({
          error: 'Review note must be a string'
        });
      }

      if (
        typeof note === 'string' &&
        note.length > 2000
      ) {
        return res.status(400).json({
          error: 'Review note cannot exceed 2000 characters'
        });
      }

      if (
        decision === 'REJECTED' &&
        (typeof note !== 'string' || note.trim().length < 10)
      ) {
        return res.status(400).json({
          error: 'A rejection note of at least 10 characters is required'
        });
      }

      const source = await prisma.legalSource.findUnique({
        where: { id },
        select: {
          id: true,
          officialUrl: true,
          reviewStatus: true,
          chunks: {
            select: {
              id: true
            },
            take: 1
          }
        }
      });

      if (!source) {
        return res.status(404).json({
          error: 'Legal source not found'
        });
      }

      if (source.reviewStatus !== LegalSourceReviewStatus.PENDING) {
        return res.status(409).json({
          error: 'This legal source has already been reviewed'
        });
      }

      // Do not approve a source without an official reference
      // and extracted content for human verification.
      if (
        decision === 'APPROVED' &&
        (!source.officialUrl || source.chunks.length === 0)
      ) {
        return res.status(400).json({
          error: 'Source requires an official URL and extracted text before approval'
        });
      }

      const approved = decision === 'APPROVED';

      // Conditional update prevents concurrent reviewers
      // from overwriting an earlier decision.
      const updateResult = await prisma.legalSource.updateMany({
        where: {
          id,
          reviewStatus: LegalSourceReviewStatus.PENDING
        },
        data: {
          reviewStatus: approved
            ? LegalSourceReviewStatus.APPROVED
            : LegalSourceReviewStatus.REJECTED,

          verified: approved,
          verifiedBy: req.user!.userId,
          verifiedAt: new Date(),
          verificationNote: note?.trim() || null
        }
      });

      if (updateResult.count === 0) {
        return res.status(409).json({
          error: 'This legal source has already been reviewed or is unavailable'
        });
      }

      const updatedSource = await prisma.legalSource.findUnique({
        where: { id },
        select: {
          id: true,
          title: true,
          version: true,
          verified: true,
          reviewStatus: true,
          verifiedBy: true,
          verifiedAt: true,
          verificationNote: true
        }
      });

      if (!updatedSource) {
        return res.status(404).json({
          error: 'Legal source not found'
        });
      }

      return res.json({
        message: approved
          ? 'Legal source approved successfully'
          : 'Legal source rejected successfully',
        source: updatedSource
      });
    } catch (error) {
      console.error('[Legal Source Review Error]', error);

      return res.status(500).json({
        error: 'Unable to review legal source'
      });
    }
  }
);

export default router;