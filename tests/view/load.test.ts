import { describe, expect, it } from "vitest";

import { captureLoad } from "../../src/lib/view/load";

describe("captureLoad", () => {
  it("returns loaded data unchanged", () => {
    const data = [{ id: 1 }, { id: 2 }];

    const result = captureLoad(() => data);

    expect(result).toEqual({ kind: "ready", data });
    if (result.kind === "ready") {
      expect(result.data).toBe(data);
    }
  });

  it("turns an Error into an error result without fallback data", () => {
    const result = captureLoad(() => {
      throw new Error("Datenbank nicht lesbar");
    });

    expect(result).toEqual({
      kind: "error",
      message: "Datenbank nicht lesbar",
    });
    expect(result).not.toHaveProperty("data");
  });

  it("turns a non-Error value into an error result", () => {
    const cause: unknown = "Fester Testfehler";
    const result = captureLoad(() => {
      throw cause;
    });

    expect(result).toEqual({ kind: "error", message: "Fester Testfehler" });
    expect(result).not.toHaveProperty("data");
  });
});
