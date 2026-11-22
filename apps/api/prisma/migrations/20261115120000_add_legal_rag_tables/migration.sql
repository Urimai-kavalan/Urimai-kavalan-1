-- CreateTable
CREATE TABLE "LegalSource" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authority" TEXT NOT NULL,
    "actName" TEXT,
    "jurisdiction" TEXT NOT NULL DEFAULT 'India',
    "officialUrl" TEXT,
    "language" TEXT NOT NULL DEFAULT 'en',
    "effectiveFrom" TIMESTAMP(3),
    "effectiveTo" TIMESTAMP(3),
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LegalSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LegalChunk" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegalChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LegalChunk_sourceId_idx" ON "LegalChunk"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "LegalChunk_sourceId_chunkIndex_key" ON "LegalChunk"("sourceId", "chunkIndex");

-- AddForeignKey
ALTER TABLE "LegalChunk" ADD CONSTRAINT "LegalChunk_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "LegalSource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
