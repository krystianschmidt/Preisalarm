/**
 * What the user set in the app, as opposed to what the environment holds.
 *
 * Operating values only. A key or a topic never goes here: it would then be in
 * every copy of the database.
 */
import { eq } from "drizzle-orm";
import { z } from "zod";

import { searchTimesSchema } from "@/lib/schedule";

import type { DbExecutor } from "./index";
import { settings } from "./schema";

const SETTINGS = {
  schedule: z.object({ times: searchTimesSchema }),
};

type SettingKey = keyof typeof SETTINGS;
type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]>;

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
