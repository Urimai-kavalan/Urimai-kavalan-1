-- Add legal source review status
CREATE TYPE "LegalSourceReviewStatus" AS ENUM (
  'PENDING',
  'APPROVED',
  'REJECTED'
);

ALTER TABLE "LegalSource"
ADD COLUMN "reviewStatus" "LegalSourceReviewStatus"
NOT NULL DEFAULT 'PENDING';