DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_type
    WHERE typname = 'LegalSourceReviewStatus'
  ) THEN
    CREATE TYPE "LegalSourceReviewStatus" AS ENUM (
      'PENDING',
      'APPROVED',
      'REJECTED'
    );
  END IF;
END
$$;

ALTER TABLE "LegalSource"
ADD COLUMN IF NOT EXISTS "reviewStatus" "LegalSourceReviewStatus"
NOT NULL DEFAULT 'PENDING';