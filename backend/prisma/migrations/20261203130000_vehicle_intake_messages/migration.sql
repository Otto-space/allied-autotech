-- Additive inbox for authenticated, deduplicated provider messages. Payloads are encrypted.
CREATE TABLE "VehicleIntakeMessage" (
    "id" UUID NOT NULL,
    "providerKeyHash" CHAR(64) NOT NULL,
    "payloadFingerprint" CHAR(64) NOT NULL,
    "fingerprintKeyId" VARCHAR(120) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "encryptedPayload" JSONB NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "VehicleIntakeMessage_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "VehicleIntakeMessage_kind_check" CHECK ("kind" IN ('text', 'image', 'unsupported'))
);
CREATE UNIQUE INDEX "VehicleIntakeMessage_providerKeyHash_key" ON "VehicleIntakeMessage"("providerKeyHash");
CREATE INDEX "VehicleIntakeMessage_receivedAt_idx" ON "VehicleIntakeMessage"("receivedAt");
