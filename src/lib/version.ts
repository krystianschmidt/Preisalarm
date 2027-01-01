import type { ConfigEnv } from "./config";

/**
 * Which state of the program is running, in the user's words.
 *
 * `APP_VERSION` is written into the image when it is built, in the form
 * `git describe` gives: the version tag alone, or with the number of commits
 * since and the commit itself. Nothing is guessed from `package.json`: its
 * number stays the same for every commit between two versions.
 */
export function describeVersion(env: ConfigEnv = process.env): string {
  const built = env["APP_VERSION"]?.trim() ?? "";
  if (built === "") return "Selbst gebaut";

  const since = /^v?(.+)-(\d+)-g([0-9a-f]+)$/.exec(built);
  if (since !== null) {
    const [, version, count, commit] = since;
    const changes = count === "1" ? "1 Änderung" : `${count} Änderungen`;
    return `Version ${version} + ${changes} (${commit})`;
  }
  // Without any tag, `git describe --always` answers with the commit alone.
  return /^[0-9a-f]{7,40}$/.test(built)
    ? `Stand ${built}`
    : `Version ${built.replace(/^v/, "")}`;
}
