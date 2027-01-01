"use server";

import { getDb } from "@/db/index";
import { requestJob } from "@/db/jobs";
import { requestReading } from "@/db/mutations";
import { selectActiveProducts } from "@/db/queries";
import { assistantSettingSchema, writeSetting } from "@/db/settings";
import { refreshAfter } from "@/lib/actions";
import { refuse, type WriteResult } from "@/lib/refusal";
import { searchTimesSchema } from "@/lib/schedule";

/** The worker notices within seconds and needs no restart. */
export async function saveSearchTimesAction(
  times: unknown,
): Promise<WriteResult> {
  const parsed = searchTimesSchema.safeParse(times);
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message ?? "Keine gültige Uhrzeit.");
  }
  writeSetting(getDb(), "schedule", { times: parsed.data });
  return refreshAfter({ ok: true });
}

/**
 * Costs money from here on, up to the limit that is saved with it.
 *
 * Switched on, it reads what has been found already. Until tomorrow nobody
 * could tell what it is good for.
 */
export async function saveAssistantAction(
  setting: unknown,
): Promise<WriteResult> {
  const parsed = assistantSettingSchema.safeParse(setting);
  if (!parsed.success) {
    return refuse("Das Limit muss zwischen 0,50 und 100 $ liegen.");
  }
  const db = getDb();
  writeSetting(db, "assistant", parsed.data);
  for (const product of selectActiveProducts(db)) {
    requestReading(db, product.id);
  }
  return refreshAfter({ ok: true });
}

/** The worker sends it: only it knows the topic. */
export async function requestTestMessageAction(): Promise<WriteResult> {
  requestJob(getDb(), { kind: "test-message", productId: null });
  return refreshAfter({ ok: true });
}
