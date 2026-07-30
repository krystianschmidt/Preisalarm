/**
 * One decision about whether something is configured.
 *
 * The worker's startup report and the settings screen both answer this
 * question, and they must not answer it differently. Two implementations begin
 * identical and drift on the edges — an empty string, a value that is only
 * whitespace, a placeholder left over from `.env.example` — and the drift
 * surfaces as a screen reporting that everything is in order while the worker
 * reports that nothing works, with no way for the reader to tell which is
 * right.
 *
 * Only the *decision* lives here. The German prose differs by audience: the
 * worker writes terminal lines, the screen writes UI copy, and merging those
 * would give one of them the other's voice.
 */

/** The values that are secret. Named so a caller cannot invent a key. */
export type CredentialKey = "SERPAPI_KEY" | "NTFY_TOPIC" | "ANTHROPIC_API_KEY";

export interface ConfigEnv {
  // Index signature so `process.env` is assignable: TypeScript treats an
  // all-optional interface as a weak type and rejects it otherwise.
  [key: string]: string | undefined;
}

/**
 * Whether a variable holds a usable value.
 *
 * Whitespace counts as absent. A key of three spaces would otherwise read as
 * configured on the screen and fail on every request — the exact shape of
 * "looks healthy while failing nightly" that the startup report exists to
 * prevent.
 */
export function isConfigured(env: ConfigEnv, key: string): boolean {
  return Boolean(env[key]?.trim());
}
