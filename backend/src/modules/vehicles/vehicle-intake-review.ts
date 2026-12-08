import { fetchWhatsAppPhoto } from "../../providers/messaging/whatsapp-media.js";
import { AppError } from "../../common/errors/app-error.js";
import { env } from "../../config/env.js";
import { z } from "zod";
import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { decryptVehicleIntakePayload } from "../../common/security/mfa-encryption.js";
import { prisma } from "../../config/database.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { lockAccessActor } from "../organization/team-access-security.js";
import { assertVehicleAdministrator } from "./vehicles.policy.js";
import { vehicleNotFound } from "./vehicles.errors.js";

export const intakeQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().uuid().optional(),
  })
  .strict();
export const intakeParamsSchema = z.object({ intakeId: z.string().uuid() }).strict();
const envelope = z
  .object({
    version: z.literal(1),
    keyId: z.string(),
    iv: z.string(),
    ciphertext: z.string(),
    tag: z.string(),
  })
  .strict();
const message = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("text"), text: z.string().max(16384) }),
  z.object({ kind: z.literal("image"), caption: z.string().max(16384).optional() }),
  z.object({ kind: z.literal("unsupported"), messageType: z.string().max(80) }),
]);
const item = z.object({
  id: z.string().uuid(),
  kind: z.string(),
  receivedAt: z.string().datetime(),
});
export const intakeListOutput = z.object({
  items: z.array(item),
  nextCursor: z.string().uuid().optional(),
});
export const intakeDetailOutput = item.extend({ content: message });

function readableIntake() {
  return {
    purgedAt: null,
    ...(env.WHATSAPP_VEHICLE_RETENTION_DAYS === undefined
      ? {}
      : {
          receivedAt: {
            gt: new Date(Date.now() - env.WHATSAPP_VEHICLE_RETENTION_DAYS * 86400000),
          },
        }),
  };
}

export async function listVehicleIntake(
  actor: AuthenticatedActor,
  query: z.infer<typeof intakeQuerySchema>,
  context: RequestSecurityContext,
) {
  assertVehicleAdministrator(actor);
  return prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    if (
      query.cursor &&
      !(await tx.vehicleIntakeMessage.findFirst({
        where: { id: query.cursor, ...readableIntake() },
        select: { id: true },
      }))
    )
      throw vehicleNotFound();
    const rows = await tx.vehicleIntakeMessage.findMany({
      where: readableIntake(),
      select: { id: true, kind: true, receivedAt: true },
      orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const items = rows
      .slice(0, query.limit)
      .map((row) => ({ ...row, receivedAt: row.receivedAt.toISOString() }));
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "READ",
      entityType: "USER",
      entityId: actor.userId,
      newValues: { resource: "VEHICLE_INTAKE_LIST", resultCount: items.length },
      context,
    });
    return {
      items,
      ...(rows.length > query.limit ? { nextCursor: items.at(-1)!.id } : {}),
    };
  });
}

export async function getVehicleIntake(
  actor: AuthenticatedActor,
  id: string,
  context: RequestSecurityContext,
) {
  assertVehicleAdministrator(actor);
  return prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    const row = await tx.vehicleIntakeMessage.findFirst({
      where: { id, ...readableIntake() },
      select: {
        id: true,
        kind: true,
        receivedAt: true,
        providerKeyHash: true,
        encryptedPayload: true,
      },
    });
    if (!row) throw vehicleNotFound();
    const content = message.parse(
      decryptVehicleIntakePayload(
        envelope.parse(row.encryptedPayload),
        row.providerKeyHash,
      ),
    );
    if (content.kind !== row.kind) throw new Error("Vehicle intake data is invalid");
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "READ",
      entityType: "USER",
      entityId: actor.userId,
      newValues: { resource: "VEHICLE_INTAKE_MESSAGE", intakeId: id },
      context,
    });
    return {
      id: row.id,
      kind: row.kind,
      receivedAt: row.receivedAt.toISOString(),
      content,
    };
  });
}

/** Provider IO is outside transactions. Recheck actor, message and retention before returning bytes. */
export async function getVehicleIntakePhoto(
  actor: AuthenticatedActor,
  id: string,
  context: RequestSecurityContext,
) {
  assertVehicleAdministrator(actor);
  if (
    !env.WHATSAPP_VEHICLE_INTAKE_ENABLED ||
    !env.WHATSAPP_MEDIA_ACCESS_TOKEN ||
    !env.WHATSAPP_GRAPH_API_VERSION ||
    !env.WHATSAPP_PHONE_NUMBER_ID
  )
    throw new AppError({
      code: "PROVIDER_UNAVAILABLE",
      message: "WhatsApp photo retrieval is unavailable",
      statusCode: 503,
    });
  const initial = await prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    const row = await tx.vehicleIntakeMessage.findFirst({
      where: { id, kind: "image", ...readableIntake() },
      select: { providerKeyHash: true, encryptedPayload: true },
    });
    if (!row) throw vehicleNotFound();
    const data = z
      .object({
        kind: z.literal("image"),
        mediaId: z.string(),
        mimeType: z.string(),
        sha256: z.string(),
      })
      .parse(
        decryptVehicleIntakePayload(
          envelope.parse(row.encryptedPayload),
          row.providerKeyHash,
        ),
      );
    return { row, data };
  });
  let photo: Awaited<ReturnType<typeof fetchWhatsAppPhoto>>;
  try {
    photo = await fetchWhatsAppPhoto(initial.data, {
      token: env.WHATSAPP_MEDIA_ACCESS_TOKEN,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      apiVersion: env.WHATSAPP_GRAPH_API_VERSION,
    });
  } catch {
    throw new AppError({
      code: "PROVIDER_UNAVAILABLE",
      message: "WhatsApp photo retrieval is unavailable",
      statusCode: 503,
    });
  }
  await prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    const current = await tx.vehicleIntakeMessage.findFirst({
      where: { id, kind: "image", ...readableIntake() },
      select: { providerKeyHash: true, encryptedPayload: true },
    });
    if (
      !current ||
      current.providerKeyHash !== initial.row.providerKeyHash ||
      JSON.stringify(current.encryptedPayload) !==
        JSON.stringify(initial.row.encryptedPayload)
    )
      throw vehicleNotFound();
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "READ",
      entityType: "USER",
      entityId: actor.userId,
      newValues: { resource: "VEHICLE_INTAKE_PHOTO", intakeId: id },
      context,
    });
  });
  return photo.bytes;
}
