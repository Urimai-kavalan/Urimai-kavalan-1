import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { prisma } from '../src/db/prisma';
import { generateToken } from '../src/utils/auth';
import { AiService } from '../src/services/aiService';

vi.mock('../src/services/aiService', () => ({
  AiService: {
    getLegalExplanation: vi.fn()
  }
}));

const p = prisma as any;

describe('AI Chat Route', () => {
  const token = generateToken({
    userId: 'test-user',
    role: 'CITIZEN',
    districtId: null,
  });

  beforeEach(() => {
    vi.clearAllMocks();

    p.user.findUnique.mockResolvedValue({
      id: 'test-user',
      role: 'CITIZEN',
      districtId: null,
      isActive: true,
    });
  });

  it('rejects unauthenticated requests', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .send({ message: 'Explain legal aid rights' });

    expect(response.status).toBe(401);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects a missing message', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects a non-string message', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 123 });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects an empty message', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: '' });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects whitespace-only messages', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: '     ' });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects messages exceeding 2000 characters', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({ message: 'a'.repeat(2001) });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects unsupported languages', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Explain legal aid rights',
        language: 'fr'
      });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('rejects a non-string language', async () => {
    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Explain legal aid rights',
        language: 123
      });

    expect(response.status).toBe(400);
    expect(AiService.getLegalExplanation).not.toHaveBeenCalled();
  });

  it('accepts Tamil as a supported language', async () => {
    vi.mocked(AiService.getLegalExplanation).mockResolvedValue({
      text: 'சட்ட உதவி என்பது சட்ட சேவைகளைப் பெற உதவுகிறது.',
      isSafe: true,
    });

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Explain legal aid rights',
        language: 'ta'
      });

    expect(response.status).toBe(200);

    expect(AiService.getLegalExplanation).toHaveBeenCalledWith(
      'Explain legal aid rights',
      'ta'
    );
  });

  it('defaults to English when language is omitted', async () => {
    vi.mocked(AiService.getLegalExplanation).mockResolvedValue({
      text: 'Legal aid provides access to legal services.',
      isSafe: true,
    });

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Explain legal aid rights'
      });

    expect(response.status).toBe(200);

    expect(AiService.getLegalExplanation).toHaveBeenCalledWith(
      'Explain legal aid rights',
      'en'
    );
  });

  it('returns the AI service response for an authenticated user', async () => {
    vi.mocked(AiService.getLegalExplanation).mockResolvedValue({
      text: 'Legal aid provides access to legal services.',
      isSafe: true,
      citation: 'Legal Services Authorities Act'
    });

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: 'Explain legal aid rights',
        language: 'en'
      });

    expect(response.status).toBe(200);
    expect(response.body.response.isSafe).toBe(true);
    expect(response.body.response.citation)
      .toContain('Legal Services Authorities Act');

    expect(AiService.getLegalExplanation).toHaveBeenCalledWith(
      'Explain legal aid rights',
      'en'
    );
  });

  it('trims whitespace before calling the AI service', async () => {
    vi.mocked(AiService.getLegalExplanation).mockResolvedValue({
      text: 'Legal aid information.',
      isSafe: true,
    });

    const response = await request(app)
      .post('/api/ai/chat')
      .set('Authorization', `Bearer ${token}`)
      .send({
        message: '  Explain legal aid rights  ',
        language: 'en'
      });

    expect(response.status).toBe(200);

    expect(AiService.getLegalExplanation).toHaveBeenCalledWith(
      'Explain legal aid rights',
      'en'
    );
  });
});