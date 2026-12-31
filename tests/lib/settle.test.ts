import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";

import { judgeAddress } from "@/lib/origins";
import { settle } from "@/lib/ui/settle";

const NO_ANSWER =
  "Der Server hat nicht geantwortet. Lade die Seite neu und versuche es noch einmal.";

describe("settle", () => {
  it("hands on whatever the action answered, a refusal included", async () => {
    const refusal = { ok: false, message: "Der Titel fehlt.", fieldPaths: [] };

    await expect(settle(Promise.resolve({ ok: true }))).resolves.toEqual({
      ok: true,
    });
    await expect(settle(Promise.resolve(refusal))).resolves.toBe(refusal);
  });

  it.each([
    ["a lost connection", new TypeError("Failed to fetch")],
    [
      "a page older than the server",
      new Error("An unexpected response was received from the server."),
    ],
    ["something that is no error at all", "abgebrochen"],
  ])("turns %s into a refusal in German", async (_, reason) => {
    await expect(settle(Promise.reject(reason))).resolves.toEqual({
      ok: false,
      message: NO_ANSWER,
      fieldPaths: [],
    });
  });

  it("shows what proxy.ts has to say about the address", async () => {
    const verdict = judgeAddress(
      {
        method: "POST",
        host: "app:3000",
        forwardedHost: null,
        origin: "https://preisalarm.lan",
      },
      [],
    );
    if (verdict.kind !== "refuse") throw new Error("expected a refusal");

    // Next's client throws the text of a refused answer as an error.
    const answer = await settle(Promise.reject(new Error(verdict.reason)));

    expect(answer).toMatchObject({ ok: false, message: verdict.reason });
    expect(verdict.reason).toContain("APP_ORIGINS");
  });

  it("leaves a redirect to Next", async () => {
    const leaving = (async () => redirect("/produkte"))();

    await expect(settle(leaving)).rejects.toThrow("NEXT_REDIRECT");
  });
});
