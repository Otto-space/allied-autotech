import { z } from "zod";

export const supplyTaxCategorySchema = z.enum([
  "STANDARD_7_5",
  "ZERO_RATED_0",
  "EXEMPT",
  "UNCLASSIFIED",
]);

export const taxClassificationParamsSchema = z
  .object({
    kind: z.enum(["products", "services"]),
    id: z.uuid(),
  })
  .strict();

export const taxClassificationUpdateSchema = z
  .object({
    category: supplyTaxCategorySchema,
    expectedUpdatedAt: z.iso.datetime({ offset: true, precision: 3 }),
  })
  .strict();

export const taxClassificationEmptyQuerySchema = z.object({}).strict();
export type TaxClassificationUpdateInput = z.infer<
  typeof taxClassificationUpdateSchema
>;
