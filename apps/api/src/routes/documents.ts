import { Router, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { Role } from '@prisma/client';
import {
  requireAuth,
  AuthenticatedRequest,
} from '../middleware/rbac';
import { uploadDocument } from '../middleware/upload';
import { prisma } from '../db/prisma';

const router = Router();

const REVIEWERS : Role [] = [
  Role.PLV,
  Role.LAWYER,
  Role.SYS_ADMIN,
];

const STORAGE_DIR =
  process.env.DOCUMENT_STORAGE_DIR ||
  path.resolve(process.cwd(), 'storage', 'documents');

const getParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value ?? '';

const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png'];

// Check that the user owns the case or is an authorized reviewer.
const authorizeCase = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const caseId = getParam(req.params.caseId);
    const user = req.user!;

    const caseRecord = await prisma.case.findUnique({
      where: { id: caseId },
      select: {
        id: true,
        familyId: true,
        districtId: true,
      },
    });

    if (!caseRecord) {
      return res.status(404).json({ error: 'Case not found' });
    }

    const isOwner =
      (user.role === Role.CITIZEN || user.role === Role.FAMILY) &&
      caseRecord.familyId === user.userId;

    const isReviewer = REVIEWERS.includes(user.role as Role);

    const hasReviewerAccess =
      user.role === Role.SYS_ADMIN ||
      (isReviewer &&
        !!user.districtId &&
        user.districtId === caseRecord.districtId);

    if (!isOwner && !hasReviewerAccess) {
      return res.status(403).json({
        error: 'You are not authorized to access this case',
      });
    }

    next();
  } catch (error) {
    next(error);
  }
};

// Verify actual file signatures.
const verifyFileSignature = async (
  filePath: string,
  extension: string
): Promise<boolean> => {
  const handle = await fs.promises.open(filePath, 'r');

  try {
    const buffer = Buffer.alloc(8);
    const { bytesRead } = await handle.read(buffer, 0, 8, 0);
    const signature = buffer.subarray(0, bytesRead);

    if (extension === '.pdf') {
      return signature.toString('ascii').startsWith('%PDF-');
    }

    if (extension === '.png') {
      return (
        signature.length >= 8 &&
        signature.subarray(0, 8).equals(
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
        )
      );
    }

    if (extension === '.jpg' || extension === '.jpeg') {
      return (
        signature.length >= 3 &&
        signature[0] === 0xff &&
        signature[1] === 0xd8 &&
        signature[2] === 0xff
      );
    }

    return false;
  } finally {
    await handle.close();
  }
};

// Upload one document.
router.post(
  '/:caseId',
  requireAuth,
  authorizeCase,
  uploadDocument.single('file'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    let filePath: string | undefined;

    try {
      const file = req.file;

      if (!file) {
        return res.status(400).json({ error: 'Document file is required' });
      }

      filePath = file.path;

      const extension = path.extname(file.originalname).toLowerCase();

      if (!allowedExtensions.includes(extension)) {
        await fs.promises.unlink(filePath);
        return res.status(400).json({ error: 'Unsupported document format' });
      }

      const signatureValid = await verifyFileSignature(
        filePath,
        extension
      );

      if (!signatureValid) {
        await fs.promises.unlink(filePath);
        return res.status(400).json({
          error: 'File content does not match the declared file type',
        });
      }

      const caseId = getParam(req.params.caseId);
      const documentType = req.body.documentType?.trim();

      if (
        !documentType ||
        typeof documentType !== 'string' ||
        documentType.length > 100
      ) {
        await fs.promises.unlink(filePath);
        return res.status(400).json({
          error: 'A valid document type is required',
        });
      }

      const userId = req.user!.userId;

      const document = await prisma.$transaction(async (tx) => {
        const record = await tx.document.create({
          data: {
            caseId,
            documentType,
            fileUrl: path.basename(file.filename),
          },
        });

        await tx.caseEvent.create({
          data: {
            caseId,
            eventType: 'DOC_UPLOAD',
            actorId: userId,
            details: {
              documentId: record.id,
              documentType,
            },
          },
        });

        return record;
      });

      return res.status(201).json({ document });
    } catch (error) {
      if (filePath) {
        await fs.promises.unlink(filePath).catch(() => undefined);
      }
      next(error);
    }
  }
);

// List documents belonging to an authorized case.
router.get(
  '/:caseId',
  requireAuth,
  authorizeCase,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const documents = await prisma.document.findMany({
        where: { caseId: getParam(req.params.caseId) },
        orderBy: { uploadedAt: 'desc' },
        select: {
          id: true,
          caseId: true,
          documentType: true,
          isVerified: true,
          ocrConfidence: true,
          uploadedAt: true,
        },
      });

      return res.json({ documents });
    } catch (error) {
      next(error);
    }
  }
);

// Download a document after checking access to its associated case.
router.get(
  '/:documentId/download',
  requireAuth,
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const document = await prisma.document.findFirst({
        where: { id: getParam(req.params.documentId) },
        include: {
          caseRecord: {
            select: {
              id: true,
              familyId: true,
              districtId: true,
            },
          },
        },
      });

      if (!document) {
        return res.status(404).json({ error: 'Document not found' });
      }

      const user = req.user!;
      const isOwner =
        (user.role === Role.CITIZEN || user.role === Role.FAMILY) &&
        document.caseRecord.familyId === user.userId;

      const isReviewer = REVIEWERS.includes(user.role as Role);

      const hasReviewerAccess =
        user.role === Role.SYS_ADMIN ||
        (isReviewer &&
          !!user.districtId &&
          user.districtId === document.caseRecord.districtId);

      if (!isOwner && !hasReviewerAccess) {
        return res.status(403).json({
          error: 'You are not authorized to access this document',
        });
      }

      const filename = path.basename(document.fileUrl);

      if (filename !== document.fileUrl) {
        return res.status(400).json({ error: 'Invalid storage reference' });
      }

      const filePath = path.resolve(STORAGE_DIR, filename);

      if (path.dirname(filePath) !== path.resolve(STORAGE_DIR)) {
        return res.status(400).json({ error: 'Invalid storage reference' });
      }

      await fs.promises.access(filePath, fs.constants.R_OK);

      const extension = path.extname(filename);
      const downloadName = `${document.documentType}${extension}`;

      return res.download(filePath, downloadName, (error) => {
        if (error && !res.headersSent) {
          next(error);
        }
      });
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        return res.status(404).json({ error: 'Stored document not found' });
      }
      next(error);
    }
  }
);

export default router;