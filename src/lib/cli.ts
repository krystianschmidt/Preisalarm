/**
 * What a command started by hand needs and Next.js does for the app.
 *
 * One implementation for the worker, the migration, the seed and the scripts.
 * There used to be several `.env` readers, none of which dropped a trailing
 * comment the way Next.js does — so app and worker could read two different
 * keys out of the same line.
 */
import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * Loads `.env` from the directory the command runs in.
 *
 * A variable that is already set wins over the file, so a real environment —
 * a container's, for example — beats a file that happens to lie around.
 */
export function loadEnvFile(path = ".env"): void {
  if (existsSync(path)) process.loadEnvFile(path);
}

/**
 * Whether this module is the file that was started, not one it imports.
 *
 * Pass `import.meta.url`. Both sides are turned into real paths first: a URL
 * escapes spaces and umlauts, so comparing it with a path as text fails in any
 * folder that has them — and the command then does nothing, silently.
 */
export function isEntryPoint(
  moduleUrl: string,
  started = process.argv[1],
): boolean {
  return (
    started !== undefined && realpathSync(started) === fileURLToPath(moduleUrl)
  );
}
