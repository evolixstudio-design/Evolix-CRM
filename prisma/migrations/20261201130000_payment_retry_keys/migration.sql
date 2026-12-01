-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "requestHash" TEXT,
ADD COLUMN     "requestKey" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "payments_requestKey_key" ON "payments"("requestKey");
