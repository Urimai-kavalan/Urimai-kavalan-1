import { GoogleGenAI } from '@google/genai';
import { randomUUID } from 'crypto';
import { LegalSourceReviewStatus } from '@prisma/client';
import { prisma } from '../db/prisma';

const EMBEDDING_MODEL = 'gemini-embedding-2';
const EMBEDDING_DIMENSIONS = 768;

const DEFAULT_CHUNK_SIZE = 512;
const CHUNK_OVERLAP = 50;

const MAX_RETRIEVAL_LIMIT = 20;

const EMBEDDING_DELAY_MS = 2000;
const MAX_EMBEDDING_RETRIES = 5;
const INITIAL_RETRY_DELAY_MS = 5000;
const MAX_RETRY_DELAY_MS = 60000;

export interface KnowledgeSource {
  id: string;
  title: string;
  content: string;
  citation: string;
  authority: string;
  actName: string | null;
  version: string;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  reviewStatus: string;
  similarity: number;
  url?: string;
}

export interface LegalSourceMetadata {
  title: string;
  authority: string;
  actName?: string;
  jurisdiction?: string;
  officialUrl?: string;
  language?: string;
  effectiveFrom?: Date;
  effectiveTo?: Date;
}

interface EmbeddedChunk {
  index: number;
  content: string;
  embedding: number[];
}

interface RetrievedChunk {
  id: string;
  title: string;
  authority: string;
  actName: string | null;
  content: string;
  officialUrl: string | null;
  version: string;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
  reviewStatus: string;
  similarity: number;
}

const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms));

export class RagService {
  private static getRetryDelay(
    error: unknown,
    retryNumber: number
  ): number {
    const message =
      error instanceof Error ? error.message : String(error);

    const retryMatch = message.match(
      /retryDelay["']?\s*:\s*["']?(\d+(?:\.\d+)?)s/i
    );

    if (retryMatch) {
      return Math.min(
        Number(retryMatch[1]) * 1000 + 1000,
        MAX_RETRY_DELAY_MS
      );
    }

    return Math.min(
      INITIAL_RETRY_DELAY_MS * Math.pow(2, retryNumber),
      MAX_RETRY_DELAY_MS
    );
  }

  private static isRateLimitError(error: unknown): boolean {
    const status = (error as { status?: number })?.status;

    const message =
      error instanceof Error ? error.message : String(error);

    return (
      [429, 500, 502, 503, 504].includes(status ?? 0) ||
      message.includes('429') ||
      message.includes('RESOURCE_EXHAUSTED') ||
      message.includes('503') ||
      message.includes('UNAVAILABLE') ||
      message.includes('SERVICE_UNAVAILABLE')
    );
  }

  /**
   * Ingest a legal document.
   * New sources remain pending and unverified until approval.
   */
  static async ingestDocument(
    extractedText: string,
    metadata: LegalSourceMetadata
  ): Promise<boolean> {
    if (!extractedText?.trim()) {
      throw new Error('Legal document text cannot be empty');
    }

    if (!metadata?.title?.trim() || !metadata?.authority?.trim()) {
      throw new Error('Source title and authority are required');
    }

    if (
      metadata.effectiveFrom &&
      metadata.effectiveTo &&
      metadata.effectiveFrom > metadata.effectiveTo
    ) {
      throw new Error('Invalid legal source effective date range');
    }

    const chunks = this.chunkText(extractedText);

    if (chunks.length === 0) {
      throw new Error('No usable text chunks were generated');
    }

    console.log(
      `[RAG] Ingesting "${metadata.title}" (${chunks.length} chunks)`
    );

    const embeddedChunks: EmbeddedChunk[] = [];

    for (const [index, content] of chunks.entries()) {
      if (index > 0) {
        await sleep(EMBEDDING_DELAY_MS);
      }

      console.log(
        `[RAG] Embedding chunk ${index + 1}/${chunks.length}`
      );

      const embedding = await this.getEmbedding(
        content,
        'document',
        metadata.title
      );

      if (
        embedding.length !== EMBEDDING_DIMENSIONS ||
        !embedding.every(Number.isFinite)
      ) {
        throw new Error(`Invalid embedding for chunk ${index}`);
      }

      embeddedChunks.push({
        index,
        content,
        embedding
      });
    }

    await prisma.$transaction(async tx => {
      const source = await tx.legalSource.create({
        data: {
          title: metadata.title.trim(),
          authority: metadata.authority.trim(),
          actName: metadata.actName,
          jurisdiction: metadata.jurisdiction || 'India',
          officialUrl: metadata.officialUrl,
          language: metadata.language || 'en',
          effectiveFrom: metadata.effectiveFrom,
          effectiveTo: metadata.effectiveTo,
          reviewStatus: LegalSourceReviewStatus.PENDING,
          verified: false
        }
      });

      for (const chunk of embeddedChunks) {
        const vector = `[${chunk.embedding.join(',')}]`;

        await tx.$executeRaw`
          INSERT INTO "LegalChunk"
            ("id", "sourceId", "chunkIndex", "content", "embedding", "createdAt")
          VALUES (
            ${randomUUID()},
            ${source.id},
            ${chunk.index},
            ${chunk.content},
            ${vector}::vector,
            NOW()
          )
        `;
      }
    });

    console.log(
      `[RAG] Successfully stored ${chunks.length} chunks`
    );

    return true;
  }

  /**
   * Split document text into overlapping word-based chunks.
   */
  static chunkText(
    text: string,
    maxTokens: number = DEFAULT_CHUNK_SIZE
  ): string[] {
    if (!text?.trim()) {
      return [];
    }

    if (
      !Number.isInteger(maxTokens) ||
      maxTokens <= CHUNK_OVERLAP
    ) {
      throw new Error(
        `Chunk size must be an integer greater than ${CHUNK_OVERLAP}`
      );
    }

    const words = text.trim().split(/\s+/);
    const chunks: string[] = [];
    const step = maxTokens - CHUNK_OVERLAP;

    for (let i = 0; i < words.length; i += step) {
      const chunk = words
        .slice(i, i + maxTokens)
        .join(' ')
        .trim();

      if (chunk) {
        chunks.push(chunk);
      }
    }

    return chunks;
  }

  /**
   * Generate a 768-dimensional Gemini embedding.
   */
  static async getEmbedding(
    text: string,
    type: 'query' | 'document' = 'query',
    title?: string
  ): Promise<number[]> {
    const apiKey = process.env.AI_API_KEY;

    if (!apiKey) {
      throw new Error('AI_API_KEY is not configured');
    }

    if (!text?.trim()) {
      throw new Error(
        'Cannot generate an embedding for empty text'
      );
    }

    const ai = new GoogleGenAI({ apiKey });

    const input =
      type === 'query'
        ? `task: search result | query: ${text}`
        : `title: ${title?.trim() || 'none'} | text: ${text}`;

    for (
      let attempt = 0;
      attempt <= MAX_EMBEDDING_RETRIES;
      attempt++
    ) {
      try {
        const response = await ai.models.embedContent({
          model: EMBEDDING_MODEL,
          contents: input,
          config: {
            outputDimensionality: EMBEDDING_DIMENSIONS
          }
        });

        const values = response.embeddings?.[0]?.values;

        if (
          !values ||
          values.length !== EMBEDDING_DIMENSIONS ||
          !values.every(Number.isFinite)
        ) {
          throw new Error('Gemini returned an invalid embedding');
        }

        return values;
      } catch (error) {
        if (
          !this.isRateLimitError(error) ||
          attempt === MAX_EMBEDDING_RETRIES
        ) {
          throw error;
        }

        const delayMs = this.getRetryDelay(error, attempt);

        console.warn(
          `[RAG] Gemini rate limit reached. ` +
          `Retry ${attempt + 1}/${MAX_EMBEDDING_RETRIES} ` +
          `after ${Math.ceil(delayMs / 1000)} seconds.`
        );

        await sleep(delayMs);
      }
    }

    throw new Error('Embedding generation failed after retries');
  }

  /**
   * Retrieve approved and verified legal chunks.
   *
   * Similarity = 1 - cosine distance.
   * No relevance threshold is applied until evaluation.
   */
  static async retrieveRelevantSources(
    query: string,
    limit: number = 3
  ): Promise<KnowledgeSource[]> {
    console.log('[RAG] retrieveRelevantSources called:', query);

    if (!query?.trim()) {
      return [];
    }

    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error('Retrieval limit must be a positive integer');
    }

    const safeLimit = Math.min(limit, MAX_RETRIEVAL_LIMIT);

    try {
      const embedding = await this.getEmbedding(query, 'query');
      const vector = `[${embedding.join(',')}]`;

      const results = await prisma.$queryRaw<RetrievedChunk[]>`
        SELECT
          lc."id" AS "id",
          ls."title" AS "title",
          ls."authority" AS "authority",
          ls."actName" AS "actName",
          lc."content" AS "content",
          ls."officialUrl" AS "officialUrl",
          ls."version" AS "version",
          ls."effectiveFrom" AS "effectiveFrom",
          ls."effectiveTo" AS "effectiveTo",
          ls."reviewStatus"::text AS "reviewStatus",
          (
            1 - (lc."embedding" <=> ${vector}::vector)
          )::float8 AS "similarity"
        FROM "LegalChunk" lc
        INNER JOIN "LegalSource" ls
          ON ls."id" = lc."sourceId"
        WHERE
          ls."verified" = true
          AND ls."reviewStatus" = 'APPROVED'
          AND lc."embedding" IS NOT NULL
        ORDER BY
          lc."embedding" <=> ${vector}::vector
        LIMIT ${safeLimit}
      `;

      // Temporary diagnostic: inspect the actual retrieved legal text.
      console.log('\n========== RAG RETRIEVED CHUNKS ==========');

      console.table(
        results.map((item, index) => {
          const sectionMatches = item.content.match(
            /section\s+\d+[A-Z]*/gi
          );

          return {
            rank: index + 1,
            similarity: Number(item.similarity.toFixed(4)),
            section: sectionMatches
              ? [...new Set(sectionMatches)].join(', ')
              : 'Not detected',
            chunkId: item.id,
            preview: item.content
              .slice(0, 500)
              .replace(/\s+/g, ' ')
          };
        })
      );

      console.log('========== END RAG RETRIEVED CHUNKS ==========\n');

      console.info(
        '[RAG] Retrieval similarity scores:',
        results.map(item => ({
          source: item.title,
          chunkId: item.id,
          similarity: Number(item.similarity.toFixed(4))
        }))
      );

      return results.map(item => ({
        id: item.id,
        title: item.title,
        content: item.content,
        authority: item.authority,
        actName: item.actName,
        version: item.version,
        effectiveFrom: item.effectiveFrom,
        effectiveTo: item.effectiveTo,
        reviewStatus: item.reviewStatus,
        similarity: Number(item.similarity),
        citation: [
          item.authority,
          item.actName || item.title,
          `Version ${item.version}`
        ].join(', '),
        ...(item.officialUrl
          ? { url: item.officialUrl }
          : {})
      }));
    } catch (error: unknown) {
      console.error('[RAG Retrieval Original Error]');

      if (error instanceof Error) {
        console.error('Message:', error.message);
        console.error('Stack:', error.stack);
      } else {
        console.error('Unknown error:', error);
      }

      throw error;
    }
  }
}