"use server";

import { getDb } from "@/db/index";
import { requestJob } from "@/db/jobs";
import { requestReading } from "@/db/mutations";
import { selectActiveProducts } from "@/db/queries";
import {
  appAddressSchema,
  assistantSettingSchema,
  writeSetting,
} from "@/db/settings";
import { refreshAfter } from "@/lib/actions";
import { quietHoursSchema } from "@/lib/notify/quiet";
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

/** Whether a run looks up on the page what a title leaves open. */
export async function saveOpensPagesAction(
  open: unknown,
): Promise<WriteResult> {
  if (typeof open !== "boolean") return refuse("Ungültige Einstellung.");
  writeSetting(getDb(), "pages", { open });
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

/** Null for none. A message that is being held back keeps its hour. */
export async function saveQuietHoursAction(
  quietHours: unknown,
): Promise<WriteResult> {
  const parsed = quietHoursSchema.nullable().safeParse(quietHours);
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message ?? "Keine gültige Uhrzeit.");
  }
  writeSetting(getDb(), "quietHours", parsed.data);
  return refreshAfter({ ok: true });
}

/** Where the button below a message leads. Null for no button. */
export async function saveAppAddressAction(
  address: unknown,
): Promise<WriteResult> {
  const parsed = appAddressSchema.nullable().safeParse(address);
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message ?? "Keine Webadresse.");
  }
  writeSetting(getDb(), "appAddress", parsed.data);
  return refreshAfter({ ok: true });
}

/** The worker sends it: only it knows the topic. */
export async function requestTestMessageAction(): Promise<WriteResult> {
  requestJob(getDb(), { kind: "test-message", productId: null });
  return refreshAfter({ ok: true });
}
