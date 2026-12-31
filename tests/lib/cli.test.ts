import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { isEntryPoint, loadEnvFile } from "../../src/lib/cli";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "preisalarm-cli-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("recognising the file that was started", () => {
  it("works below a folder with spaces and umlauts", () => {
    // The previous check compared a URL with a path as text. "Ümläut" is
    // "%C3%9C…" in one and not in the other, so `pnpm db:seed` in such a
    // folder did nothing, printed nothing and reported success.
    const folder = join(dir, "Mein Ordner – Ümläute");
    const script = join(folder, "seed.ts");
    mkdirSync(folder);
    writeFileSync(script, "");

    expect(isEntryPoint(pathToFileURL(script).href, script)).toBe(true);
  });

  it("does not mistake an import for the started file", () => {
    const started = join(dir, "seed.ts");
    const imported = join(dir, "migrate.ts");
    writeFileSync(started, "");
    writeFileSync(imported, "");

    expect(isEntryPoint(pathToFileURL(imported).href, started)).toBe(false);
  });
});

describe("reading .env", () => {
  const KEYS = ["CLI_TEST_PLAIN", "CLI_TEST_COMMENT", "CLI_TEST_SET"];
  afterEach(() => {
    for (const key of KEYS) delete process.env[key];
  });

  function write(...lines: string[]): string {
    const path = join(dir, ".env");
    writeFileSync(path, lines.join("\n"));
    return path;
  }

  it("reads a value the way the app does, comment and all", () => {
    // Next.js drops the comment. A worker that kept it would send
    // "abc # mein Schlüssel" as the key and fail every night, while the
    // settings screen reported everything in order.
    loadEnvFile(
      write("CLI_TEST_PLAIN=abc", "CLI_TEST_COMMENT=abc # mein Schlüssel"),
    );

    expect(process.env["CLI_TEST_PLAIN"]).toBe("abc");
    expect(process.env["CLI_TEST_COMMENT"]).toBe("abc");
  });

  it("lets the real environment win over the file", () => {
    process.env["CLI_TEST_SET"] = "aus der Umgebung";

    loadEnvFile(write("CLI_TEST_SET=aus der Datei"));

    expect(process.env["CLI_TEST_SET"]).toBe("aus der Umgebung");
  });

  it("is quiet when there is no file", () => {
    expect(() => {
      loadEnvFile(join(dir, "fehlt"));
    }).not.toThrow();
  });
});
