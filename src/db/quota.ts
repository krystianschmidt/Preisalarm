/** What the search provider last said about the searches that are left. */
import type { SearchQuota } from "@/lib/search/account";

import type { DbExecutor } from "./index";
import { providerQuota, type ProviderQuotaRow } from "./schema";

export function storeQuota(
  db: DbExecutor,
  quota: SearchQuota,
  checkedAt = new Date(),
): void {
  const row = { ...quota, checkedAt };
  db.insert(providerQuota)
    .values({ singleton: 1, ...row })
    .onConflictDoUpdate({ target: providerQuota.singleton, set: row })
    .run();
}

export function readQuota(db: DbExecutor): ProviderQuotaRow | null {
  return db.select().from(providerQuota).get() ?? null;
}
