import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../src/app';
import { generateToken } from '../src/utils/auth';
import { AiService } from '../src/services/aiService';

vi.mock('../src/services/aiService', () => ({
  AiService: {
    getLegalExplanation: vi.fn()
  }
}));

describe('AI Chat Route', () => {
  const token = generateToken({
    id: 'test-user',
    role: 'CITIZEN'
  } as any);

  beforeEach(() => {
    vi.clearAllMocks();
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
});