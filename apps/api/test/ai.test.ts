import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach
} from 'vitest';

vi.mock('../src/services/ragService', () => ({
  RagService: {
    retrieveRelevantSources: vi.fn()
  }
}));

import { AiService } from '../src/services/aiService';
import { RagService } from '../src/services/ragService';

const retrieve = vi.mocked(
  RagService.retrieveRelevantSources
);

const approvedSource = {
  id: 'source-1',
  title: 'Legal Aid',
  content: 'Eligible persons may receive legal services.',
  citation: 'Legal Services Authorities Act',
  authority: 'Government of India',
  actName: 'Legal Services Authorities Act',
  version: '2024',
  effectiveFrom: new Date('2024-07-01'),
  effectiveTo: null,
  reviewStatus: 'APPROVED',
  similarity: 0.92,
  url: 'https://example.org/legal-aid'
};

const successfulGeminiResponse = (
  text: string
) => ({
  ok: true,
  json: async () => ({
    candidates: [{
      finishReason: 'STOP',
      content: {
        parts: [{ text }]
      }
    }]
  })
}) as Response;

describe('AiService', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    process.env.AI_PROVIDER = 'gemini';
    process.env.AI_API_KEY = 'test-key';

    global.fetch = vi.fn();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects an empty question', async () => {
    const result = await AiService.getLegalExplanation('   ');

    expect(result.isSafe).toBe(false);
    expect(retrieve).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rejects questions exceeding 2000 characters', async () => {
    const result = await AiService.getLegalExplanation(
      'a'.repeat(2001)
    );

    expect(result.isSafe).toBe(false);
    expect(retrieve).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('safely refuses case-specific bail predictions', async () => {
    const result = await AiService.getLegalExplanation(
      'Will my brother get bail?'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('cannot predict');
    expect(retrieve).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('uses a safe abstention when no approved sources are found', async () => {
    retrieve.mockResolvedValue([]);

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('verified answer');
    expect(retrieve).toHaveBeenCalledOnce();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('generates an answer with retrieved source citations', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue(
      successfulGeminiResponse(
        'Legal aid provides access to legal services. [Source 1]'
      )
    );

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('Legal aid provides');
    expect(result.citation).toBe(
      'Legal Services Authorities Act'
    );
    expect(global.fetch).toHaveBeenCalledOnce();
  });

  it('returns only citations referenced in the generated answer', async () => {
    retrieve.mockResolvedValue([
      approvedSource,
      {
        ...approvedSource,
        id: 'source-2',
        title: 'Another Legal Source',
        citation: 'Another Legal Authority'
      }
    ]);

    vi.mocked(global.fetch).mockResolvedValue(
      successfulGeminiResponse(
        'Legal aid provides access to legal services. [Source 1]'
      )
    );

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.citation).toBe(
      'Legal Services Authorities Act'
    );
    expect(result.citation).not.toContain(
      'Another Legal Authority'
    );
  });

  it('abstains when Gemini returns an answer without source references', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue(
      successfulGeminiResponse(
        'Legal aid provides access to legal services.'
      )
    );

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('verified answer');
    expect(result.citation).toBeUndefined();
  });

  it('abstains when Gemini invents a source reference', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue(
      successfulGeminiResponse(
        'Legal aid provides access to services. [Source 9]'
      )
    );

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('verified answer');
    expect(result.citation).toBeUndefined();
  });

  it('ignores sources that are not approved', async () => {
    retrieve.mockResolvedValue([
      {
        ...approvedSource,
        reviewStatus: 'PENDING'
      }
    ]);

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('verified answer');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('returns the safe abstention when Gemini explicitly abstains', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue(
      successfulGeminiResponse(
        "I couldn't find a verified answer to this question in our legal sources. Please speak to a lawyer or contact our support team."
      )
    );

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(true);
    expect(result.text).toContain('verified answer');
    expect(result.citation).toBeUndefined();
  });

  it('returns an unsafe service fallback when Gemini is unavailable', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'Service unavailable'
    } as Response);

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.text).toContain('temporarily unavailable');
    expect(result.isSafe).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('rejects incomplete Gemini responses', async () => {
    retrieve.mockResolvedValue([approvedSource]);

    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{
          finishReason: 'MAX_TOKENS',
          content: {
            parts: [{ text: 'Incomplete legal answer' }]
          }
        }]
      })
    } as Response);

    const result = await AiService.getLegalExplanation(
      'Explain legal aid rights'
    );

    expect(result.isSafe).toBe(false);
    expect(result.text).toContain('temporarily unavailable');
  });
});