-- ملاحظات القضايا المكتوبة أوفلاين: مفتاح العميل بيمنع التكرار عند إعادة المزامنة
ALTER TABLE "CaseNote" ADD COLUMN "clientKey" TEXT;
CREATE UNIQUE INDEX "CaseNote_clientKey_key" ON "CaseNote"("clientKey");
