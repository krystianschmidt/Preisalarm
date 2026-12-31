import { MATCHED_ATTRIBUTE_KEYS } from "../../src/lib/match/attributes";

/** One value each matcher can read. */
export const READABLE_VALUES: Record<string, string> = {
  size: "205/55 R16",
  season: "winter",
  condition: "new",
  load_index: "91H",
};

const missing = MATCHED_ATTRIBUTE_KEYS.filter(
  (key) => !Object.hasOwn(READABLE_VALUES, key),
);
if (missing.length > 0) {
  throw new Error(`tests/helpers/attributes.ts: kein Wert für ${missing}`);
}
