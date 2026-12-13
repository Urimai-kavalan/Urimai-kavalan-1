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

const REVIEWERS: Role[] = [
  Role.PLV,
  Role.LAWYER,
  Role.SYS_ADMIN,
];

const STORAGE_DIR =
  process.env.DOCUMENT_STORAGE_DIR ||
  path.resolve(process.cwd(), 'storage', 'documents');

const allowedExtensions = ['.pdf', '.jpg', '.jpeg', '.png'];

const getParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value ?? '';

/**
 * Checks whether a user can access a case's documents.
 *
 * CITIZEN/FAMILY: only their own cases.
 * LAWYER: only cases assigned to them.
 * PLV: cases in their district.
 * SYS_ADMIN: all cases.
 */
const canAccessCase = async (
  caseId: string,
  user: NonNullable<AuthenticatedRequest['user']>
): Promise<boolean> => {
  const caseRecord = await prisma.case.findUnique({
    where: { id: caseId },
    select: {
      id: true,
      familyId: true,
      districtId: true,
      assignedLawyerId: true,
    },
  });

  if (!caseRecord) {
    return false;
  }

  if (user.role === Role.SYS_ADMIN) {
    return true;
  }

  if (
    (user.role === Role.CITIZEN || user.role === Role.FAMILY) &&
    caseRecord.familyId === user.userId
  ) {
    return true;
  }

  if (user.role === Role.LAWYER) {
    return (
      caseRecord.districtId !== null &&
      caseRecord.assignedLawyerId === user.userId
    );
  }

  if (user.role === Role.PLV) {
    return (
      !!user.districtId &&
      user.districtId === caseRecord.districtId
    );
  }

  return false;
};

/**
 * Middleware for case document listing and uploads.
 */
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
      select: { id: true },
    });

    if (!caseRecord) {
      return res.status(404).json({
        error: 'Case not found',
      });
    }

    const authorized = await canAccessCase(caseId, user);

    if (!authorized) {
      return res.status(403).json({
        error: 'You are not authorized to access this case',
      });
    }

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Lawyers can view and download assigned-case documents,
 * but cannot upload documents.
 *
 * Reject before multer processes the uploaded file.
 */
const preventLawyerUpload = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) => {
  if (req.user?.role === Role.LAWYER) {
    return res.status(403).json({
      error: 'Lawyers cannot upload documents',
    });
  }

  return next();
};

/**
 * Verify actual file signatures.
 */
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
          Buffer.from([
            0x89, 0x50, 0x4e, 0x47,
            0x0d, 0x0a, 0x1a, 0x0a,
          ])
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

/**
 * Upload one document.
 *
 * Allowed:
 * - CITIZEN / FAMILY: their own cases
 * - PLV: cases in their district
 * - SYS_ADMIN: all cases
 *
 * LAWYER uploads are explicitly blocked.
 */
router.post(
  '/:caseId',
  requireAuth,
  preventLawyerUpload,
  authorizeCase,
  uploadDocument.single('file'),
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    let filePath: string | undefined;

    try {
      const file = req.file;

      if (!file) {
        return res.status(400).json({
          error: 'Document file is required',
        });
      }

      filePath = file.path;

      const extension = path.extname(file.originalname).toLowerCase();

      if (!allowedExtensions.includes(extension)) {
        await fs.promises.unlink(filePath);

        return res.status(400).json({
          error: 'Unsupported document format',
        });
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
        typeof documentType !== 'string' ||
        !documentType ||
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

      return next(error);
    }
  }
);

/**
 * List documents belonging to an authorized case.
 */
router.get(
  '/:caseId',
  requireAuth,
  authorizeCase,
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const documents = await prisma.document.findMany({
        where: {
          caseId: getParam(req.params.caseId),
        },
        orderBy: {
          uploadedAt: 'desc',
        },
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
      return next(error);
    }
  }
);

/**
 * Verify a document.
 *
 * Only PLV and SYS_ADMIN can verify documents.
 * PLV is restricted to their own district.
 */
router.post(
  '/:documentId/verify',
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const user = req.user!;

      if (
        user.role !== Role.PLV &&
        user.role !== Role.SYS_ADMIN
      ) {
        return res.status(403).json({
          error: 'Only PLV or SYS_ADMIN can verify documents',
        });
      }

      const document = await prisma.document.findFirst({
        where: {
          id: getParam(req.params.documentId),
        },
        include: {
          caseRecord: {
            select: {
              id: true,
              districtId: true,
            },
          },
        },
      });

      if (!document) {
        return res.status(404).json({
          error: 'Document not found',
        });
      }
      if (document.isVerified) {
  return res.status(409).json({
    error: 'Document is already verified',
  });
}

      if (
        user.role === Role.PLV &&
        (
          !user.districtId ||
          user.districtId !== document.caseRecord.districtId
        )
      ) {
        return res.status(403).json({
          error: 'You are not authorized to verify this document',
        });
      }

      const verifiedDocument = await prisma.$transaction(async (tx) => {
        // Conditional update prevents two reviewers verifying simultaneously.
        const result = await tx.document.updateMany({
          where: {
            id: document.id,
            isVerified: false,
          },
          data: {
            isVerified: true,
          },
        });

        if (result.count === 0) {
          return null;
        }

        const updated = await tx.document.update({
          where: {
            id: document.id,
          },
          data: {
            isVerified: true,
          },
        });

        await tx.caseEvent.create({
          data: {
            caseId: document.caseId,
            eventType: 'DOC_VERIFY',
            actorId: user.userId,
            details: {
              documentId: document.id,
              documentType: document.documentType,
              action: 'VERIFIED',
            },
          },
        });

        return updated;
      });

      if (!verifiedDocument) {
        return res.status(409).json({
          error: 'Document is already verified',
        });
      }

      return res.json({
        message: 'Document verified successfully',
        document: verifiedDocument,
      });
    } catch (error) {
      return next(error);
    }
  }
);

/**
 * Download a document after checking access to its associated case.
 */
router.get(
  '/:documentId/download',
  requireAuth,
  async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    try {
      const document = await prisma.document.findFirst({
        where: {
          id: getParam(req.params.documentId),
        },
        include: {
          caseRecord: {
            select: {
              id: true,
              familyId: true,
              districtId: true,
              assignedLawyerId: true,
            },
          },
        },
      });

      if (!document) {
        return res.status(404).json({
          error: 'Document not found',
        });
      }

      const user = req.user!;

      const isOwner =
        (user.role === Role.CITIZEN || user.role === Role.FAMILY) &&
        document.caseRecord.familyId === user.userId;

      const isAssignedLawyer =
        user.role === Role.LAWYER &&
        document.caseRecord.districtId !== null &&
        document.caseRecord.assignedLawyerId === user.userId;

      const isPLV =
        user.role === Role.PLV &&
        !!user.districtId &&
        user.districtId === document.caseRecord.districtId;

      const isAdmin = user.role === Role.SYS_ADMIN;

      if (
        !isOwner &&
        !isAssignedLawyer &&
        !isPLV &&
        !isAdmin
      ) {
        return res.status(403).json({
          error: 'You are not authorized to access this document',
        });
      }

      const filename = path.basename(document.fileUrl);

      if (filename !== document.fileUrl) {
        return res.status(400).json({
          error: 'Invalid storage reference',
        });
      }

      const resolvedStorageDir = path.resolve(STORAGE_DIR);
      const filePath = path.resolve(resolvedStorageDir, filename);

      if (path.dirname(filePath) !== resolvedStorageDir) {
        return res.status(400).json({
          error: 'Invalid storage reference',
        });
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
        return res.status(404).json({
          error: 'Stored document not found',
        });
      }

      return next(error);
    }
  }
);

export default router;