-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "partyId" TEXT;

-- CreateIndex
CREATE INDEX "Document_partyId_idx" ON "Document"("partyId");

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "CaseParty"("id") ON DELETE SET NULL ON UPDATE CASCADE;

