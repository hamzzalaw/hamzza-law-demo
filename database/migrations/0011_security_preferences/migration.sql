-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lockoutEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "loginAuditEnabled" BOOLEAN NOT NULL DEFAULT true;
