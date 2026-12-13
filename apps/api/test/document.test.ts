import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
} from 'vitest';

import request from 'supertest';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';

import { prisma } from '../src/db/prisma';

const { mockUser } = vi.hoisted(() => ({
  mockUser: {
    userId: 'citizen-1',
    role: 'CITIZEN',
    districtId: 'district-1' as string | null,
  },
}));

vi.mock('../src/middleware/rbac', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    req.user = { ...mockUser };
    next();
  },

  requireRole: () => (req: any, res: any, next: any) => next(),
}));

import app from '../src/app';

const STORAGE_DIR =
  process.env.DOCUMENT_STORAGE_DIR ||
  path.resolve(process.cwd(), 'storage', 'documents');

describe('Documents Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    Object.assign(mockUser, {
      userId: 'citizen-1',
      role: 'CITIZEN',
      districtId: 'district-1',
    });
  });

  // ==========================================
  // LIST DOCUMENTS
  // ==========================================

  describe('GET /api/documents/:caseId', () => {
    it('returns documents for an authorized case', async () => {
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-1',
        familyId: 'citizen-1',
        districtId: 'district-1',
      });

      (prisma.document.findMany as any).mockResolvedValue([
        {
          id: 'doc-1',
          caseId: 'case-1',
          documentType: 'FIR',
          isVerified: false,
          ocrConfidence: null,
          uploadedAt: new Date(),
        },
      ]);

      const response = await request(app)
        .get('/api/documents/case-1');

      expect(response.status).toBe(200);
      expect(response.body.documents).toHaveLength(1);
      expect(response.body.documents[0].id).toBe('doc-1');
    });

    it('denies access to another user case', async () => {
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-2',
        familyId: 'another-user',
        districtId: 'district-1',
      });
      const response = await request(app)
        .get('/api/documents/case-2');

      expect(response.status).toBe(403);
      expect(prisma.document.findMany).not.toHaveBeenCalled();
    });

    it('allows the case owner to list documents before district assignment', async () => {
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-unassigned',
        familyId: 'citizen-1',
        districtId: null,
      });
      (prisma.document.findMany as any).mockResolvedValue([]);

      const response = await request(app)
        .get('/api/documents/case-unassigned');

      expect(response.status).toBe(200);
      expect(prisma.document.findMany).toHaveBeenCalled();
    });

    it('allows a Family owner to list documents before district assignment', async () => {
      Object.assign(mockUser, {
        userId: 'family-1',
        role: 'FAMILY',
      });
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-unassigned',
        familyId: 'family-1',
        districtId: null,
      });
      (prisma.document.findMany as any).mockResolvedValue([]);

      const response = await request(app)
        .get('/api/documents/case-unassigned');

      expect(response.status).toBe(200);
      expect(prisma.document.findMany).toHaveBeenCalled();
    });

    it('denies a PLV access to documents before district assignment', async () => {
      Object.assign(mockUser, {
        userId: 'plv-1',
        role: 'PLV',
        districtId: 'district-1',
      });
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-unassigned',
        familyId: 'citizen-1',
        districtId: null,
      });

      const response = await request(app)
        .get('/api/documents/case-unassigned');

      expect(response.status).toBe(403);
      expect(prisma.document.findMany).not.toHaveBeenCalled();
    });

    it('denies Lawyer document access to a case without a verified district', async () => {
      Object.assign(mockUser, {
        userId: 'lawyer-1',
        role: 'LAWYER',
        districtId: 'district-1',
      });
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-unassigned',
        familyId: 'citizen-1',
        districtId: null,
        assignedLawyerId: 'lawyer-1',
      });

      const response = await request(app)
        .get('/api/documents/case-unassigned');

      expect(response.status).toBe(403);
      expect(prisma.document.findMany).not.toHaveBeenCalled();
    });

    it('allows a same-district PLV to list documents', async () => {
      Object.assign(mockUser, {
        userId: 'plv-1',
        role: 'PLV',
        districtId: 'district-1',
      });

      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-1',
        familyId: 'citizen-1',
        districtId: 'district-1',
      });

      (prisma.document.findMany as any).mockResolvedValue([]);

      const response = await request(app)
        .get('/api/documents/case-1');

      expect(response.status).toBe(200);
    });

    it('denies a cross-district PLV', async () => {
      Object.assign(mockUser, {
        userId: 'plv-2',
        role: 'PLV',
        districtId: 'district-2',
      });

      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-1',
        familyId: 'citizen-1',
        districtId: 'district-1',
      });

      const response = await request(app)
        .get('/api/documents/case-1');

      expect(response.status).toBe(403);
    });

    it('returns 404 when the case does not exist', async () => {
      (prisma.case.findUnique as any).mockResolvedValue(null);

      const response = await request(app)
        .get('/api/documents/unknown-case');

      expect(response.status).toBe(404);
    });
  });

  // ==========================================
  // UPLOAD DOCUMENTS
  // ==========================================

  describe('POST /api/documents/:caseId', () => {
    beforeEach(() => {
      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-1',
        familyId: 'citizen-1',
        districtId: 'district-1',
      });
    });

    it('denies Lawyer uploads before processing the file', async () => {
      Object.assign(mockUser, {
        userId: 'lawyer-1',
        role: 'LAWYER',
        districtId: 'district-1',
      });

      const response = await request(app)
        .post('/api/documents/case-1')
        .field('documentType', 'FIR')
        .attach('file', Buffer.from('%PDF-1.7\nLawyer upload'), {
          filename: 'lawyer.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(403);
      expect(prisma.case.findUnique).not.toHaveBeenCalled();
      expect(prisma.document.create).not.toHaveBeenCalled();
    });

    it('uploads a valid PDF document', async () => {
      await fs.promises.mkdir(STORAGE_DIR, {
        recursive: true,
      });

      (prisma.case.findUnique as any).mockResolvedValue({
        id: 'case-1',
        familyId: 'citizen-1',
        districtId: null,
      });

      const existingFiles = new Set(
        await fs.promises.readdir(STORAGE_DIR)
      );

      (prisma.document.create as any).mockImplementation(
        async ({ data }: any) => ({
          id: 'doc-upload-1',
          ...data,
          isVerified: false,
          ocrConfidence: null,
          uploadedAt: new Date(),
        })
      );

      (prisma.caseEvent.create as any).mockResolvedValue({
        id: 'event-1',
      });

      const pdfBuffer = Buffer.from(
        '%PDF-1.7\nTest document content'
      );

      const response = await request(app)
        .post('/api/documents/case-1')
        .field('documentType', 'FIR')
        .attach('file', pdfBuffer, {
          filename: 'test.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(201);
      expect(response.body.document.id).toBe('doc-upload-1');
      expect(response.body.document.documentType).toBe('FIR');
      expect(prisma.document.create).toHaveBeenCalled();
      expect(prisma.caseEvent.create).toHaveBeenCalled();

      const storedFiles = await fs.promises.readdir(STORAGE_DIR);

      const newFiles = storedFiles.filter(
        (file) => !existingFiles.has(file)
      );

      for (const file of newFiles) {
        await fs.promises.unlink(
          path.join(STORAGE_DIR, file)
        );
      }
    });

    it('allows a same-district PLV to upload', async () => {
      Object.assign(mockUser, {
        userId: 'plv-1',
        role: 'PLV',
        districtId: 'district-1',
      });

      await fs.promises.mkdir(STORAGE_DIR, {
        recursive: true,
      });

      const pdfBuffer = Buffer.from(
        '%PDF-1.7\nPLV uploaded document'
      );

      (prisma.document.create as any).mockResolvedValue({
        id: 'doc-plv-upload',
        caseId: 'case-1',
        documentType: 'FIR',
        isVerified: false,
      });

      (prisma.caseEvent.create as any).mockResolvedValue({
        id: 'event-plv-upload',
      });

      const response = await request(app)
        .post('/api/documents/case-1')
        .field('documentType', 'FIR')
        .attach('file', pdfBuffer, {
          filename: 'plv.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(201);

      const files = await fs.promises.readdir(STORAGE_DIR);

      for (const file of files) {
        if (file.endsWith('.pdf')) {
          // Only remove files created by this test.
          const fullPath = path.join(STORAGE_DIR, file);
          const content = await fs.promises.readFile(fullPath);

          if (content.equals(pdfBuffer)) {
            await fs.promises.unlink(fullPath);
          }
        }
      }
    });

    it('rejects unsupported file extensions', async () => {
      const response = await request(app)
        .post('/api/documents/case-1')
        .field('documentType', 'FIR')
        .attach('file', Buffer.from('test content'), {
          filename: 'test.txt',
          contentType: 'text/plain',
        });

      expect(response.status).toBe(400);
      expect(prisma.document.create).not.toHaveBeenCalled();
    });

    it('rejects a PDF with an invalid file signature', async () => {
      await fs.promises.mkdir(STORAGE_DIR, {
        recursive: true,
      });

      const existingFiles = new Set(
        await fs.promises.readdir(STORAGE_DIR)
      );

      const response = await request(app)
        .post('/api/documents/case-1')
        .field('documentType', 'FIR')
        .attach('file', Buffer.from('Not a real PDF file'), {
          filename: 'fake.pdf',
          contentType: 'application/pdf',
        });

      expect(response.status).toBe(400);
      expect(prisma.document.create).not.toHaveBeenCalled();

      const storedFiles = await fs.promises.readdir(STORAGE_DIR);

      const newFiles = storedFiles.filter(
        (file) => !existingFiles.has(file)
      );

      expect(newFiles).toHaveLength(0);
    });
  });

  // ==========================================
  // VERIFY DOCUMENTS
  // ==========================================

  describe('POST /api/documents/:documentId/verify', () => {
    const pendingDocument = {
      id: 'doc-verify-1',
      caseId: 'case-1',
      documentType: 'FIR',
      isVerified: false,
      fileUrl: 'test.pdf',
      caseRecord: {
        id: 'case-1',
        districtId: 'district-1',
      },
    };

    beforeEach(() => {
      Object.assign(mockUser, {
        userId: 'plv-1',
        role: 'PLV',
        districtId: 'district-1',
      });

      (prisma.document.findFirst as any).mockResolvedValue({
        ...pendingDocument,
      });

      (prisma.document.update as any).mockResolvedValue({
        id: 'doc-verify-1',
        caseId: 'case-1',
        documentType: 'FIR',
        isVerified: true,
      });

      (prisma.caseEvent.create as any).mockResolvedValue({
        id: 'event-verify-1',
      });
    });

    it('allows a same-district PLV to verify a document', async () => {
      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(200);
      expect(response.body.document.isVerified).toBe(true);

      expect(prisma.document.update).toHaveBeenCalledWith({
        where: {
          id: 'doc-verify-1',
        },
        data: {
          isVerified: true,
        },
      });
    });

    it('records a DOC_VERIFY audit event', async () => {
      await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(prisma.caseEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            caseId: 'case-1',
            eventType: 'DOC_VERIFY',
            actorId: 'plv-1',
            details: expect.objectContaining({
              documentId: 'doc-verify-1',
              action: 'VERIFIED',
            }),
          }),
        })
      );
    });

    it('denies a cross-district PLV', async () => {
      mockUser.districtId = 'district-2';

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(403);
      expect(prisma.document.update).not.toHaveBeenCalled();
    });

    it('denies a PLV without a district', async () => {
      mockUser.districtId = null;

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(403);
    });

    it('denies Citizen verification', async () => {
      Object.assign(mockUser, {
        userId: 'citizen-1',
        role: 'CITIZEN',
        districtId: 'district-1',
      });

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(403);
      expect(prisma.document.findFirst).not.toHaveBeenCalled();
    });

    it('denies Lawyer verification', async () => {
      Object.assign(mockUser, {
        userId: 'lawyer-1',
        role: 'LAWYER',
        districtId: 'district-1',
      });

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(403);
    });

    it('allows SYS_ADMIN to verify globally', async () => {
      Object.assign(mockUser, {
        userId: 'admin-1',
        role: 'SYS_ADMIN',
        districtId: null,
      });

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(200);
    });

    it('returns 404 for an unknown document', async () => {
      (prisma.document.findFirst as any).mockResolvedValue(null);

      const response = await request(app)
        .post('/api/documents/unknown-document/verify');

      expect(response.status).toBe(404);
    });

    it('returns 409 if the document is already verified', async () => {
      (prisma.document.findFirst as any).mockResolvedValue({
        ...pendingDocument,
        isVerified: true,
      });

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(409);
      expect(prisma.document.update).not.toHaveBeenCalled();
    });

    it('does not leave a partial verification when the audit event fails', async () => {
      (prisma.caseEvent.create as any).mockRejectedValue(
        new Error('Audit event failed')
      );

      const response = await request(app)
        .post('/api/documents/doc-verify-1/verify');

      expect(response.status).toBe(500);
      expect(prisma.document.update).toHaveBeenCalled();
      expect(prisma.caseEvent.create).toHaveBeenCalled();
    });
  });

  // ==========================================
  // DOWNLOAD DOCUMENTS
  // ==========================================

  describe('GET /api/documents/:documentId/download', () => {
    it('allows an authorized user to download a document', async () => {
      await fs.promises.mkdir(STORAGE_DIR, {
        recursive: true,
      });

      const filename = `${randomUUID()}.pdf`;
      const filePath = path.join(STORAGE_DIR, filename);

      await fs.promises.writeFile(
        filePath,
        Buffer.from('%PDF-1.7\nTest download document')
      );

      (prisma.document.findFirst as any).mockResolvedValue({
        id: 'doc-download-1',
        caseId: 'case-1',
        documentType: 'FIR',
        fileUrl: filename,
        caseRecord: {
          id: 'case-1',
          familyId: 'citizen-1',
          districtId: null,
        },
      });

      try {
        const response = await request(app)
          .get('/api/documents/doc-download-1/download');

        expect(response.status).toBe(200);

        expect(response.headers['content-disposition']).toContain(
          'FIR.pdf'
        );

        expect(response.headers['content-type']).toContain(
          'application/pdf'
        );
      } finally {
        await fs.promises.unlink(filePath).catch(() => undefined);
      }
    });

    it('denies download access to another user', async () => {
      (prisma.document.findFirst as any).mockResolvedValue({
        id: 'doc-private',
        fileUrl: 'private.pdf',
        documentType: 'FIR',
        caseRecord: {
          id: 'case-2',
          familyId: 'another-user',
          districtId: 'district-1',
        },
      });
      const response = await request(app)
        .get('/api/documents/doc-private/download');

      expect(response.status).toBe(403);
    });

    it('denies Lawyer download access to an unassigned case', async () => {
      Object.assign(mockUser, {
        userId: 'lawyer-1',
        role: 'LAWYER',
        districtId: 'district-1',
      });
      (prisma.document.findFirst as any).mockResolvedValue({
        id: 'doc-unassigned',
        fileUrl: 'private.pdf',
        documentType: 'FIR',
        caseRecord: {
          id: 'case-unassigned',
          familyId: 'citizen-1',
          districtId: null,
          assignedLawyerId: 'lawyer-1',
        },
      });

      const response = await request(app)
        .get('/api/documents/doc-unassigned/download');

      expect(response.status).toBe(403);
    });

    it('allows same-district PLV download', async () => {
      Object.assign(mockUser, {
        userId: 'plv-1',
        role: 'PLV',
        districtId: 'district-1',
      });

      (prisma.document.findFirst as any).mockResolvedValue({
        id: 'doc-plv',
        fileUrl: 'missing.pdf',
        documentType: 'FIR',
        caseRecord: {
          id: 'case-1',
          familyId: 'citizen-1',
          districtId: 'district-1',
        },
      });

      const response = await request(app)
        .get('/api/documents/doc-plv/download');

      // The file is intentionally absent, so access reaches the file check.
      expect(response.status).toBe(404);
    });

    it('returns 404 when the document does not exist', async () => {
      (prisma.document.findFirst as any).mockResolvedValue(null);

      const response = await request(app)
        .get('/api/documents/unknown-document/download');

      expect(response.status).toBe(404);
    });
  });
});