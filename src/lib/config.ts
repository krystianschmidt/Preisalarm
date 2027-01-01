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

/**
 * The time zone the schedule is read in.
 *
 * Stated rather than inherited. A cron expression is an instruction about a
 * local hour, and once the worker's clock need not be the operator's clock —
 * the ordinary case for a container — an unstated zone means the run happens at
 * an hour nobody chose, with nothing failing to reveal it.
 *
 * `WORKER_TZ` before `TZ`: the second is the whole process's clock and may be
 * set by the platform for other reasons, so an explicit setting must win.
 */
export const DEFAULT_TIME_ZONE = "Europe/Berlin";

export type TimeZoneSource = "WORKER_TZ" | "TZ" | "default";

export type TimeZoneResolution =
  | { valid: true; zone: string; source: TimeZoneSource }
  | {
      valid: false;
      requested: string;
      source: Exclude<TimeZoneSource, "default">;
    };

/** Whether the runtime knows the zone. The only available check. */
function isKnownTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("de-DE", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves the configured zone, or reports that it is unusable.
 *
 * An unknown name is never quietly replaced by the default: silently running
 * six hours off is worse than refusing to start, because only one of the two
 * gets noticed.
 */
export function resolveTimeZone(env: ConfigEnv): TimeZoneResolution {
  for (const key of ["WORKER_TZ", "TZ"] as const) {
    const requested = env[key]?.trim();
    if (!requested) continue;
    return isKnownTimeZone(requested)
      ? { valid: true, zone: requested, source: key }
      : { valid: false, requested, source: key };
  }

  return { valid: true, zone: DEFAULT_TIME_ZONE, source: "default" };
}

/**
 * The same for whoever needs some zone to go on. With an unknown one the worker
 * does not start, so there is no schedule this could misstate.
 */
export function usedTimeZone(env: ConfigEnv): string {
  const resolved = resolveTimeZone(env);
  return resolved.valid ? resolved.zone : DEFAULT_TIME_ZONE;
}
