-- رابط معاينة للدخول بدون باسورد (بيتولّد ويتقفل من الإعدادات)
ALTER TABLE "Firm" ADD COLUMN "previewEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Firm" ADD COLUMN "previewTokenHash" TEXT;
ALTER TABLE "Firm" ADD COLUMN "previewExpiresAt" TIMESTAMP(3);
