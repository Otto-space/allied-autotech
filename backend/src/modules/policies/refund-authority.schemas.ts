import { z } from "zod";

export const refundAuthorityPolicyKey = "refund_authority";
export const supervisorRefundLimitKobo = 10_000_000n;

export const refundAuthoritySettingsSchema = z
  .object({
    operationsSupervisorUserId: z.uuid(),
    managingDirectorUserId: z.uuid(),
    supervisorLimitKobo: z.literal("10000000"),
  })
  .strict()
  .refine(
    (settings) => settings.operationsSupervisorUserId !== settings.managingDirectorUserId,
    "The supervisor and managing director must be distinct accounts",
  );
