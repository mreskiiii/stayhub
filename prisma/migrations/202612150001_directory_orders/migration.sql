-- CreateEnum
CREATE TYPE "OrderState" AS ENUM ('SUBMITTING', 'PENDING', 'CONFIRMED', 'DECLINED', 'REVIEW', 'CANCELLED');

-- CreateTable
CREATE TABLE "DirectoryOrder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "requestKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "stayKey" TEXT,
    "source" TEXT NOT NULL,
    "placeId" TEXT NOT NULL,
    "hotelId" TEXT NOT NULL,
    "hotelName" TEXT NOT NULL,
    "room" TEXT NOT NULL,
    "checkIn" DATE NOT NULL,
    "checkOut" DATE NOT NULL,
    "guests" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "total" DECIMAL(18,4) NOT NULL,
    "policy" TEXT NOT NULL,
    "status" "OrderState" NOT NULL DEFAULT 'SUBMITTING',
    "orderId" TEXT,
    "confirmation" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DirectoryOrder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryOrder_userId_requestKey_key" ON "DirectoryOrder"("userId", "requestKey");

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryOrder_userId_stayKey_key" ON "DirectoryOrder"("userId", "stayKey");

-- CreateIndex
CREATE UNIQUE INDEX "DirectoryOrder_source_orderId_key" ON "DirectoryOrder"("source", "orderId");

-- AddForeignKey
ALTER TABLE "DirectoryOrder" ADD CONSTRAINT "DirectoryOrder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
