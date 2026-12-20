import type { AuthenticatedActor } from "../../common/contracts/actor.js";
import type { RequestSecurityContext } from "../../common/contracts/request-security.js";
import { prisma } from "../../config/database.js";
import { appendAuditEvent } from "../audit/audit.service.js";
import { lockAccessActor } from "../organization/team-access-security.js";
import { assertCapability } from "./policies.service.js";
import type { TaxClassificationUpdateInput } from "./tax-classification.schemas.js";
import { paymentConflict } from "../payments/payments.errors.js";

const capability = "FINANCE_POLICY_APPROVE" as const;

export async function readTaxClassificationWorkspace(
  actor: AuthenticatedActor,
  context: RequestSecurityContext,
) {
  return prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    await assertCapability(tx, actor, capability);
    const [
      productCount,
      unclassifiedProductCount,
      serviceCount,
      unclassifiedServiceCount,
      products,
      services,
    ] = await Promise.all([
      tx.product.count({ where: { isActive: true } }),
      tx.product.count({ where: { isActive: true, taxCategory: "UNCLASSIFIED" } }),
      tx.service.count({ where: { isActive: true } }),
      tx.service.count({ where: { isActive: true, taxCategory: "UNCLASSIFIED" } }),
      tx.product.findMany({
        where: { isActive: true, taxCategory: "UNCLASSIFIED" },
        select: { id: true, name: true, sku: true, taxCategory: true, updatedAt: true },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: 100,
      }),
      tx.service.findMany({
        where: { isActive: true, taxCategory: "UNCLASSIFIED" },
        select: { id: true, name: true, slug: true, taxCategory: true, updatedAt: true },
        orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
        take: 100,
      }),
    ]);
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "READ",
      entityType: "USER",
      entityId: actor.userId,
      newValues: {
        resource: "FINANCE_TAX_CLASSIFICATIONS",
        productCount,
        unclassifiedProductCount,
        serviceCount,
        unclassifiedServiceCount,
        listedProducts: products.length,
        listedServices: services.length,
      },
      context,
    });
    return {
      generatedAt: new Date().toISOString(),
      policy: {
        categories: ["STANDARD_7_5", "ZERO_RATED_0", "EXEMPT", "UNCLASSIFIED"],
        standardRateBasisPoints: 750,
        pricesIncludeVat: false,
      },
      products: {
        activeCount: productCount,
        classifiedCount: productCount - unclassifiedProductCount,
        unclassifiedCount: unclassifiedProductCount,
        items: products.map((item) => ({
          ...item,
          updatedAt: item.updatedAt.toISOString(),
        })),
        truncated: unclassifiedProductCount > products.length,
      },
      services: {
        activeCount: serviceCount,
        classifiedCount: serviceCount - unclassifiedServiceCount,
        unclassifiedCount: unclassifiedServiceCount,
        items: services.map((item) => ({
          ...item,
          updatedAt: item.updatedAt.toISOString(),
        })),
        truncated: unclassifiedServiceCount > services.length,
      },
    };
  });
}

export async function updateTaxClassification(
  actor: AuthenticatedActor,
  kind: "products" | "services",
  id: string,
  input: TaxClassificationUpdateInput,
  context: RequestSecurityContext,
) {
  return prisma.$transaction(async (tx) => {
    await lockAccessActor(tx, actor);
    await assertCapability(tx, actor, capability);
    const expectedUpdatedAt = new Date(input.expectedUpdatedAt);
    const reviewedAt = input.category === "UNCLASSIFIED" ? null : new Date();

    if (kind === "products") {
      await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${id}::uuid FOR UPDATE`;
      const current = await tx.product.findUnique({
        where: { id },
        select: { id: true, name: true, sku: true, taxCategory: true, updatedAt: true },
      });
      if (!current)
        throw paymentConflict("Product tax-classification target is unavailable");
      if (current.updatedAt.getTime() !== expectedUpdatedAt.getTime())
        throw paymentConflict(
          "Product changed; refresh the tax-classification workspace",
        );
      const updated = await tx.product.updateMany({
        where: { id, updatedAt: current.updatedAt },
        data: { taxCategory: input.category, taxReviewedAt: reviewedAt },
      });
      if (updated.count !== 1)
        throw paymentConflict(
          "Product changed; refresh the tax-classification workspace",
        );
      await appendAuditEvent(tx, {
        actorUserId: actor.userId,
        action: "STATUS_CHANGE",
        entityType: "PRODUCT",
        entityId: id,
        oldValues: { taxCategory: current.taxCategory },
        newValues: {
          taxCategory: input.category,
          taxReviewedAt: reviewedAt?.toISOString() ?? null,
        },
        context,
      });
      return {
        kind,
        id,
        name: current.name,
        reference: current.sku,
        previousCategory: current.taxCategory,
        category: input.category,
        reviewedAt: reviewedAt?.toISOString() ?? null,
      };
    }

    await tx.$queryRaw`SELECT "id" FROM "Service" WHERE "id" = ${id}::uuid FOR UPDATE`;
    const current = await tx.service.findUnique({
      where: { id },
      select: { id: true, name: true, slug: true, taxCategory: true, updatedAt: true },
    });
    if (!current)
      throw paymentConflict("Service tax-classification target is unavailable");
    if (current.updatedAt.getTime() !== expectedUpdatedAt.getTime())
      throw paymentConflict("Service changed; refresh the tax-classification workspace");
    const updated = await tx.service.updateMany({
      where: { id, updatedAt: current.updatedAt },
      data: { taxCategory: input.category, taxReviewedAt: reviewedAt },
    });
    if (updated.count !== 1)
      throw paymentConflict("Service changed; refresh the tax-classification workspace");
    await appendAuditEvent(tx, {
      actorUserId: actor.userId,
      action: "STATUS_CHANGE",
      entityType: "SERVICE",
      entityId: id,
      oldValues: { taxCategory: current.taxCategory },
      newValues: {
        taxCategory: input.category,
        taxReviewedAt: reviewedAt?.toISOString() ?? null,
      },
      context,
    });
    return {
      kind,
      id,
      name: current.name,
      reference: current.slug,
      previousCategory: current.taxCategory,
      category: input.category,
      reviewedAt: reviewedAt?.toISOString() ?? null,
    };
  });
}
