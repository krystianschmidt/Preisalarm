/**
 * What stands between the model's output and the database.
 *
 * The rules themselves live in `src/lib/spec-guard.ts`, because none of them
 * is about the model: they apply to a specification typed by hand just the
 * same.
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
