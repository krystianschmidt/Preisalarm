/** What is remembered about the models a product was found as. */
import { eq } from "drizzle-orm";

import { parseModelDetails, type ModelDetails } from "@/lib/model-details";

import type { DbExecutor } from "./index";
import { models } from "./schema";

/**
 * Stands for the product itself where it is one model: its offers name none.
 */
export const THE_PRODUCT = "";

export interface KnownModel {
  key: string;
  name: string;
  excluded: boolean;
  details: ModelDetails | null;
  fetchedAt: Date | null;
}

export function selectModels(
  db: DbExecutor,
  productId: number,
): Map<string, KnownModel> {
  const rows = db
    .select()
    .from(models)
    .where(eq(models.productId, productId))
    .all();
  return new Map(
    rows.map(({ key, name, excluded, detailsJson, fetchedAt }) => [
      key,
      {
        key,
        name,
        excluded,
        details: parseModelDetails(detailsJson),
        fetchedAt,
      },
    ]),
  );
}

export function storeModelDetails(
  db: DbExecutor,
  productId: number,
  { key, name }: { key: string; name: string },
  details: ModelDetails,
  fetchedAt: Date,
): void {
  const found = { detailsJson: JSON.stringify(details), fetchedAt };
  db.insert(models)
    .values({ productId, key, name, ...found })
    .onConflictDoUpdate({ target: [models.productId, models.key], set: found })
    .run();
}
