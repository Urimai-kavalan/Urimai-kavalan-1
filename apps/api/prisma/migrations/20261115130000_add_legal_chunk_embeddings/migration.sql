-- Add Gemini embedding storage to legal chunks
ALTER TABLE "LegalChunk"
ADD COLUMN "embedding" vector(768);

-- Add cosine similarity search index
CREATE INDEX "LegalChunk_embedding_hnsw_idx"
ON "LegalChunk"
USING hnsw ("embedding" vector_cosine_ops);