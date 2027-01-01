/**
 * What the user set in the app, as opposed to what the environment holds.
 *
 * Operating values only. A key or a topic never goes here: it would then be in
 * every copy of the database.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";

import { LEVELS } from "@/lib/assistant/levels";
import { quietHoursSchema } from "@/lib/notify/quiet";
import {
  resolveSchedule,
  searchTimesSchema,
  type Schedule,
} from "@/lib/schedule";

import type { DbExecutor } from "./index";
import { settings } from "./schema";

/** Off until somebody switches it on, because it costs money. */
export const assistantSettingSchema = z.object({
  enabled: z.boolean(),
  level: z.enum(LEVELS),
  /** In US dollars, which is what the provider bills in. */
  monthlyLimit: z.number().min(0.5).max(100),
});

/** Names every device takes for itself, the phone included. */
const THIS_DEVICE = /^(?:localhost|127\.[\d.]+|0\.0\.0\.0|\[::1?\])$/;

/** Where the user reaches this application, without a path behind it. */
export const appAddressSchema = z
  .url({ protocol: /^https?$/, error: "Das ist keine Webadresse." })
  // Asked about an address that is none as well, so it must not fail on one.
  .refine((address) => !THIS_DEVICE.test(URL.parse(address)?.hostname ?? ""), {
    message:
      "Diese Adresse gilt nur auf diesem Gerät. Öffne die Seite so, wie dein Handy sie erreicht, am besten gleich auf dem Handy.",
  })
  .transform((address) => new URL(address).origin);

const SETTINGS = {
  schedule: z.object({ times: searchTimesSchema }),
  assistant: assistantSettingSchema,
  /** When no message may arrive. Null: any time. */
  quietHours: quietHoursSchema.nullable(),
  /** For the way from a message back here. Null: it has none. */
  appAddress: appAddressSchema.nullable(),
  /** Whether an offer's page is opened before the user is asked about it. */
  pages: z.object({ open: z.boolean() }),
};

type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]>;

/**
 * A stored value, or null while the default applies.
 *
 * One that can no longer be read counts as not set. The screen shows what
 * applies, so a lost setting is seen there rather than stopping the worker.
 */
export function readSetting<K extends SettingKey>(
  db: DbExecutor,
  key: K,
): SettingValue<K> | null {
  const row = db
    .select({ value: settings.valueJson })
    .from(settings)
    .where(eq(settings.key, key))
    .get();
  if (row === undefined) return null;

  try {
    return SETTINGS[key].parse(JSON.parse(row.value)) as SettingValue<K>;
  } catch {
    return null;
  }
}

/** When the planned searches are: as set here, or else in the environment. */
export function readSchedule(
  db: DbExecutor,
  env: Record<string, string | undefined>,
): Schedule {
  return resolveSchedule(readSetting(db, "schedule")?.times ?? null, env);
}

export function writeSetting<K extends SettingKey>(
  db: DbExecutor,
  key: K,
  value: SettingValue<K>,
  updatedAt = new Date(),
): void {
  const valueJson = JSON.stringify(SETTINGS[key].parse(value));
  db.insert(settings)
    .values({ key, valueJson, updatedAt })
    .onConflictDoUpdate({
      target: settings.key,
      set: { valueJson, updatedAt },
    })
    .run();
}
