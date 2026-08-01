/** A synchronous server-side read that either produced real data or failed. */
export type LoadResult<T> =
  { kind: "ready"; data: T } | { kind: "error"; message: string };

/**
 * Capture an expected read-boundary failure without inventing fallback data.
 *
 * The error variant deliberately has no `data`: an empty array or a synthetic
 * zero would let a page turn "we could not read it" into "there is none".
 */
export function captureLoad<T>(load: () => T): LoadResult<T> {
  try {
    return { kind: "ready", data: load() };
  } catch (cause) {
    return {
      kind: "error",
      message: cause instanceof Error ? cause.message : String(cause),
    };
  }
}
