-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "authorizationExpiresAt" TIMESTAMP(3),
ADD COLUMN     "reauthorizedCount" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Payment_status_authorizationExpiresAt_idx" ON "Payment"("status", "authorizationExpiresAt");
