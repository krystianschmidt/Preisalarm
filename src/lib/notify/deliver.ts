/** Sends a message at once, or has it held back while the phone is to be silent. */
import type { DbExecutor } from "@/db/index";
import { readSetting } from "@/db/settings";
import { usedTimeZone } from "@/lib/config";

import {
  sendNotification,
  type DeliveryResult,
  type Notification,
  type NtfyDeps,
} from "./ntfy";
import { quietUntil } from "./quiet";

export interface Delivery {
  result: DeliveryResult;
  sentAt: Date;
  /** Until when the notification server keeps it. Null: it went straight on. */
  heldUntil: Date | null;
}

export async function deliver(
  db: DbExecutor,
  notification: Notification,
  deps: NtfyDeps = {},
): Promise<Delivery> {
  const sentAt = new Date();
  const heldUntil = quietUntil(
    readSetting(db, "quietHours"),
    sentAt,
    usedTimeZone(deps.env ?? process.env),
  );
  const result = await sendNotification(
    heldUntil === null
      ? notification
      : { ...notification, deliverAt: heldUntil },
    deps,
  );
  return { result, sentAt, heldUntil };
}
