"use server";

import { getDb } from "@/db/index";
import { requestJob } from "@/db/jobs";
import type { MutationResult } from "@/db/mutations";
import { writeSetting } from "@/db/settings";
import { refreshAfter } from "@/lib/actions";
import { refuse } from "@/lib/refusal";
import { searchTimesSchema } from "@/lib/schedule";

/** The worker notices within seconds and needs no restart. */
export async function saveSearchTimesAction(
  times: unknown,
): Promise<MutationResult> {
  const parsed = searchTimesSchema.safeParse(times);
  if (!parsed.success) {
    return refuse(parsed.error.issues[0]?.message ?? "Keine gültige Uhrzeit.");
  }
  writeSetting(getDb(), "schedule", { times: parsed.data });
  return refreshAfter({ ok: true });
}

/** The worker sends it: only it knows the topic. */
export async function requestTestMessageAction(): Promise<MutationResult> {
  requestJob(getDb(), { kind: "test-message", productId: null });
  return refreshAfter({ ok: true });
}
