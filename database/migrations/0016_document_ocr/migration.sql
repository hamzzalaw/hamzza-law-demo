-- AlterTable
ALTER TABLE "Document" ADD COLUMN "ocrStatus" TEXT NOT NULL DEFAULT 'pending',
ADD COLUMN "ocrText" TEXT,
ADD COLUMN "ocrLanguage" TEXT,
ADD COLUMN "ocrUpdatedAt" TIMESTAMP(3);
