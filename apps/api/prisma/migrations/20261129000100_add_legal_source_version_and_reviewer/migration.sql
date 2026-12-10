ALTER TABLE "LegalSource"
ADD COLUMN "version" TEXT NOT NULL DEFAULT '1.0',
ADD COLUMN "verifiedBy" TEXT,
ADD COLUMN "verifiedAt" TIMESTAMP(3),
ADD COLUMN "verificationNote" TEXT;

ALTER TABLE "LegalSource"
ADD CONSTRAINT "LegalSource_verifiedBy_fkey"
FOREIGN KEY ("verifiedBy")
REFERENCES "User"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;
