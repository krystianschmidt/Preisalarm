/**
 * What stands between the model's output and the database.
 *
 * The rules themselves moved to `src/lib/spec-guard.ts` when a specification
 * became editable by hand. None of them was ever about the model: a required
 * attribute key with no matcher escalates every offer forever whether a model
 * invented it or a person typed it, and a sixth search query costs the same
 * metered request either way. Two copies of that check would drift the moment
 * a matcher is added, and the stale copy's failure is a product that can never
 * be reviewed.
 *
 * This module remains as the chat's name for them, so the definition path
 * reads as what it is rather than reaching past itself.
 */
export {
  MAX_SEARCH_QUERIES,
  describeCheckableAttributes,
  guardSpecInput as guardProducedSpec,
  type GuardResult,
} from "@/lib/spec-guard";
