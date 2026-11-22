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

vi.mock('../src/middleware/rbac', () => ({
  requireAuth: (req: any, res: any, next: any) => {
    req.user = {
      userId: 'citizen-1',
      role: 'CITIZEN',
    };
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
  });

  // ==========================================
  // LIST DOCUMENTS
  // ==========================================

  describe('GET /api/documents/:caseId', () => {
    it('should return documents for an authorized case', async () => {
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

    it('should deny access to another user case', async () => {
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

    it('should return 404 when the case does not exist', async () => {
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

    it('should upload a valid PDF document', async () => {
      await fs.promises.mkdir(STORAGE_DIR, { recursive: true });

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

    it('should reject unsupported file extensions', async () => {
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

    it('should reject a PDF with an invalid file signature', async () => {
      await fs.promises.mkdir(STORAGE_DIR, { recursive: true });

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
  // DOWNLOAD DOCUMENTS
  // ==========================================

  describe('GET /api/documents/:documentId/download', () => {
    it('should allow an authorized user to download a document', async () => {
      await fs.promises.mkdir(STORAGE_DIR, { recursive: true });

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
          districtId: 'district-1',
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

    it('should deny download access to another user', async () => {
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

    it('should return 404 when the document does not exist', async () => {
      (prisma.document.findFirst as any).mockResolvedValue(null);

      const response = await request(app)
        .get('/api/documents/unknown-document/download');

      expect(response.status).toBe(404);
    });
  });
});