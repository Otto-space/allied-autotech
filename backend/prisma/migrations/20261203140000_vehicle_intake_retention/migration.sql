ALTER TABLE "VehicleIntakeMessage" ADD COLUMN "purgedAt" TIMESTAMP(3);
CREATE INDEX "VehicleIntakeMessage_purge_queue_idx" ON "VehicleIntakeMessage" ("receivedAt", "id") WHERE "purgedAt" IS NULL;
